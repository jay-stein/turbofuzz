import { allowedLevel, LookupIndex, NO_MATCH, normalKey, type JoinMatchSettings, type KeyMatch } from "./join-match.js";

/**
 * What a join would do at every setting, worked out once per key pair so the set-up page can answer each click
 * (exact, ignore spaces, typos at three strictnesses, capitals on or off) without asking the worker again: every
 * distinct key gets the loosest level it needs with capitals mattering and with them ignored.
 */

/** The columns a plan reads: raw text and which cells are empty. */
export interface PlanColumn {
  name: string;
  type: string;
  raw: readonly string[];
  isBlank(row: number): boolean;
  distinct: number;
}

/** Keys with the same needs, counted once: their levels with capitals mattering (cs) and ignored (ci). */
export interface JoinBucket {
  cs: number;
  ci: number;
  riskyCS: boolean;
  riskyCI: boolean;
  rows: number;
  keys: number;
}

/** One pair of keys as the page shows it, with the level each capitals setting needs. */
export interface JoinPair {
  main: string;
  lookup: string;
  cs: number;
  ci: number;
  riskyCS: boolean;
  riskyCI: boolean;
  similarity: number;
  rows: number;
}

export interface JoinPreviewRow {
  row: number;
  /** Your table's key and two more of its columns, as written. */
  values: string[];
  cs: { level: number; row: number };
  ci: { level: number; row: number };
}

export interface JoinProfile {
  rows: number;
  blankRows: number;
  buckets: JoinBucket[];
  /** Extra look-up rows whose key repeats an earlier one (their first row is used). */
  duplicatesCS: number;
  duplicatesCI: number;
  /** One pair per kind (exact, capitals, spaces, punctuation, typo, risky), as found in the data. */
  examples: JoinPair[];
  /** Pairs that need more than exact or spaces-and-accents: listed for review before joining. */
  pairs: JoinPair[];
  /** Keys found nowhere in the look-up even at Loose, most rows first. */
  missing: { key: string; rows: number }[];
  missingTotal: number;
  fuzzyAvailable: boolean;
  previewColumns: string[];
  preview: JoinPreviewRow[];
  /** The look-up rows the preview shows, by row: every look-up column's value. */
  lookupRows: Record<number, string[]>;
}

/** Above this many distinct keys on either side the typo search is skipped (exact and spaces still work). */
const FUZZY_KEY_LIMIT = 50_000;
/** Typo comparisons allowed for one profile (keys left after exact matching × look-up keys): about half a second. */
const FUZZY_BUDGET = 2_000_000;
const PAIR_LIMIT = 300;
const MISSING_LIMIT = 10_000;

export function buildJoinProfile(main: readonly PlanColumn[], mainKey: number, lookup: readonly PlanColumn[], lookupKey: number): JoinProfile {
  const key = main[mainKey]!;
  const lk = lookup[lookupKey]!;
  const rows = key.raw.length;
  const distinct = new Map<string, { rows: number; first: number }>();
  let blankRows = 0;
  for (let row = 0; row < rows; row++) {
    if (key.isBlank(row)) {
      blankRows++;
      continue;
    }
    const raw = key.raw[row]!;
    const seen = distinct.get(raw);
    if (seen === undefined) distinct.set(raw, { rows: 1, first: row });
    else seen.rows++;
  }
  const indexCS = new LookupIndex(lk.raw, true, (row) => lk.isBlank(row));
  const indexCI = new LookupIndex(lk.raw, false, (row) => lk.isBlank(row));
  // Exact, spaces and punctuation first, for every key; the typo search only for the keys those leave, and only
  // when that search fits the budget (each left key is compared with every look-up key of a similar length).
  const first = new Map<string, { cs: KeyMatch; ci: KeyMatch }>();
  let left = 0;
  for (const raw of distinct.keys()) {
    const found = { cs: indexCS.match(raw, 2), ci: indexCI.match(raw, 2) };
    first.set(raw, found);
    if (found.cs.level === NO_MATCH || found.ci.level === NO_MATCH) left++;
  }
  const fuzzyAvailable = distinct.size <= FUZZY_KEY_LIMIT && lk.distinct <= FUZZY_KEY_LIMIT && left * lk.distinct <= FUZZY_BUDGET;

  const buckets = new Map<string, JoinBucket>();
  const pairs: JoinPair[] = [];
  const missing: { key: string; rows: number }[] = [];
  const matches = new Map<string, { cs: KeyMatch; ci: KeyMatch }>();
  const kinds = new Map<string, JoinPair>();
  for (const [raw, info] of distinct) {
    const found = first.get(raw)!;
    const cs = found.cs.level === NO_MATCH && fuzzyAvailable ? indexCS.match(raw, 4) : found.cs;
    const ci = found.ci.level === NO_MATCH && fuzzyAvailable ? indexCI.match(raw, 4) : found.ci;
    matches.set(raw, { cs, ci });
    const id = `${cs.level}|${ci.level}|${cs.risky}|${ci.risky}`;
    const bucket = buckets.get(id);
    if (bucket === undefined) buckets.set(id, { cs: cs.level, ci: ci.level, riskyCS: cs.risky, riskyCI: ci.risky, rows: info.rows, keys: 1 });
    else {
      bucket.rows += info.rows;
      bucket.keys++;
    }
    const target = cs.row >= 0 ? cs.row : ci.row;
    const pair: JoinPair | null = target < 0 ? null : {
      main: raw,
      lookup: lk.raw[target]!,
      cs: cs.level,
      ci: ci.level,
      riskyCS: cs.risky,
      riskyCI: ci.risky,
      similarity: Math.min(cs.row >= 0 ? cs.similarity : 1, ci.row >= 0 ? ci.similarity : 1),
      rows: info.rows,
    };
    if (pair === null) missing.push({ key: raw, rows: info.rows });
    else if (Math.min(cs.level, ci.level) >= 2) pairs.push(pair);
    const kind = pair === null ? null : exampleKind(pair);
    if (kind !== null && pair !== null && !kinds.has(kind)) kinds.set(kind, pair);
  }
  missing.sort((a, b) => b.rows - a.rows);
  pairs.sort((a, b) => Number(b.riskyCI || b.riskyCS) - Number(a.riskyCI || a.riskyCS) || b.rows - a.rows);

  // The preview: the first rows, then the first row of each kind of pair, then the first row with no match.
  const others = main.map((_, index) => index).filter((index) => index !== mainKey).slice(0, 2);
  const previewColumns = [key.name, ...others.map((index) => main[index]!.name)];
  const chosen: number[] = [];
  for (let row = 0; row < rows && chosen.length < 3; row++) if (!key.isBlank(row)) chosen.push(row);
  for (const kind of EXAMPLE_ORDER) {
    const pair = kinds.get(kind);
    if (pair !== undefined) chosen.push(distinct.get(pair.main)!.first);
  }
  const firstMissing = missing[0];
  if (firstMissing !== undefined) chosen.push(distinct.get(firstMissing.key)!.first);
  const lookupRows: Record<number, string[]> = {};
  const preview = [...new Set(chosen)].slice(0, 8).map((row): JoinPreviewRow => {
    const match = matches.get(key.raw[row]!) ?? { cs: { level: NO_MATCH, row: -1 }, ci: { level: NO_MATCH, row: -1 } };
    for (const target of [match.cs.row, match.ci.row]) {
      if (target >= 0 && lookupRows[target] === undefined) lookupRows[target] = lookup.map((column) => column.raw[target] ?? "");
    }
    return { row, values: [key.raw[row]!, ...others.map((index) => main[index]!.raw[row] ?? "")], cs: { level: match.cs.level, row: match.cs.row }, ci: { level: match.ci.level, row: match.ci.row } };
  });

  return {
    rows,
    blankRows,
    buckets: [...buckets.values()],
    duplicatesCS: indexCS.duplicates,
    duplicatesCI: indexCI.duplicates,
    examples: EXAMPLE_ORDER.map((kind) => kinds.get(kind)).filter((pair): pair is JoinPair => pair !== undefined),
    pairs: pairs.slice(0, PAIR_LIMIT),
    missing: missing.slice(0, MISSING_LIMIT),
    missingTotal: missing.length,
    fuzzyAvailable,
    previewColumns,
    preview,
    lookupRows,
  };
}

const EXAMPLE_ORDER = ["exact", "capitals", "spaces", "punctuation", "typo", "risky"] as const;

function exampleKind(pair: JoinPair): (typeof EXAMPLE_ORDER)[number] | null {
  if (pair.cs === 0) return "exact";
  if (pair.ci === 0) return "capitals";
  if (pair.cs === 1 || pair.ci === 1) return "spaces";
  if (pair.cs === 2 || pair.ci === 2) return "punctuation";
  if (pair.riskyCS || pair.riskyCI) return "risky";
  return "typo";
}

export interface JoinCounts {
  matchedRows: number;
  unmatchedRows: number;
  blankRows: number;
  /** Rows a looser setting would pair: capitals, spaces, accents or punctuation. */
  writtenRows: number;
  /** Rows only a typo setting pairs, stricter than this one. */
  typoRows: number;
  /** Rows whose key is in the look-up nowhere, even at Loose. */
  notFoundRows: number;
  /** Keys paired by punctuation or a typo at this setting: listed for review. */
  fuzzyKeys: number;
  /** Of those, pairs whose digits differ. */
  riskyKeys: number;
  /** Rows paired beyond an exact match. */
  gainedRows: number;
}

/** What one setting does, from the profile alone: instant, for every click on the page. */
export function joinCounts(profile: JoinProfile, settings: JoinMatchSettings): JoinCounts {
  const limit = allowedLevel(settings);
  const cs = settings.caseSensitive;
  let matched = 0, written = 0, typo = 0, notFound = 0, fuzzyKeys = 0, risky = 0, exactRows = 0;
  for (const bucket of profile.buckets) {
    const level = cs ? bucket.cs : bucket.ci;
    if (bucket.cs === 0) exactRows += bucket.rows;
    if (level <= limit) {
      matched += bucket.rows;
      if (level >= 2) fuzzyKeys += bucket.keys;
      if (level === 4 && (cs ? bucket.riskyCS : bucket.riskyCI)) risky += bucket.keys;
      continue;
    }
    const easiest = Math.min(bucket.cs, bucket.ci);
    if (easiest <= 2) written += bucket.rows;
    else if (easiest <= 4) typo += bucket.rows;
    else notFound += bucket.rows;
  }
  return {
    matchedRows: matched,
    unmatchedRows: profile.rows - matched,
    blankRows: profile.blankRows,
    writtenRows: written,
    typoRows: typo,
    notFoundRows: notFound,
    fuzzyKeys,
    riskyKeys: risky,
    gainedRows: matched - exactRows,
  };
}

/** Does this pair match at this setting, and which level does it need? */
export function pairVerdict(pair: JoinPair, settings: JoinMatchSettings): { matches: boolean; level: number; risky: boolean } {
  const level = settings.caseSensitive ? pair.cs : pair.ci;
  return { matches: level <= allowedLevel(settings), level, risky: settings.caseSensitive ? pair.riskyCS : pair.riskyCI };
}

export interface JoinKeySuggestion {
  main: number;
  lookup: number;
  /** Share of your table's distinct keys found in the look-up (spaces and capitals ignored). */
  share: number;
}

const KEY_TYPES = new Set(["string", "category", "identifier", "integer"]);
const SAMPLE = 2000;

/**
 * Column pairs that look like a join key, best first: a look-up column whose values are (nearly) all different,
 * and a column of yours whose values are mostly found in it. A shared name breaks ties.
 */
export function suggestJoinKeys(main: readonly PlanColumn[], lookup: readonly PlanColumn[]): JoinKeySuggestion[] {
  const found: JoinKeySuggestion[] = [];
  lookup.forEach((lc, li) => {
    let filled = 0;
    for (let row = 0; row < lc.raw.length; row++) if (!lc.isBlank(row)) filled++;
    if (filled < 2 || lc.distinct < filled * 0.9) return;
    const values = new Set<string>();
    for (let row = 0; row < lc.raw.length; row++) if (!lc.isBlank(row)) values.add(normalKey(lc.raw[row]!, false));
    main.forEach((mc, mi) => {
      if (!KEY_TYPES.has(mc.type)) return;
      const sample = new Set<string>();
      for (let row = 0; row < mc.raw.length && sample.size < SAMPLE; row++) if (!mc.isBlank(row)) sample.add(normalKey(mc.raw[row]!, false));
      if (sample.size < 2) return;
      let hits = 0;
      for (const value of sample) if (values.has(value)) hits++;
      const share = hits / sample.size;
      if (share >= 0.2) found.push({ main: mi, lookup: li, share });
    });
  });
  const sameName = (s: JoinKeySuggestion): number => (main[s.main]!.name.trim().toLowerCase() === lookup[s.lookup]!.name.trim().toLowerCase() ? 0.05 : 0);
  return found.sort((a, b) => b.share + sameName(b) - (a.share + sameName(a))).slice(0, 8);
}
