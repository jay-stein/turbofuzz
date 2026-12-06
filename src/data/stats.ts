import { BitSet } from "../search/bitset.js";
import {
  computeAnomalies,
  type Anomalies,
  type LengthFence,
  type ValueFence,
} from "./anomalies.js";
import type { ColumnData } from "./column.js";
import { computePatternProfiles, type PatternProfile } from "./mask-profile.js";
import { findFillSources, type FillSource } from "./fill-sources.js";

export interface DatasetStats {
  duplicateRows: number;
  duplicateGroups: number;
  rowsInDuplicateGroups: number;
  emptyRows: number;
  rowsWithNulls: number;
  totalNullCells: number;
  totalCells: number;
  valueAnomalyRows: number;
  lengthAnomalyRows: number;
  computeMs: number;
  /** Columns with gaps that another column decides (each country, one region): their right fill. */
  fillSources?: FillSource[];
}

export interface IngestStats {
  stats: DatasetStats;
  duplicateBits: BitSet;
  nullRowBits: BitSet;
  rowHashes: Uint32Array;
  valueAnomalyBits: BitSet;
  lengthAnomalyBits: BitSet;
  valueColumnBits: (BitSet | null)[];
  lengthColumnBits: (BitSet | null)[];
  valueFences: (ValueFence | null)[];
  lengthFences: (LengthFence | null)[];
  /** Per column: dominant-format profile and off-pattern bits (null when none). */
  patternProfiles: (PatternProfile | null)[];
}

/** Row hash progress: called once per column with 1-based progress. */
export type ColumnProgress = (phase: string, current: number, total: number) => void;

export interface DatasetStatsReuse {
  previous: IngestStats;
  /** Columns whose values changed; all others reuse prior bits/fences. */
  affected: readonly number[];
}

/**
 * Row hashes are accumulated column by column so each column's string array
 * is read sequentially (wide tables otherwise thrash the cache).
 */
export function hashRows(
  columns: readonly ColumnData[],
  rowCount: number,
  onColumn?: ColumnProgress,
): Uint32Array {
  const hashes = new Uint32Array(rowCount);
  hashes.fill(0x811c9dc5);
  for (let c = 0; c < columns.length; c++) {
    onColumn?.("Hashing rows", c + 1, columns.length);
    const raw = columns[c].raw;
    for (let row = 0; row < rowCount; row++) {
      let hash = hashes[row];
      const value = raw[row];
      for (let i = 0; i < value.length; i++) {
        hash ^= value.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
      }
      hash ^= 0x2f;
      hash = Math.imul(hash, 0x01000193);
      hashes[row] = hash;
    }
  }
  return hashes;
}

export function rowsEqual(
  columns: readonly ColumnData[],
  a: number,
  b: number,
  columnCount: number,
): boolean {
  for (let c = 0; c < columnCount; c++) {
    if (columns[c].raw[a] !== columns[c].raw[b]) return false;
  }
  return true;
}

/**
 * One-time O(rows) pass. Duplicate detection hashes each row and only falls
 * back to exact comparison for rows that land in the same hash bucket, so it
 * is exact without building full row-key strings. Also produces the row masks
 * used by the "show duplicates" / "show null rows" toggles.
 */
export function computeDatasetStats(
  columns: readonly ColumnData[],
  rowCount: number,
  onProgress?: ColumnProgress,
  reuse?: DatasetStatsReuse,
): IngestStats {
  const started = performance.now();
  const contentColumns = columns.filter((column) => column.role !== "provenance");
  const columnCount = columns.length;
  const contentCount = contentColumns.length;
  const duplicateBits = new BitSet(rowCount);
  const hashes = hashRows(contentColumns, rowCount, onProgress);
  let duplicateRows = 0;

  // Count hash occurrences first: rows whose hash is unique (the common case
  // in wide and ID-heavy files) never need a bucket array, so the pass keeps
  // one number per distinct hash instead of one array per row.
  const counts = new Map<number, number>();
  for (let row = 0; row < rowCount; row++) {
    const hash = hashes[row];
    counts.set(hash, (counts.get(hash) ?? 0) + 1);
  }

  const buckets = new Map<number, number[]>();
  const duplicateBuckets = new Set<number>();
  for (let row = 0; row < rowCount; row++) {
    const hash = hashes[row];
    if ((counts.get(hash) ?? 0) < 2) continue;
    const bucket = buckets.get(hash);
    if (bucket === undefined) {
      buckets.set(hash, [row]);
      continue;
    }
    let isDuplicate = false;
    for (let i = 0; i < bucket.length; i++) {
      if (rowsEqual(contentColumns, row, bucket[i], contentCount)) {
        duplicateBits.set(row);
        duplicateBits.set(bucket[i]);
        isDuplicate = true;
        break;
      }
    }
    if (isDuplicate) {
      duplicateRows++;
      duplicateBuckets.add(hash);
    } else {
      bucket.push(row);
    }
  }
  counts.clear();

  const duplicateGroups = duplicateBuckets.size;

  let emptyRows = 0;
  for (let row = 0; row < rowCount; row++) {
    let empty = true;
    for (let c = 0; c < contentCount; c++) {
      if (!contentColumns[c].nullMask.get(row)) {
        empty = false;
        break;
      }
    }
    if (empty) emptyRows++;
  }

  const nullRowBits = new BitSet(rowCount);
  for (const column of contentColumns) nullRowBits.or(column.nullMask);

  let totalNullCells = 0;
  for (const column of contentColumns) totalNullCells += column.stats.nulls;

  const affectedSet = reuse === undefined ? null : new Set(reuse.affected);
  const previousAnomalies: Anomalies | null =
    reuse === undefined
      ? null
      : {
          valueBits: reuse.previous.valueAnomalyBits,
          lengthBits: reuse.previous.lengthAnomalyBits,
          valueColumnBits: reuse.previous.valueColumnBits,
          lengthColumnBits: reuse.previous.lengthColumnBits,
          columns: reuse.previous.valueFences.map((valueFence, index) => ({
            valueFence,
            lengthFence: reuse.previous.lengthFences[index] ?? null,
          })),
        };
  const anomalies = computeAnomalies(
    columns,
    rowCount,
    onProgress,
    previousAnomalies === null || affectedSet === null
      ? undefined
      : { previous: previousAnomalies, affected: affectedSet },
  );
  const patternProfiles: (PatternProfile | null)[] =
    reuse === undefined
      ? new Array<PatternProfile | null>(columnCount).fill(null)
      : reuse.previous.patternProfiles.slice(0, columnCount);
  const only = reusedAffected(reuse, columnCount);
  for (const profile of computePatternProfiles(columns, rowCount, only)) {
    patternProfiles[profile.column] = profile;
  }

  return {
    stats: {
      duplicateRows,
      duplicateGroups,
      rowsInDuplicateGroups: duplicateBits.count(),
      emptyRows,
      rowsWithNulls: nullRowBits.count(),
      totalNullCells,
      totalCells: rowCount * contentCount,
      valueAnomalyRows: anomalies.valueBits.count(),
      lengthAnomalyRows: anomalies.lengthBits.count(),
      fillSources: findFillSources(columns, rowCount),
      computeMs: performance.now() - started,
    },
    duplicateBits,
    nullRowBits,
    rowHashes: hashes,
    valueAnomalyBits: anomalies.valueBits,
    lengthAnomalyBits: anomalies.lengthBits,
    valueColumnBits: anomalies.valueColumnBits,
    lengthColumnBits: anomalies.lengthColumnBits,
    valueFences: anomalies.columns.map((entry) => entry.valueFence),
    lengthFences: anomalies.columns.map((entry) => entry.lengthFence),
    patternProfiles,
  };
}

function reusedAffected(
  reuse: DatasetStatsReuse | undefined,
  columnCount: number,
): ReadonlySet<number> | undefined {
  if (reuse === undefined) return undefined;
  return new Set(reuse.affected.filter((index) => index >= 0 && index < columnCount));
}