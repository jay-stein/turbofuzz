/**
 * Matching keys between your table and a look-up table: exactly, ignoring spaces and accents, or allowing typos
 * at three strictnesses. Shared by the join's set-up (what each setting would match) and the join step itself.
 *
 * Levels, loosest last: 0 exact · 1 spaces and accents · 2 punctuation ("C00513" = "C-00513") · 3 a typo that never
 * turns one digit into another ("C-0O482" = "C-00482") · 4 anything one or two edits away (may be another record).
 */

export type JoinMatchMode = "exact" | "normal" | "fuzzy";

export interface JoinMatchSettings {
  mode: JoinMatchMode;
  caseSensitive: boolean;
  /** 0 Strict, 1 Normal, 2 Loose; used only in fuzzy mode. */
  strictness: 0 | 1 | 2;
}

export const NO_MATCH = 5;

/** The loosest level a setting accepts. */
export function allowedLevel(settings: JoinMatchSettings): number {
  return settings.mode === "exact" ? 0 : settings.mode === "normal" ? 1 : 2 + settings.strictness;
}

/** Spaces trimmed and collapsed, accents dropped ("Müller " → "Muller"); capitals folded unless they matter. */
export function normalKey(value: string, caseSensitive: boolean): string {
  const plain = value.normalize("NFD").replace(/\p{M}+/gu, "").trim().replace(/\s+/g, " ");
  return caseSensitive ? plain : plain.toLowerCase();
}

function exactKey(value: string, caseSensitive: boolean): string {
  return caseSensitive ? value : value.toLowerCase();
}

/** Letters and digits only: what is left when punctuation and spaces are not part of the key. */
function alnumKey(value: string, caseSensitive: boolean): string {
  return normalKey(value, caseSensitive).replace(/[^\p{L}\p{N}]/gu, "");
}

/** Characters people type for one another: never a different record. */
const CONFUSABLE = new Set(["o0", "0o", "i1", "1i", "l1", "1l", "s5", "5s", "b8", "8b", "z2", "2z"]);
const isDigit = (c: string | undefined): boolean => c !== undefined && c >= "0" && c <= "9";

/**
 * Optimal-string-alignment distance, at most `cap` (cap + 1 beyond it), and whether an edit touches a digit in a
 * way that can name another record: a digit swapped for a different digit, added, dropped or two digits transposed.
 */
let table = new Int32Array(1024);

export function editDistance(a: string, b: string, cap = 2): { distance: number; digitChange: boolean } {
  if (Math.abs(a.length - b.length) > cap) return { distance: cap + 1, digitChange: true };
  const rows = a.length + 1, cols = b.length + 1;
  // One buffer for every call: the typo search makes millions of them.
  if (table.length < rows * cols) table = new Int32Array(rows * cols * 2);
  const d = table;
  for (let i = 0; i < rows; i++) d[i * cols] = i;
  for (let j = 0; j < cols; j++) d[j] = j;
  for (let i = 1; i < rows; i++) {
    let rowMin = Infinity;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[(i - 1) * cols + j]! + 1, d[i * cols + j - 1]! + 1, d[(i - 1) * cols + j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[(i - 2) * cols + j - 2]! + 1);
      d[i * cols + j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > cap) return { distance: cap + 1, digitChange: true };
  }
  const distance = d[rows * cols - 1]!;
  // The digits as written, in order: any difference there is a different number, whatever else matches.
  const digits = (s: string): string => s.replace(/[^0-9]/g, "");
  return { distance, digitChange: digits(a) !== digits(b) };
}

/** Similarity 0..1 shown beside a pair: one minus the edits over the longer key. */
export function similarity(a: string, b: string): number {
  const length = Math.max(a.length, b.length);
  if (length === 0) return 1;
  const { distance } = editDistance(a, b, Math.max(2, length));
  return Math.max(0, 1 - distance / length);
}

/**
 * How one typo pair is judged: level 3 when no digit can have changed, else level 4 and risky. With capitals
 * mattering, a pair that differs only in capitals is never a typo: the person said capitals make keys different.
 */
function typoLevel(a: string, b: string, distance: number, digitChange: boolean, caseSensitive: boolean): { level: number; risky: boolean; weight: number } {
  if (caseSensitive && a.toLowerCase() === b.toLowerCase()) return { level: NO_MATCH, risky: false, weight: distance };
  if (distance === 1 && a.length === b.length) {
    // One substitution: confusable characters are one key typed two ways, and beat any other one-edit candidate.
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        if (CONFUSABLE.has(`${a[i]}${b[i]}`.toLowerCase())) return { level: 3, risky: false, weight: 0.5 };
        return isDigit(a[i]) && isDigit(b[i]) ? { level: 4, risky: true, weight: 1 } : { level: 3, risky: false, weight: 1 };
      }
    }
  }
  if (!digitChange && distance === 1) return { level: 3, risky: false, weight: 1 };
  return { level: 4, risky: digitChange, weight: distance };
}

export interface KeyMatch {
  /** 0..4, or NO_MATCH. */
  level: number;
  /** The look-up row matched, -1 for none. */
  row: number;
  similarity: number;
  /** Loose pair whose digits differ: probably a different record. */
  risky: boolean;
}

const NONE: KeyMatch = { level: NO_MATCH, row: -1, similarity: 0, risky: false };

/**
 * The look-up table's keys, indexed for one capitals setting. A key written twice keeps its first row (the
 * join never copies rows); `duplicates` counts the extra rows so the page can say so.
 */
export class LookupIndex {
  private readonly exact = new Map<string, number>();
  private readonly normal = new Map<string, number>();
  private readonly alnum = new Map<string, number>();
  /** Distinct letters-and-digits keys by length, for the typo search. */
  private readonly byLength = new Map<number, string[]>();
  readonly duplicates: number;

  constructor(private readonly keys: readonly string[], private readonly caseSensitive: boolean, isBlank: (row: number) => boolean = (row) => keys[row]!.trim() === "") {
    let duplicates = 0;
    for (let row = 0; row < keys.length; row++) {
      if (isBlank(row)) continue;
      const raw = keys[row]!;
      const e = exactKey(raw, caseSensitive);
      if (this.exact.has(e)) duplicates++;
      else this.exact.set(e, row);
      const n = normalKey(raw, caseSensitive);
      if (!this.normal.has(n)) this.normal.set(n, row);
      const a = alnumKey(raw, caseSensitive);
      if (a !== "" && !this.alnum.has(a)) {
        this.alnum.set(a, row);
        const list = this.byLength.get(a.length);
        if (list === undefined) this.byLength.set(a.length, [a]);
        else list.push(a);
      }
    }
    this.duplicates = duplicates;
  }

  /** The best match for one key, at most `maxLevel`; typos are searched only when allowed and nothing closer matched. */
  match(raw: string, maxLevel = 4): KeyMatch {
    const e = this.exact.get(exactKey(raw, this.caseSensitive));
    if (e !== undefined) return { level: 0, row: e, similarity: 1, risky: false };
    if (maxLevel < 1) return NONE;
    const n = this.normal.get(normalKey(raw, this.caseSensitive));
    if (n !== undefined) return { level: 1, row: n, similarity: 1, risky: false };
    if (maxLevel < 2) return NONE;
    const key = alnumKey(raw, this.caseSensitive);
    if (key === "") return NONE;
    const a = this.alnum.get(key);
    // Shown as the keys are written, punctuation included ("C00219" against "C-00219": 0.86), not after stripping it.
    if (a !== undefined) return { level: 2, row: a, similarity: similarity(normalKey(raw, this.caseSensitive), normalKey(this.keys[a]!, this.caseSensitive)), risky: false };
    if (maxLevel < 3) return NONE;
    // Typos: the closest candidate one or two edits away. Two equally good candidates: no match, rather than a guess.
    let best: { level: number; risky: boolean; weight: number; distance: number; key: string } | null = null;
    let tie = false;
    for (let length = key.length - 2; length <= key.length + 2; length++) {
      for (const candidate of this.byLength.get(length) ?? []) {
        const { distance, digitChange } = editDistance(key, candidate, 2);
        if (distance > 2) continue;
        const judged = typoLevel(key, candidate, distance, digitChange, this.caseSensitive);
        if (judged.level > maxLevel) continue;
        const better = best === null || judged.level < best.level || (judged.level === best.level && judged.weight < best.weight);
        if (better) {
          best = { ...judged, distance, key: candidate };
          tie = false;
        } else if (judged.level === best!.level && judged.weight === best!.weight) {
          tie = true;
        }
      }
    }
    if (best === null || tie) return NONE;
    return { level: best.level, row: this.alnum.get(best.key)!, similarity: 1 - best.distance / Math.max(key.length, best.key.length), risky: best.risky };
  }
}
