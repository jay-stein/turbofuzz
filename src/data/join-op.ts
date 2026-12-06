import { ColumnData } from "./column.js";
import { allowedLevel, LookupIndex, type JoinMatchSettings } from "./join-match.js";

/**
 * The "Join two tables" step: columns brought in from a look-up table by a key. A left join that never copies
 * rows (a key written twice in the look-up uses its first row); rows with no match keep empty new columns, or
 * are left out. The step carries the look-up's key and the columns it brings, as read, so replaying it (undo,
 * a saved workspace, a reload) needs no second file; the matching runs again on whatever table it meets.
 */
export interface LookupOp {
  kind: "lookup";
  /** Your table's key column. */
  key: number;
  settings: JoinMatchSettings;
  /** Rows with no match: kept with the new columns empty, or left out. */
  keepUnmatched: boolean;
  /** Where the look-up came from, for the Recipe and the exported script. */
  source: { name: string; sheet?: string; key: string };
  table: { key: string[]; columns: { name: string; values: string[] }[] };
  /**
   * Pairs matched beyond spaces and accents when the step was made (your key → the look-up's), so the exported
   * script can reproduce them: pandas and Polars have no typo matching of their own.
   */
  pairs?: [string, string][];
}

/** A name not yet taken, ignoring case: "segment", or "segment (2)". */
export function freeName(base: string, taken: Iterable<string>): string {
  const names = new Set([...taken].map((name) => name.toLowerCase()));
  const clean = base.trim() || "New column";
  let name = clean;
  for (let suffix = 2; names.has(name.toLowerCase()); suffix++) name = `${clean} (${suffix})`;
  return name;
}

/** The new columns' names, as the step adds them after the existing ones. */
export function lookupColumnNames(op: LookupOp, existing: readonly string[]): string[] {
  const taken = [...existing];
  return op.table.columns.map((column) => {
    const name = freeName(column.name, taken);
    taken.push(name);
    return name;
  });
}

/** For each of your rows, the look-up row it matches, -1 for none. */
export function lookupTargets(key: ColumnData, op: LookupOp): Int32Array {
  const index = new LookupIndex(op.table.key, op.settings.caseSensitive);
  const limit = allowedLevel(op.settings);
  const rows = key.raw.length;
  const target = new Int32Array(rows).fill(-1);
  const seen = new Map<string, number>();
  for (let row = 0; row < rows; row++) {
    if (key.nullMask.get(row)) continue;
    const raw = key.raw[row]!;
    let found = seen.get(raw);
    if (found === undefined) {
      const match = index.match(raw, limit);
      found = match.level <= limit ? match.row : -1;
      seen.set(raw, found);
    }
    target[row] = found;
  }
  return target;
}

export function applyLookup(columns: readonly ColumnData[], op: LookupOp): ColumnData[] {
  const key = columns[op.key];
  if (key === undefined) return columns.slice();
  const target = lookupTargets(key, op);
  const names = lookupColumnNames(op, columns.map((column) => column.name));
  const added = op.table.columns.map((column, c) =>
    ColumnData.create(names[c]!, Array.from(target, (t) => (t >= 0 ? (column.values[t] ?? "") : ""))),
  );
  const joined = [...columns, ...added];
  if (op.keepUnmatched) return joined;
  // Left out: only the rows that found their look-up row stay.
  return joined.map((column) => {
    const kept = column.raw.filter((_, row) => target[row]! >= 0);
    const rebuilt = ColumnData.create(column.name, kept, column.nullPolicy);
    rebuilt.setType(column.type);
    return rebuilt;
  });
}

/**
 * The step for a join set up on the page: the look-up's key and chosen columns as read, and the pairs matched
 * beyond spaces and accents (for the exported script). Blank look-up cells travel as "".
 */
export function buildLookupOp(
  key: ColumnData,
  keyColumn: number,
  lookup: readonly ColumnData[],
  lookupKey: number,
  chosen: readonly number[],
  settings: LookupOp["settings"],
  keepUnmatched: boolean,
  source: { name: string; sheet?: string },
): LookupOp {
  const lk = lookup[lookupKey]!;
  const cell = (column: ColumnData, row: number): string => (column.nullMask.get(row) ? "" : column.raw[row]!);
  const table = {
    key: lk.raw.map((_, row) => cell(lk, row)),
    columns: chosen.map((index) => ({ name: lookup[index]!.name, values: lookup[index]!.raw.map((_, row) => cell(lookup[index]!, row)) })),
  };
  const op: LookupOp = { kind: "lookup", key: keyColumn, settings: { ...settings }, keepUnmatched, source: { ...source, key: lk.name }, table };
  if (settings.mode === "fuzzy") {
    const index = new LookupIndex(table.key, settings.caseSensitive);
    const limit = allowedLevel(settings);
    const pairs: [string, string][] = [];
    const seen = new Set<string>();
    for (let row = 0; row < key.raw.length; row++) {
      if (key.nullMask.get(row)) continue;
      const raw = key.raw[row]!;
      if (seen.has(raw)) continue;
      seen.add(raw);
      const match = index.match(raw, limit);
      if (match.level >= 2 && match.level <= limit) pairs.push([raw, table.key[match.row]!]);
    }
    op.pairs = pairs;
  }
  return op;
}

/** Whether a brought-in column reads as numbers (every filled value parses), for the schema later steps see. */
export function lookupColumnNumeric(values: readonly string[]): boolean {
  let filled = 0;
  for (const value of values) {
    const text = value.trim();
    if (text === "") continue;
    if (!Number.isFinite(Number(text))) return false;
    filled++;
  }
  return filled > 0;
}
