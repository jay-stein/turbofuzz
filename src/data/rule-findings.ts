/**
 * Text findings for the Relationships page, from the lookup rules the dependency finder found (each value of one
 * column goes with one value of another on 98%+ of rows). Three things a person can act on:
 *
 *   fix    rows that break the rule with a value that looks like a typo of the usual one ("Calfornia")
 *   fill   blanks the rule can fill, with how often the rule is right on rows it was not learned from
 *   other  rows that break the rule with a genuinely different value: real data, or two meanings in one column
 *
 * "Usual" is the most common value for a key. The fill accuracy is out of sample: the rule is learned on half the
 * rows and checked on the other half's known values, both ways round.
 */

import type { ColumnData } from "./column.js";

export interface RuleBreak {
  /** The determinant's value. */
  key: string;
  usual: string;
  odd: string;
  /** Rows with the odd value for this key. */
  rows: number;
  /** The odd value is a misspelling of this other common value of the column, not of the usual one. */
  like?: string;
}

export interface RuleFinding {
  determinant: number;
  dependent: number;
  /** Rows with both values. */
  rows: number;
  /** Rows breaking the rule with a near-spelling of the usual value. */
  typoRows: number;
  typos: RuleBreak[];
  /** Rows breaking it with a different value. */
  otherRows: number;
  others: RuleBreak[];
  /** Rows with the determinant known and the dependent blank, whose key the rule knows. */
  fillRows: number;
  fills: { key: string; value: string; rows: number }[];
  /** Share of known values the rule gets right, learned on the other half of the rows. NaN when too few. */
  fillAccuracy: number;
}

const EXAMPLES = 5;

const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Optimal string alignment distance, stopping once it passes `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length]!;
}

/** Same apart from case, spacing or punctuation, or a slip of a letter or two in a word of some length. */
export function looksLikeTypo(odd: string, usual: string): boolean {
  const a = norm(odd), b = norm(usual);
  if (a === b) return true;
  const len = Math.min(a.length, b.length);
  if (len < 4) return false;
  return distance(a, b, Math.max(1, Math.floor(len / 6))) <= Math.max(1, Math.floor(len / 6));
}

export function computeRuleFindings(
  columns: readonly ColumnData[],
  pairs: readonly { determinant: number; dependent: number }[],
  ids: Uint32Array,
): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const { determinant, dependent } of pairs) {
    const d = columns[determinant], e = columns[dependent];
    if (d === undefined || e === undefined) continue;
    const val = (c: ColumnData, row: number): string => (c.nullMask.get(row) ? "" : (c.raw[row] ?? "").trim());
    const usualOf = (counts: Map<string, number>): string => {
      let best = "", n = -1;
      for (const [v, c] of counts) if (c > n || (c === n && v < best)) { best = v; n = c; }
      return best;
    };
    // One pass: each half's key → value counts (halves by a hash of the row, as hashedHalves), and the blanks.
    const halves = [new Map<string, Map<string, number>>(), new Map<string, Map<string, number>>()] as const;
    const blanks = new Map<string, number>();
    for (const row of ids) {
      const k = val(d, row);
      if (k === "") continue;
      const v = val(e, row);
      if (v === "") { blanks.set(k, (blanks.get(k) ?? 0) + 1); continue; }
      const m = halves[Math.imul(row + 1, 2654435761) >>> 31]!;
      let counts = m.get(k);
      if (counts === undefined) { counts = new Map(); m.set(k, counts); }
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const all = new Map<string, Map<string, number>>();
    for (const m of halves) {
      for (const [k, counts] of m) {
        let into = all.get(k);
        if (into === undefined) { into = new Map(); all.set(k, into); }
        for (const [v, n] of counts) into.set(v, (into.get(v) ?? 0) + n);
      }
    }
    // The column's common values, to catch a rare value misspelling one of them under another key ("Kitchn" on a
    // Mat row, where the usual is Floor): busiest first, capped for speed.
    const columnCounts = new Map<string, number>();
    for (const counts of all.values()) for (const [v, n] of counts) columnCounts.set(v, (columnCounts.get(v) ?? 0) + n);
    const common = [...columnCounts.entries()].sort((p, q) => q[1] - p[1]).slice(0, 300);
    const misspells = (odd: string): string | undefined => {
      const n = columnCounts.get(odd) ?? 0;
      return common.find(([v, c]) => v !== odd && c >= 5 * n && c >= 3 && looksLikeTypo(odd, v))?.[0];
    };
    let rows = 0, typoRows = 0, otherRows = 0;
    const typos: RuleBreak[] = [], others: RuleBreak[] = [];
    for (const [key, counts] of all) {
      for (const c of counts.values()) rows += c;
      if (counts.size < 2) continue;
      const usual = usualOf(counts);
      for (const [odd, n] of counts) {
        if (odd === usual) continue;
        const b: RuleBreak = { key, usual, odd, rows: n };
        if (looksLikeTypo(odd, usual)) { typoRows += n; typos.push(b); continue; }
        const like = misspells(odd);
        if (like !== undefined) { typoRows += n; typos.push({ ...b, like }); } else { otherRows += n; others.push(b); }
      }
    }
    typos.sort((p, q) => q.rows - p.rows);
    others.sort((p, q) => q.rows - p.rows);

    // Blanks the rule can fill: their key has a known value.
    const fillable = [...blanks.entries()].filter(([k]) => all.has(k));
    const fillRows = fillable.reduce((s, [, n]) => s + n, 0);
    const fills = fillable.sort((p, q) => q[1] - p[1]).slice(0, EXAMPLES).map(([key, n]) => ({ key, value: usualOf(all.get(key)!), rows: n }));

    // How often the rule is right on rows it never saw: each half's usual value per key, checked against the other
    // half's rows of that key (the rows carrying that value are the ones it gets right).
    let right = 0, tried = 0;
    for (const [from, to] of [[halves[0], halves[1]], [halves[1], halves[0]]] as const) {
      for (const [k, counts] of to) {
        const rule = from.get(k);
        if (rule === undefined) continue;
        for (const n of counts.values()) tried += n;
        right += counts.get(usualOf(rule)) ?? 0;
      }
    }
    out.push({
      determinant, dependent, rows, typoRows, typos: typos.slice(0, EXAMPLES), otherRows, others: others.slice(0, EXAMPLES),
      fillRows, fills, fillAccuracy: tried >= 20 ? right / tried : NaN,
    });
  }
  return out;
}
