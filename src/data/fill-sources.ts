import type { ColumnData } from "./column.js";

/**
 * A column that decides another one: every `country` comes with one `region`. When `region` has gaps and
 * those rows have a `country`, the right fill is that country's region, not the most common region of the
 * whole file (which would write "North America" into German orders). Found here, offered first on the
 * empty-cells card, applied as the existing own-group fill (impute, mode, groupOnly).
 */
export interface FillSource {
  /** The column with the gaps. */
  target: number;
  /** The column that decides it. */
  column: number;
  /** Empty target cells this would fill: their source value is known and maps to one target value. */
  fillable: number;
  /** All empty target cells. */
  gaps: number;
  /** Distinct source values seen with a target value. */
  groups: number;
}

/** At most this share of paired rows may disagree with their group's first value (typos, not a different rule). */
const MAX_CONFLICT_SHARE = 0.005;
/** Paired rows per group, on average, before a mapping counts as a rule rather than a coincidence. */
const MIN_ROWS_PER_GROUP = 3;
/** A target needs this many filled cells before a rule about it means anything. */
const MIN_PRESENT = 50;
/** The fill must reach at least this share of the gaps to be worth offering first. */
const MIN_REACH = 0.5;

const SOURCE_TYPES = new Set(["category", "string", "identifier", "integer", "boolean"]);

/** One source per column with gaps (the one filling most gaps, then the one with fewer groups); none when no column decides it. */
export function findFillSources(columns: readonly ColumnData[], rowCount: number): FillSource[] {
  const out: FillSource[] = [];
  for (let target = 0; target < columns.length; target++) {
    const t = columns[target]!;
    if (t.role === "provenance" || t.type === "identifier") continue;
    const gaps = t.nullMask.count();
    if (gaps === 0 || rowCount - gaps < MIN_PRESENT) continue;
    let best: FillSource | null = null;
    for (let source = 0; source < columns.length; source++) {
      if (source === target) continue;
      const s = columns[source]!;
      if (s.role === "provenance" || !SOURCE_TYPES.has(s.type)) continue;
      const distinct = s.stats.distinct;
      if (distinct < 2 || distinct > rowCount / MIN_ROWS_PER_GROUP) continue;
      const found = sourceFor(t, s, rowCount, gaps);
      if (found === null) continue;
      if (best === null || found.fillable > best.fillable || (found.fillable === best.fillable && found.groups < best.groups)) {
        best = { target, column: source, gaps, ...found };
      }
    }
    if (best !== null) out.push(best);
  }
  return out;
}

/** Whether s decides t, and how many gaps of t it fills; null when it does not, early once it clearly does not. */
function sourceFor(t: ColumnData, s: ColumnData, rowCount: number, gaps: number): { fillable: number; groups: number } | null {
  const value = new Map<string, string>();
  const allowed = Math.max(1, Math.ceil((rowCount - gaps) * MAX_CONFLICT_SHARE));
  let conflicts = 0;
  let paired = 0;
  for (let row = 0; row < rowCount; row++) {
    if (t.nullMask.get(row) || s.nullMask.get(row)) continue;
    const key = s.raw[row]!;
    const seen = value.get(key);
    const tv = t.raw[row]!;
    paired++;
    if (seen === undefined) value.set(key, tv);
    else if (seen !== tv && ++conflicts > allowed) return null;
  }
  if (value.size === 0 || paired / value.size < MIN_ROWS_PER_GROUP) return null;
  let fillable = 0;
  for (let row = 0; row < rowCount; row++) {
    if (t.nullMask.get(row) && !s.nullMask.get(row) && value.has(s.raw[row]!)) fillable++;
  }
  return fillable >= Math.max(1, gaps * MIN_REACH) ? { fillable, groups: value.size } : null;
}
