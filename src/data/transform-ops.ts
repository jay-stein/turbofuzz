import { datasetFromColumns } from "./build.js";
import { isNullToken } from "../parse/null-tokens.js";
import { compileFormula, evaluateFormula, outputColumnType } from "./column-formula.js";
import { ColumnData } from "./column.js";
import {
  computeAggregate,
  type DimensionSpec,
  type MeasureSpec,
  type ViewDef,
} from "./aggregate.js";
import { applyCombineDate, type CombineDateOp } from "./date-combine.js";
import { computeAnomalies } from "./anomalies.js";
import { formatNumber } from "./format.js";
import { knnImputeDetailed } from "./knn.js";
import { assignRaw, CLUSTER_METHOD_LABELS, type ClusterModel } from "./cluster.js";
import { computeOutlierAnalysis, type OutlierMethod } from "./outliers.js";

/** Cells the last KNN step wrote, by column, so the worker can highlight them. */
let lastKnnFilled: Map<number, Uint8Array> | null = null;

/** Hands over (and forgets) the cells the most recent KNN step filled. */
export function takeKnnFilled(): Map<number, Uint8Array> | null {
  const filled = lastKnnFilled;
  lastKnnFilled = null;
  return filled;
}
import { applyExplodeColumn, type ExplodeColumnOp } from "./explode-column.js";
import { applySplitColumn, type SplitColumnOp } from "./split-column.js";
import { applyLookup, lookupColumnNames, lookupColumnNumeric, type LookupOp } from "./join-op.js";
import { hashRows, rowsEqual } from "./stats.js";
import { parseNumber } from "../parse/numbers.js";
import type { ColumnType } from "../types.js";
import type { Dataset } from "./dataset.js";

export type Aggregate = "count" | "sum" | "mean" | "min" | "max" | "median";
export type DedupeKeep = "first" | "last" | "none";

export type ImputeStrategy =
  | { kind: "constant"; value: string }
  | { kind: "mean" }
  | { kind: "median" }
  | { kind: "mode" }
  | { kind: "forward" }
  | { kind: "backward" };

export type SpreadAggregate = "first" | "sum" | "mean" | "min" | "max" | "count";
export const SPREAD_AGGREGATES: readonly SpreadAggregate[] = ["first", "sum", "mean", "min", "max", "count"];
export const MAX_SPREAD_COLUMNS = 500;

export type TransformOp =
  /** With `ignore`, rows are compared leaving those columns (ids) out, and blank meets blank. */
  | { kind: "dedupe"; keep: DedupeKeep; ignore?: number[] }
  | { kind: "drop"; column: number }
  | { kind: "round"; column: number; decimals: number }
  | { kind: "groupBy"; dimension: number; measure: number | null; aggregate: Aggregate }
  /** groupOnly: fill only from the row's own group (a lookup rule), never from the whole column. */
  | { kind: "impute"; column: number; strategy: ImputeStrategy; groupColumn: number | null; groupOnly?: boolean }
  | { kind: "knn"; fill: number[]; predictors: number[]; k: number }
  | {
      kind: "melt";
      idVars: number[];
      valueVars: number[];
      varName: string;
      valueName: string;
      /** Make no row for an empty cell. */
      dropEmpty?: boolean;
      /** Text (or a pattern) removed from each old header, so "kwh_2019" becomes "2019". */
      strip?: { text: string; regex: boolean };
    }
  | {
      /** Long to wide: the values of one column become the headers of new columns, filled from another column. */
      kind: "spread";
      /** Columns that say which row a value belongs to. */
      index: number[];
      key: number;
      value: number;
      /** How rows that share an id and a header are combined. */
      aggregate: SpreadAggregate;
      /** The new headers, in order. Left out, they are read from the data in order of first appearance. */
      keys?: string[];
    }
  | {
      /** Multi-dimension, multi-measure group-by transform. */
      kind: "aggregate";
      dimensions: DimensionSpec[];
      measures: MeasureSpec[];
      fill?: "none" | "zero" | "carry";
    }
  | CombineDateOp
  | SplitColumnOp
  | ExplodeColumnOp
  | {
      /** Appends a Yes/No column marking outlier cells (value or length). */
      kind: "flagAnomalies";
      column: number;
      name?: string;
    }
  | {
      /**
       * Adds a column computed once from an Excel-style formula over the other
       * columns (`[Price] * [Qty]`), or a constant (`"Online"`, `0`), at position `at`.
       */
      kind: "derive";
      name: string;
      at: number;
      formula: string;
    }
  | LookupOp
  | ClusterOp
  | FlagOutliersOp
  | {
      /** Clamps numeric values at the given symmetric percentile (1 = p1/p99). */
      kind: "winsorize";
      column: number;
      percent: number;
    }
  | {
      /**
       * Limits numeric values to a range the user chose. Either bound may be
       * null (one-sided). `limit` moves outside values to the bound; `blank`
       * empties them so a fill step can replace them.
       */
      kind: "clip";
      column: number;
      min: number | null;
      max: number | null;
      outside: "limit" | "blank";
    };

/**
 * Appends each row's cluster from a model fitted on the Clusters page. The model is stored, not
 * re-fitted, so the column is exactly what the page showed and a script can rebuild it.
 */
export interface ClusterOp {
  kind: "cluster";
  /** The analysed number columns, in the model's order. */
  columns: number[];
  model: ClusterModel;
  name: string;
  /** "both": the number under `name`, and the cluster's name in a second column `<name>_name`. */
  values: "name" | "number" | "both";
  /** Cluster names, by cluster number. */
  names: string[];
  /** Also add the distance to the cluster's centre under this name. */
  distanceName?: string;
  /** Mixture only: also add the probability of the assigned cluster. */
  confidenceName?: string;
}

/** The names the cluster step's new columns get, after the names already taken. */
export function clusterOutputNames(op: ClusterOp, taken: readonly string[]): { label: string; title?: string; distance?: string; confidence?: string } {
  const used = [...taken];
  const take = (base: string): string => {
    const name = freeColumnName(base, used);
    used.push(name);
    return name;
  };
  const base = op.name.trim() || "cluster";
  const label = take(base);
  const title = op.values === "both" ? take(`${base}_name`) : undefined;
  const distance = op.distanceName !== undefined && op.distanceName.trim() !== "" ? take(op.distanceName) : undefined;
  const confidence = op.confidenceName !== undefined && op.confidenceName.trim() !== "" && op.model.method === "gmm" ? take(op.confidenceName) : undefined;
  return { label, title, distance, confidence };
}

function clusterColumns(columns: readonly ColumnData[], op: ClusterOp): ColumnData[] {
  const raw = op.columns.map((index) => columns[index]?.numbers());
  if (raw.length === 0 || raw.some((values) => values === undefined)) return columns.slice();
  const rowCount = columns[0]?.raw.length ?? 0;
  const result = assignRaw(op.model, raw as Float64Array[], rowCount);
  const names = clusterOutputNames(op, columns.map((column) => column.name));
  const id = (cluster: number): string => (cluster < 0 ? "" : String(cluster + 1));
  const title = (cluster: number): string => (cluster < 0 ? "" : (op.names[cluster] ?? `Cluster ${cluster + 1}`));
  const number = (value: number): string => (Number.isFinite(value) ? value.toFixed(3) : "");
  const out = [...columns, ColumnData.create(names.label, Array.from(result.labels, op.values === "name" ? title : id))];
  if (names.title !== undefined) out.push(ColumnData.create(names.title, Array.from(result.labels, title)));
  if (names.distance !== undefined) out.push(ColumnData.create(names.distance, Array.from(result.distance, number)));
  if (names.confidence !== undefined && result.confidence !== null) out.push(ColumnData.create(names.confidence, Array.from(result.confidence, number)));
  return out;
}

export const OUTLIER_METHOD_NAMES: Record<OutlierMethod, string> = { isolationForest: "Isolation Forest", pca: "PCA reconstruction", lof: "LOF" };

/**
 * Appends whether each row is a multivariate outlier, scored by the Outliers page's method over
 * every row of the table (seeded, so the same table gives the same flags). Rows with a missing
 * value, or past the method's row cap on a very large table, get an empty cell.
 */
export interface FlagOutliersOp {
  kind: "flagOutliers";
  method: OutlierMethod;
  columns: number[];
  /** Share of scored rows flagged (0.01 = the top 1%). */
  contamination: number;
  trees?: number;
  seed: number;
  name: string;
  /** "both": true/false under `name`, and 1/0 in a second column `<name>_flag`. */
  values: "bool" | "number" | "both";
  scoreName?: string;
  /** How many of the three methods flag the row, as "2 of 3". */
  methodsName?: string;
  /** The analysed column furthest from typical, for flagged rows. */
  reasonName?: string;
}

/** The names the outlier step's new columns get, after the names already taken. */
export function outlierOutputNames(op: FlagOutliersOp, taken: readonly string[]): { label: string; flag?: string; score?: string; methods?: string; reason?: string } {
  const used = [...taken];
  const take = (base: string | undefined): string | undefined => {
    if (base === undefined || base.trim() === "") return undefined;
    const name = freeColumnName(base, used);
    used.push(name);
    return name;
  };
  const base = op.name.trim() || "is_outlier";
  const label = take(base) ?? base;
  const flag = op.values === "both" ? take(`${base}_flag`) : undefined;
  return { label, flag, score: take(op.scoreName), methods: take(op.methodsName), reason: take(op.reasonName) };
}

/** Flags per row (1 flagged, 0 not, -1 not scored) and scores, for one method over every row. */
function outlierFlags(columns: readonly ColumnData[], op: FlagOutliersOp, method: OutlierMethod): { flags: Int8Array; scores: Float64Array } | null {
  const rowCount = columns[0]?.raw.length ?? 0;
  const flags = new Int8Array(rowCount).fill(-1);
  const scores = new Float64Array(rowCount).fill(NaN);
  try {
    const result = computeOutlierAnalysis(columns, Uint32Array.from({ length: rowCount }, (_, i) => i), {
      method,
      columns: op.columns,
      contamination: op.contamination,
      mode: "quick",
      seed: op.seed,
      ...(method === "isolationForest" && op.trees !== undefined ? { trees: op.trees } : {}),
    });
    for (let i = 0; i < result.rowIndices.length; i++) {
      const row = result.rowIndices[i];
      scores[row] = result.scores[i];
      flags[row] = result.scores[i] >= result.threshold ? 1 : 0;
    }
  } catch {
    return null;
  }
  return { flags, scores };
}

function flagOutliersColumns(columns: readonly ColumnData[], op: FlagOutliersOp): ColumnData[] {
  const main = outlierFlags(columns, op, op.method);
  if (main === null) return columns.slice();
  const names = outlierOutputNames(op, columns.map((column) => column.name));
  const yes = op.values === "number" ? "1" : "true";
  const no = op.values === "number" ? "0" : "false";
  const out = [...columns, ColumnData.create(names.label, Array.from(main.flags, (flag) => (flag < 0 ? "" : flag === 1 ? yes : no)))];
  if (names.flag !== undefined) out.push(ColumnData.create(names.flag, Array.from(main.flags, (flag) => (flag < 0 ? "" : String(flag)))));
  if (names.score !== undefined) out.push(ColumnData.create(names.score, Array.from(main.scores, (score) => (Number.isFinite(score) ? score.toFixed(4) : ""))));
  if (names.methods !== undefined) {
    const runs = (["isolationForest", "pca", "lof"] as const).map((method) => (method === op.method ? main : outlierFlags(columns, op, method)));
    out.push(
      ColumnData.create(
        names.methods,
        Array.from(main.flags, (_, row) => {
          let scored = 0;
          let flagged = 0;
          for (const run of runs) {
            if (run === null || run.flags[row] < 0) continue;
            scored++;
            if (run.flags[row] === 1) flagged++;
          }
          return scored === 0 ? "" : `${flagged} of ${scored}`;
        }),
      ),
    );
  }
  if (names.reason !== undefined) {
    // Robust z (median and MAD) of each analysed column; a flagged row's reason is its most extreme one.
    const robust = op.columns.map((index) => {
      const values = columns[index]?.numbers() ?? new Float64Array(0);
      const finite = Array.from(values).filter(Number.isFinite).sort((a, b) => a - b);
      const median = finite[Math.floor(finite.length / 2)] ?? 0;
      const deviations = finite.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
      const mad = (deviations[Math.floor(deviations.length / 2)] ?? 0) * 1.4826 || 1;
      return { name: columns[index]?.name ?? "", values, median, mad };
    });
    out.push(
      ColumnData.create(
        names.reason,
        Array.from(main.flags, (flag, row) => {
          if (flag !== 1) return "";
          let best: { name: string; z: number } | null = null;
          for (const column of robust) {
            const z = (column.values[row] - column.median) / column.mad;
            if (Number.isFinite(z) && (best === null || Math.abs(z) > Math.abs(best.z))) best = { name: column.name, z };
          }
          return best === null ? "" : `${best.name} ${best.z >= 0 ? "high" : "low"} (${best.z >= 0 ? "+" : ""}${best.z.toFixed(1)} robust z)`;
        }),
      ),
    );
  }
  return out;
}

export interface ColumnSchema {
  name: string;
  numeric: boolean;
  /**
   * Logical type when it is known (base schema, combineDate output). Omitted
   * where a step can only say whether the column is numeric.
   */
  type?: ColumnType;
}

export const AGGREGATES: readonly Aggregate[] = ["count", "sum", "mean", "min", "max", "median"];

export const AGGREGATE_LABELS: Record<Aggregate, string> = {
  count: "Count",
  sum: "Sum",
  mean: "Mean",
  min: "Min",
  max: "Max",
  median: "Median",
};

export const DEDUPE_LABELS: Record<DedupeKeep, string> = {
  first: "Keep first copy",
  last: "Keep last copy",
  none: "Remove all copies",
};

const MAX_DECIMALS = 12;
const MAX_MELT_ROWS = 2_000_000;

interface GroupAccumulator {
  count: number;
  finite: number;
  sum: number;
  min: number;
  max: number;
  values: number[] | null;
}

/** Applies an ordered op list to a base column set and rebuilds the dataset. */
export function applyTransformOps(
  name: string,
  columns: readonly ColumnData[],
  ops: readonly TransformOp[],
): Dataset {
  let current: readonly ColumnData[] = columns;
  for (const op of ops) {
    switch (op.kind) {
      case "dedupe":
        current = dedupeColumns(current, op.keep, op.ignore);
        break;
      case "drop":
        current = current.filter((_, index) => index !== op.column);
        break;
      case "round":
        current = roundColumn(current, op);
        break;
      case "groupBy":
        current = groupByColumns(current, op);
        break;
      case "impute":
        current = imputeColumns(current, op);
        break;
      case "knn": {
        const result = knnImputeDetailed(current, op.fill, op.predictors, op.k);
        current = result.columns;
        lastKnnFilled = result.filled;
        break;
      }
      case "melt":
        current = meltColumns(current, op);
        break;
      case "spread":
        current = spreadColumns(current, op);
        break;
      case "aggregate":
        current = aggregateColumns(current, op);
        break;
      case "combineDate":
        current = applyCombineDate(current, op);
        break;
      case "splitColumn":
        current = applySplitColumn(current, op);
        break;
      case "explodeColumn":
        current = applyExplodeColumn(current, op);
        break;
      case "flagAnomalies":
        current = flagAnomaliesColumn(current, op);
        break;
      case "derive":
        current = deriveColumn(current, op);
        break;
      case "cluster":
        current = clusterColumns(current, op);
        break;
      case "flagOutliers":
        current = flagOutliersColumns(current, op);
        break;
      case "winsorize":
        current = winsorizeColumn(current, op);
        break;
      case "clip":
        current = clipColumn(current, op);
        break;
      case "lookup":
        current = applyLookup(current, op);
        break;
    }
  }
  return datasetFromColumns(name, current.slice());
}

function rebuildColumn(column: ColumnData, raw: string[]): ColumnData {
  const rebuilt = ColumnData.create(column.name, raw, column.nullPolicy);
  rebuilt.setType(column.type);
  return rebuilt;
}

function replaceColumn(
  columns: readonly ColumnData[],
  index: number,
  column: ColumnData,
  raw: string[],
): ColumnData[] {
  const next = columns.slice();
  next[index] = rebuildColumn(column, raw);
  return next;
}

function filterRaw(raw: readonly string[], mask: Uint8Array): string[] {
  let count = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 0) count++;
  }
  const out = new Array<string>(count);
  let k = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 0) out[k++] = raw[i];
  }
  return out;
}

/**
 * Groups rows by exact content using the same hash-then-compare strategy as
 * duplicate detection, so equality is exact without building row-key strings.
 * A first counting pass keeps unique rows (the common case) out of the bucket
 * map entirely — one number per distinct hash instead of one object per row.
 */
function rowGroups(columns: readonly ColumnData[], rowCount: number): number[][] {
  const hashes = hashRows(columns, rowCount);
  const counts = new Map<number, number>();
  for (let row = 0; row < rowCount; row++) {
    const hash = hashes[row];
    counts.set(hash, (counts.get(hash) ?? 0) + 1);
  }
  const buckets = new Map<number, { id: number; rep: number }[]>();
  const groups: number[][] = [];
  const columnCount = columns.length;

  for (let row = 0; row < rowCount; row++) {
    const hash = hashes[row];
    if ((counts.get(hash) ?? 0) < 2) {
      groups.push([row]);
      continue;
    }
    let bucket = buckets.get(hash);
    if (bucket === undefined) {
      bucket = [];
      buckets.set(hash, bucket);
    }
    let id = -1;
    for (const entry of bucket) {
      if (rowsEqual(columns, row, entry.rep, columnCount)) {
        id = entry.id;
        break;
      }
    }
    if (id === -1) {
      id = groups.length;
      groups.push([]);
      bucket.push({ id, rep: row });
    }
    groups[id].push(row);
  }
  return groups;
}

/**
 * Groups rows that match on every column but the ignored ones (Smart Deduplicate: the same
 * record entered twice under two ids). Any blank matches any blank, as the count that found them does.
 */
function rowGroupsIgnoring(columns: readonly ColumnData[], ignore: ReadonlySet<number>, rowCount: number): number[][] {
  const compared = columns.filter((_, index) => !ignore.has(index));
  const cell = (column: ColumnData, row: number): string => (column.isNull(column.raw[row]) ? "" : column.raw[row]!);
  const hashes = new Uint32Array(rowCount).fill(0x811c9dc5);
  for (const column of compared) {
    for (let row = 0; row < rowCount; row++) {
      const value = cell(column, row);
      let hash = hashes[row]!;
      for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 0x01000193);
      hashes[row] = Math.imul(hash ^ 0x2f, 0x01000193);
    }
  }
  const buckets = new Map<number, { id: number; rep: number }[]>();
  const groups: number[][] = [];
  for (let row = 0; row < rowCount; row++) {
    const bucket = buckets.get(hashes[row]!) ?? [];
    if (bucket.length === 0) buckets.set(hashes[row]!, bucket);
    const match = bucket.find((entry) => compared.every((column) => cell(column, row) === cell(column, entry.rep)));
    if (match !== undefined) {
      groups[match.id]!.push(row);
      continue;
    }
    bucket.push({ id: groups.length, rep: row });
    groups.push([row]);
  }
  return groups;
}

function dedupeColumns(columns: readonly ColumnData[], keep: DedupeKeep, ignore?: readonly number[]): ColumnData[] {
  const rowCount = columns.length > 0 ? columns[0].raw.length : 0;
  if (rowCount === 0) return columns.slice();
  const groups = ignore !== undefined && ignore.length > 0 ? rowGroupsIgnoring(columns, new Set(ignore), rowCount) : rowGroups(columns, rowCount);
  const mask = new Uint8Array(rowCount);
  for (const group of groups) {
    if (keep === "none") {
      if (group.length === 1) mask[group[0]] = 1;
    } else if (keep === "first") {
      mask[group[0]] = 1;
    } else {
      mask[group[group.length - 1]] = 1;
    }
  }
  return columns.map((column) => rebuildColumn(column, filterRaw(column.raw, mask)));
}

/** A name not yet taken: "total", or "total (2)" when it is. */
export function freeColumnName(base: string, taken: Iterable<string>): string {
  const names = new Set([...taken].map((name) => name.toLowerCase()));
  const clean = base.trim() || "New column";
  let name = clean;
  for (let suffix = 2; names.has(name.toLowerCase()); suffix++) name = `${clean} (${suffix})`;
  return name;
}

/** Inserts the column a formula computes; a formula that no longer reads leaves the table as it was. */
function deriveColumn(columns: readonly ColumnData[], op: TransformOp & { kind: "derive" }): ColumnData[] {
  const compiled = compileFormula(op.formula, columns.map((c) => ({ name: c.name, type: c.type })));
  if (!compiled.ok) return columns.slice();
  const rowCount = columns[0]?.raw.length ?? 0;
  const result = evaluateFormula(compiled, columns, rowCount);
  // What the formula writes is data, even a word that usually means missing ("Unknown", "N/A").
  const keep = new Set(result.raw.filter((value) => value !== "" && isNullToken(value)));
  const column = ColumnData.create(freeColumnName(op.name, columns.map((c) => c.name)), result.raw, { extra: new Set(), keep });
  column.setType(result.type, true);
  const next = columns.slice();
  next.splice(Math.max(0, Math.min(op.at, next.length)), 0, column);
  return next;
}

/** Appends a Yes/No column marking the outlier cells of one column. */
function flagAnomaliesColumn(
  columns: readonly ColumnData[],
  op: TransformOp & { kind: "flagAnomalies" },
): ColumnData[] {
  const column = columns[op.column];
  if (column === undefined) return columns.slice();
  const rowCount = column.raw.length;
  const anomalies = computeAnomalies([column], rowCount);
  const valueBits = anomalies.valueColumnBits[0] ?? null;
  const lengthBits = anomalies.lengthColumnBits[0] ?? null;
  const raw = new Array<string>(rowCount);
  for (let row = 0; row < rowCount; row++) {
    raw[row] = (valueBits?.get(row) ?? false) || (lengthBits?.get(row) ?? false) ? "Yes" : "No";
  }
  const base = op.name?.trim() !== "" && op.name !== undefined ? op.name.trim() : `flag: ${column.name}`;
  const taken = new Set(columns.map((entry) => entry.name));
  let name = base;
  let suffix = 2;
  while (taken.has(name)) name = `${base} (${suffix++})`;
  return [...columns, ColumnData.create(name, raw)];
}

/**
 * Clamps numeric values to the symmetric percentile fences (1 => p1/p99),
 * leaving in-range cells and non-numeric text untouched. Values already
 * inside the fences keep their original spelling.
 */
function winsorizeColumn(
  columns: readonly ColumnData[],
  op: TransformOp & { kind: "winsorize" },
): ColumnData[] {
  const column = columns[op.column];
  if (column === undefined) return columns.slice();
  const numbers = column.numbers();
  const finite: number[] = [];
  for (let row = 0; row < numbers.length; row++) {
    if (Number.isFinite(numbers[row])) finite.push(numbers[row]);
  }
  if (finite.length < 20) return columns.slice();
  finite.sort((a, b) => a - b);
  const percent = Math.max(0.1, Math.min(25, op.percent));
  const quantile = (q: number): number =>
    finite[Math.min(finite.length - 1, Math.max(0, Math.round((finite.length - 1) * q)))] ?? 0;
  const lo = quantile(percent / 100);
  const hi = quantile(1 - percent / 100);
  if (!(hi > lo)) return columns.slice();
  const raw = column.raw.slice();
  for (let row = 0; row < numbers.length; row++) {
    const value = numbers[row];
    if (!Number.isFinite(value)) continue;
    if (value < lo) raw[row] = formatNumber(lo);
    else if (value > hi) raw[row] = formatNumber(hi);
  }
  return replaceColumn(columns, op.column, column, raw);
}

/** Applies a user-chosen range; non-numeric text and in-range cells keep their spelling. */
function clipColumn(
  columns: readonly ColumnData[],
  op: TransformOp & { kind: "clip" },
): ColumnData[] {
  const column = columns[op.column];
  if (column === undefined) return columns.slice();
  const { min, max } = op;
  if (min === null && max === null) return columns.slice();
  const numbers = column.numbers();
  const raw = column.raw.slice();
  for (let row = 0; row < numbers.length; row++) {
    const value = numbers[row];
    if (!Number.isFinite(value)) continue;
    if (min !== null && value < min) raw[row] = op.outside === "blank" ? "" : formatNumber(min);
    else if (max !== null && value > max) raw[row] = op.outside === "blank" ? "" : formatNumber(max);
  }
  return replaceColumn(columns, op.column, column, raw);
}

function roundColumn(
  columns: readonly ColumnData[],
  op: TransformOp & { kind: "round" },
): ColumnData[] {
  const column = columns[op.column];
  if (column === undefined) return columns.slice();
  const decimals = Math.max(-MAX_DECIMALS, Math.min(MAX_DECIMALS, Math.round(op.decimals)));
  const factor = 10 ** -decimals;
  const raw = new Array<string>(column.raw.length);
  for (let i = 0; i < column.raw.length; i++) {
    const value = column.raw[i];
    const parsed = parseNumber(value);
    if (!Number.isFinite(parsed)) {
      raw[i] = value;
      continue;
    }
    // Negative decimals round to the left (e.g. -1 -> nearest 10).
    raw[i] =
      decimals >= 0 ? parsed.toFixed(decimals) : String(Math.round(parsed / factor) * factor);
  }
  return replaceColumn(columns, op.column, column, raw);
}

function groupByColumns(
  columns: readonly ColumnData[],
  op: TransformOp & { kind: "groupBy" },
): ColumnData[] {
  const dimension = columns[op.dimension];
  if (dimension === undefined) return columns.slice();
  const measure = op.measure === null ? null : columns[op.measure];
  const measureNumbers = measure === null ? null : measure.numbers();

  const groups = new Map<string, GroupAccumulator>();
  const order: string[] = [];
  for (let row = 0; row < dimension.raw.length; row++) {
    const key = dimension.raw[row];
    let acc = groups.get(key);
    if (acc === undefined) {
      acc = {
        count: 0,
        finite: 0,
        sum: 0,
        min: Infinity,
        max: -Infinity,
        values: op.aggregate === "median" ? [] : null,
      };
      groups.set(key, acc);
      order.push(key);
    }
    acc.count++;
    if (measureNumbers !== null) {
      const value = measureNumbers[row];
      if (Number.isFinite(value)) {
        acc.finite++;
        acc.sum += value;
        if (value < acc.min) acc.min = value;
        if (value > acc.max) acc.max = value;
        acc.values?.push(value);
      }
    }
  }

  const keys = order.slice().sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const groupRaw = new Array<string>(keys.length);
  const aggregateRaw = new Array<string>(keys.length);
  for (let i = 0; i < keys.length; i++) {
    const acc = groups.get(keys[i]) as GroupAccumulator;
    groupRaw[i] = keys[i];
    aggregateRaw[i] = aggregateValue(op.aggregate, acc);
  }

  const measureName = measure === null ? null : measure.name;
  return [
    ColumnData.create(dimension.name, groupRaw),
    ColumnData.create(aggregateHeader(op.aggregate, measureName), aggregateRaw),
  ];
}

function aggregateValue(aggregate: Aggregate, acc: GroupAccumulator): string {
  if (aggregate === "count") return String(acc.count);
  if (acc.finite === 0) return "";
  switch (aggregate) {
    case "sum":
      return formatNumber(acc.sum);
    case "mean":
      return formatNumber(acc.sum / acc.finite);
    case "min":
      return formatNumber(acc.min);
    case "max":
      return formatNumber(acc.max);
    case "median": {
      const values = acc.values ?? [];
      if (values.length === 0) return "";
      values.sort((a, b) => a - b);
      const mid = values.length >>> 1;
      const median = values.length % 2 === 0 ? (values[mid - 1] + values[mid]) / 2 : values[mid];
      return formatNumber(median);
    }
  }
}

function aggregateHeader(aggregate: Aggregate, measureName: string | null): string {
  if (measureName === null) return AGGREGATE_LABELS[aggregate];
  return `${AGGREGATE_LABELS[aggregate]}(${measureName})`;
}

/** Header a dimension produces in an aggregate transform. */
export function dimensionHeader(
  spec: DimensionSpec,
  schema: readonly { name: string }[],
): string {
  const base = schema[spec.column]?.name ?? `Column ${spec.column + 1}`;
  const by = spec.by;
  if (typeof by === "object" && "time" in by) return `${base} (${by.time})`;
  if (typeof by === "object" && "datePart" in by) return `${base} (${by.datePart})`;
  if (typeof by === "object" && "bin" in by) {
    const suffix =
      "width" in by.bin ? `bin ${by.bin.width}` : "n" in by.bin ? `${by.bin.n} bins` : "bins";
    return `${base} (${suffix})`;
  }
  return base;
}

/** Header a measure produces in an aggregate transform. */
export function measureHeader(
  measure: MeasureSpec,
  schema: readonly { name: string }[],
): string {
  if (measure.agg === "expr") return measure.expr ?? "expr";
  const name =
    measure.column === null ? "rows" : schema[measure.column]?.name ?? `Column ${measure.column + 1}`;
  return `${measure.agg}(${name})`;
}

/** The multi-dimension, multi-measure group-by transform. */
function aggregateColumns(
  columns: readonly ColumnData[],
  op: TransformOp & { kind: "aggregate" },
): ColumnData[] {
  const rowCount = columns[0]?.raw.length ?? 0;
  const ids = Uint32Array.from({ length: rowCount }, (_, index) => index);
  const view: ViewDef = {
    id: "transform",
    name: "Aggregate",
    dimensions: op.dimensions,
    measures: op.measures,
    fill: op.fill ?? "none",
    sort: { key: "dim0", dir: "asc" },
    limit: 1_000_000,
    respectFilters: false,
  };
  const result = computeAggregate(view, columns, rowCount, ids);
  const out: ColumnData[] = [];
  result.dimensionNames.forEach((name, d) => {
    out.push(ColumnData.create(name, result.dimensions[d].slice()));
  });
  result.measureNames.forEach((name, m) => {
    const values = result.measures[m];
    const raw = new Array<string>(values.length);
    for (let i = 0; i < values.length; i++) {
      raw[i] = Number.isFinite(values[i]) ? formatNumber(values[i]) : "";
    }
    const column = ColumnData.create(name, raw);
    column.setType("number");
    out.push(column);
  });
  return out;
}

function imputeColumns(
  columns: readonly ColumnData[],
  op: TransformOp & { kind: "impute" },
): ColumnData[] {
  const column = columns[op.column];
  if (column === undefined) return columns.slice();
  const raw = column.raw.slice();
  const strategy = op.strategy;

  if (strategy.kind === "forward" || strategy.kind === "backward") {
    if (strategy.kind === "forward") {
      let last: string | null = null;
      for (let i = 0; i < raw.length; i++) {
        if (column.isNull(raw[i])) {
          if (last !== null) raw[i] = last;
        } else {
          last = raw[i];
        }
      }
    } else {
      let next: string | null = null;
      for (let i = raw.length - 1; i >= 0; i--) {
        if (column.isNull(raw[i])) {
          if (next !== null) raw[i] = next;
        } else {
          next = raw[i];
        }
      }
    }
    return replaceColumn(columns, op.column, column, raw);
  }

  const numbers = column.numbers();
  if (op.groupColumn === null) {
    const fill = computeFill(column, numbers, strategy, null);
    if (fill !== null) {
      for (let i = 0; i < raw.length; i++) {
        if (column.isNull(raw[i])) raw[i] = fill;
      }
    }
  } else {
    const group = columns[op.groupColumn];
    if (group !== undefined) {
      const groups = new Map<string, number[]>();
      for (let i = 0; i < group.raw.length; i++) {
        const key = group.raw[i];
        let rows = groups.get(key);
        if (rows === undefined) {
          rows = [];
          groups.set(key, rows);
        }
        rows.push(i);
      }
      // A lookup fill ("each product has one category") fills only from the row's own group, never from the whole
      // column, and never for a row whose group is blank.
      const fallback = op.groupOnly === true ? null : computeFill(column, numbers, strategy, null);
      for (const [key, rows] of groups) {
        if (op.groupOnly === true && (key === undefined || group.isNull(key))) continue;
        const fill = computeFill(column, numbers, strategy, rows) ?? fallback;
        if (fill === null) continue;
        for (const row of rows) {
          if (column.isNull(raw[row])) raw[row] = fill;
        }
      }
    }
  }
  return replaceColumn(columns, op.column, column, raw);
}

/** Removes the strip text (or pattern) from a header; a header that would be left empty is kept as it was. */
export function headerTidier(strip: { text: string; regex: boolean } | undefined): (name: string) => string {
  if (strip === undefined || strip.text === "") return (name) => name;
  let matcher: RegExp | null = null;
  if (strip.regex) {
    try {
      matcher = new RegExp(strip.text, "gi");
    } catch {
      return (name) => name;
    }
  }
  return (name) => {
    const out = (matcher !== null ? name.replace(matcher, "") : name.split(strip.text).join("")).trim();
    return out === "" ? name : out;
  };
}

/** The headers a spread makes: the key values, with a clash against an id column or an earlier header made distinct. */
export function spreadHeaders(keys: readonly string[], taken: readonly string[]): string[] {
  const used = new Set(taken);
  return keys.map((key) => {
    let name = key === "" ? "(empty)" : key;
    let n = 2;
    while (used.has(name)) name = `${key === "" ? "(empty)" : key} (${n++})`;
    used.add(name);
    return name;
  });
}

/**
 * Long to wide (pandas pivot_table): the values of the key column become new columns, one row per distinct combination of the id
 * columns, each cell filled from the value column. Rows that share an id and a header are combined with the chosen aggregate.
 */
function spreadColumns(columns: readonly ColumnData[], op: TransformOp & { kind: "spread" }): ColumnData[] {
  const count = columns.length;
  const valid = (i: number): boolean => i >= 0 && i < count;
  if (!valid(op.key) || !valid(op.value)) return columns.slice();
  const index = op.index.filter((i) => valid(i) && i !== op.key && i !== op.value);
  const keyColumn = columns[op.key];
  const valueColumn = columns[op.value];
  const rowCount = keyColumn.raw.length;
  const labelOf = (row: number): string => (keyColumn.isNull(keyColumn.raw[row]) ? "" : keyColumn.raw[row]);

  let keys = op.keys !== undefined && op.keys.length > 0 ? [...op.keys] : [];
  if (keys.length === 0) {
    const seen = new Set<string>();
    for (let row = 0; row < rowCount; row++) {
      const label = labelOf(row);
      if (!seen.has(label)) {
        seen.add(label);
        keys.push(label);
        if (keys.length > MAX_SPREAD_COLUMNS) break;
      }
    }
  }
  if (keys.length > MAX_SPREAD_COLUMNS) {
    throw new Error(`Spread would create more than ${MAX_SPREAD_COLUMNS} columns: “${keyColumn.name}” has too many different values`);
  }
  const position = new Map<string, number>();
  keys.forEach((key, j) => position.set(key, j));

  const groupOf = new Map<string, number>();
  const firstRow: number[] = [];
  const rowGroup = new Int32Array(rowCount);
  for (let row = 0; row < rowCount; row++) {
    let id = "";
    for (const i of index) id += `${columns[i].raw[row]}\u0001`;
    let g = groupOf.get(id);
    if (g === undefined) {
      g = firstRow.length;
      groupOf.set(id, g);
      firstRow.push(row);
    }
    rowGroup[row] = g;
  }
  const groups = firstRow.length;
  if (groups * keys.length > 5_000_000) {
    throw new Error(`Spread would create ${(groups * keys.length).toLocaleString()} cells (limit 5,000,000)`);
  }

  const numbers = op.aggregate === "first" || op.aggregate === "count" ? null : valueColumn.numbers();
  const total = groups * keys.length;
  const cellCount = new Int32Array(total);
  const cellFirst: (string | undefined)[] | null = op.aggregate === "first" ? new Array<string | undefined>(total) : null;
  const cellSum = numbers !== null ? new Float64Array(total) : null;
  const cellMin = op.aggregate === "min" ? new Float64Array(total).fill(Infinity) : null;
  const cellMax = op.aggregate === "max" ? new Float64Array(total).fill(-Infinity) : null;
  for (let row = 0; row < rowCount; row++) {
    const j = position.get(labelOf(row));
    if (j === undefined) continue;
    const cell = rowGroup[row] * keys.length + j;
    const raw = valueColumn.raw[row];
    if (valueColumn.isNull(raw)) continue;
    if (cellFirst !== null) {
      if (cellFirst[cell] === undefined) cellFirst[cell] = raw;
      cellCount[cell]++;
      continue;
    }
    if (numbers === null) {
      cellCount[cell]++;
      continue;
    }
    const v = numbers[row];
    if (!Number.isFinite(v)) continue;
    cellCount[cell]++;
    cellSum![cell] += v;
    if (cellMin !== null && v < cellMin[cell]) cellMin[cell] = v;
    if (cellMax !== null && v > cellMax[cell]) cellMax[cell] = v;
  }

  const out: ColumnData[] = index.map((i) => {
    const raw = firstRow.map((row) => columns[i].raw[row]);
    const rebuilt = ColumnData.create(columns[i].name, raw);
    rebuilt.setType(columns[i].type);
    return rebuilt;
  });
  const headers = spreadHeaders(keys, out.map((column) => column.name));
  keys.forEach((_, j) => {
    const raw = new Array<string>(groups);
    for (let g = 0; g < groups; g++) {
      const cell = g * keys.length + j;
      let text = "";
      if (cellCount[cell] > 0) {
        switch (op.aggregate) {
          case "first": text = cellFirst![cell] ?? ""; break;
          case "count": text = String(cellCount[cell]); break;
          case "sum": text = formatNumber(cellSum![cell]); break;
          case "mean": text = formatNumber(cellSum![cell] / cellCount[cell]); break;
          case "min": text = formatNumber(cellMin![cell]); break;
          case "max": text = formatNumber(cellMax![cell]); break;
        }
      }
      raw[g] = text;
    }
    out.push(ColumnData.create(headers[j], raw));
  });
  return out;
}

/**
 * pandas-style melt: unpivots value columns into (variable, value) pairs while
 * keeping id columns. Value columns default to every non-id column. Row order
 * is variable-major, matching pandas.
 */
function meltColumns(
  columns: readonly ColumnData[],
  op: TransformOp & { kind: "melt" },
): ColumnData[] {
  const columnCount = columns.length;
  const idVars = op.idVars.filter((index) => index >= 0 && index < columnCount);
  const idSet = new Set(idVars);
  const valueVars = (
    op.valueVars.length > 0
      ? op.valueVars
      : columns.map((_, index) => index).filter((index) => !idSet.has(index))
  ).filter((index) => index >= 0 && index < columnCount);
  if (valueVars.length === 0) return columns.slice();

  const rowCount = columnCount > 0 ? columns[0].raw.length : 0;
  const outRows = rowCount * valueVars.length;
  if (outRows > MAX_MELT_ROWS) {
    throw new Error(
      `Melt would create ${outRows.toLocaleString()} rows (limit ${MAX_MELT_ROWS.toLocaleString()})`,
    );
  }

  const varName = op.varName.trim() === "" ? "variable" : op.varName.trim();
  const valueName = op.valueName.trim() === "" ? "value" : op.valueName.trim();

  const idRaw = idVars.map(() => new Array<string>(outRows));
  const varRaw = new Array<string>(outRows);
  const valueRaw = new Array<string>(outRows);

  const tidy = headerTidier(op.strip);
  let cursor = 0;
  for (const valueIndex of valueVars) {
    const valueColumn = columns[valueIndex];
    const label = tidy(valueColumn.name);
    for (let row = 0; row < rowCount; row++) {
      if (op.dropEmpty === true && valueColumn.isNull(valueColumn.raw[row])) continue;
      for (let i = 0; i < idVars.length; i++) {
        idRaw[i][cursor] = columns[idVars[i]].raw[row];
      }
      varRaw[cursor] = label;
      valueRaw[cursor] = valueColumn.raw[row];
      cursor++;
    }
  }

  if (cursor < outRows) {
    for (const part of idRaw) part.length = cursor;
    varRaw.length = cursor;
    valueRaw.length = cursor;
  }
  const out: ColumnData[] = idVars.map((index, i) => {
    const rebuilt = ColumnData.create(columns[index].name, idRaw[i]);
    rebuilt.setType(columns[index].type);
    return rebuilt;
  });
  out.push(ColumnData.create(varName, varRaw), ColumnData.create(valueName, valueRaw));
  return out;
}

/** Computes the fill value for a strategy, optionally over a row subset. */
function computeFill(
  column: ColumnData,
  numbers: Float64Array,
  strategy: ImputeStrategy,
  rows: readonly number[] | null,
): string | null {
  switch (strategy.kind) {
    case "constant":
      return strategy.value;
    case "mean":
    case "median": {
      const values: number[] = [];
      const collect = (row: number): void => {
        const value = numbers[row];
        if (Number.isFinite(value)) values.push(value);
      };
      if (rows === null) {
        for (let i = 0; i < numbers.length; i++) collect(i);
      } else {
        for (const row of rows) collect(row);
      }
      if (values.length === 0) return null;
      if (strategy.kind === "mean") {
        let sum = 0;
        for (const value of values) sum += value;
        return formatNumber(sum / values.length);
      }
      values.sort((a, b) => a - b);
      const mid = values.length >>> 1;
      const median = values.length % 2 === 0 ? (values[mid - 1] + values[mid]) / 2 : values[mid];
      return formatNumber(median);
    }
    case "mode": {
      const counts = new Map<string, number>();
      const collect = (row: number): void => {
        const value = column.raw[row];
        if (!column.isNull(value)) counts.set(value, (counts.get(value) ?? 0) + 1);
      };
      if (rows === null) {
        for (let i = 0; i < column.raw.length; i++) collect(i);
      } else {
        for (const row of rows) collect(row);
      }
      let best: string | null = null;
      let bestCount = 0;
      for (const [label, count] of counts) {
        if (best === null || count > bestCount || (count === bestCount && label < best)) {
          best = label;
          bestCount = count;
        }
      }
      return best;
    }
    default:
      return null;
  }
}

function strategyLabel(strategy: ImputeStrategy): string {
  switch (strategy.kind) {
    case "constant":
      return `“${strategy.value}”`;
    case "mean":
      return "mean";
    case "median":
      return "median";
    case "mode":
      return "mode";
    case "forward":
      return "previous value";
    case "backward":
      return "next value";
  }
}

function quoted(name: string): string {
  return `“${name}”`;
}

/**
 * Names of the columns that Cluster and Outlier steps appended. Clustering on them would be circular
 * (a cluster column separates its own groups perfectly), so the Clusters page leaves them out.
 */
export function analysisOutputNames(base: readonly ColumnSchema[], ops: readonly TransformOp[]): string[] {
  const out: string[] = [];
  let schema = base.slice();
  for (const op of ops) {
    const next = schemaAfter(schema, op);
    if (op.kind === "cluster" || op.kind === "flagOutliers") out.push(...next.slice(schema.length).map((column) => column.name));
    schema = next;
  }
  return out;
}

export function describeTransformOp(op: TransformOp, headers: readonly string[]): string {
  const nameAt = (index: number): string => headers[index] ?? `#${index + 1}`;
  switch (op.kind) {
    case "dedupe":
      return op.ignore !== undefined && op.ignore.length > 0
        ? `Smart Deduplicate: remove rows that repeat ignoring ${op.ignore.map((column) => quoted(nameAt(column))).join(", ")} (${DEDUPE_LABELS[op.keep].toLowerCase()})`
        : `Remove duplicate rows (${DEDUPE_LABELS[op.keep].toLowerCase()})`;
    case "drop":
      return `Drop column ${quoted(nameAt(op.column))}`;
    case "round":
      return `Round ${quoted(nameAt(op.column))} to ${op.decimals} decimal place${op.decimals === 1 ? "" : "s"}`;
    case "groupBy": {
      const dimension = quoted(nameAt(op.dimension));
      if (op.measure === null) return `Count rows grouped by ${dimension}`;
      return `${AGGREGATE_LABELS[op.aggregate]} of ${quoted(nameAt(op.measure))} grouped by ${dimension}`;
    }
    case "impute": {
      const name = quoted(nameAt(op.column));
      const group =
        op.groupColumn === null
          ? ""
          : op.groupOnly === true
            ? `, taken from ${quoted(nameAt(op.groupColumn))} (each blank gets the usual value for its ${quoted(nameAt(op.groupColumn))}; rows without one stay blank)`
            : `, computed within ${quoted(nameAt(op.groupColumn))}`;
      return `Fill missing values in ${name} using ${strategyLabel(op.strategy)}${group}`;
    }
    case "knn": {
      const count = op.fill.length;
      const names = op.fill.map((index) => quoted(nameAt(index))).join(", ");
      return `KNN impute ${count} column${count === 1 ? "" : "s"} (k=${op.k}) — fill: ${names}`;
    }
    case "melt": {
      const idNames = op.idVars.map((index) => quoted(nameAt(index)));
      const valueCount =
        op.valueVars.length > 0 ? op.valueVars.length : Math.max(0, headers.length - op.idVars.length);
      return `Melt to long: ${valueCount} value column${valueCount === 1 ? "" : "s"} (id: ${idNames.join(", ") || "none"})${op.dropEmpty === true ? ", empty cells skipped" : ""}${op.strip !== undefined && op.strip.text !== "" ? `, “${op.strip.text}” removed from the headers` : ""}`;
    }
    case "spread": {
      const idNames = op.index.map((index) => quoted(nameAt(index)));
      const across = op.keys !== undefined && op.keys.length > 0 ? ` (${op.keys.length})` : "";
      return `Spread to wide: ${quoted(nameAt(op.key))} values${across} become columns, ${quoted(nameAt(op.value))} fills them${op.aggregate === "first" ? "" : ` (${op.aggregate})`} (id: ${idNames.join(", ") || "none"})`;
    }
    case "combineDate": {
      const count = op.parts.length;
      const zone = op.timeZone.trim() === "" ? "naive" : op.timeZone.trim();
      return `Combine ${count} column${count === 1 ? "" : "s"} into ${op.output} ${quoted(
        op.outputName.trim() || op.output,
      )} (${zone}${op.dropParts ? ", drop sources" : ""})`;
    }
    case "splitColumn": {
      const mode = op.regex ? "regex" : "delimiter";
      return `Split ${quoted(nameAt(op.column))} on ${mode} ${quoted(op.pattern)} into new columns${
        op.dropOriginal ? " (drop original)" : ""
      }`;
    }
    case "explodeColumn":
      return `Explode ${quoted(nameAt(op.column))} on ${op.regex ? "regex" : "delimiter"} ${quoted(op.pattern)} into one row per value`;
    case "aggregate": {
      const dims = op.dimensions.map((spec) => {
        const name = quoted(nameAt(spec.column));
        const by = spec.by;
        if (typeof by === "object" && "time" in by) return `${name} by ${by.time}`;
        if (typeof by === "object" && "datePart" in by) return `${name} by ${by.datePart}`;
        return name;
      });
      const measures = op.measures
        .map((measure) =>
          measure.agg === "expr"
            ? `“${measure.expr ?? "expr"}”`
            : `${measure.agg} of ${
                measure.column === null ? "rows" : quoted(nameAt(measure.column))
              }`,
        )
        .join(", ");
      return `Aggregate: ${measures} grouped by ${dims.join(", ")}`;
    }
    case "flagAnomalies":
      return `Flag unusual cells in ${quoted(nameAt(op.column))} (Yes/No column)`;
    case "derive":
      return `Added ${quoted(op.name)} = ${op.formula}`;
    case "cluster":
      return `Added ${quoted(op.name)}: ${CLUSTER_METHOD_LABELS[op.model.method]}, ${op.model.k} cluster${op.model.k === 1 ? "" : "s"} from ${op.columns.map((index) => quoted(nameAt(index))).join(", ")}`;
    case "flagOutliers":
      return `Added ${quoted(op.name)}: ${OUTLIER_METHOD_NAMES[op.method]} flags the top ${+(op.contamination * 100).toFixed(2)}% of rows on ${op.columns.map((index) => quoted(nameAt(index))).join(", ")}`;
    case "winsorize":
      return `Winsorise ${quoted(nameAt(op.column))} at the ${op.percent}% / ${
        100 - op.percent
      }% percentiles`;
    case "clip": {
      const range =
        op.min !== null && op.max !== null
          ? `${formatNumber(op.min)} to ${formatNumber(op.max)}`
          : op.min !== null
            ? `at least ${formatNumber(op.min)}`
            : `at most ${formatNumber(op.max ?? 0)}`;
      return op.outside === "blank"
        ? `Empty ${quoted(nameAt(op.column))} values outside ${range}`
        : `Clip ${quoted(nameAt(op.column))} to ${range}`;
    }
    case "lookup": {
      const brought = op.table.columns.map((column) => quoted(column.name)).join(", ");
      return `Joined ${brought} from ${quoted(op.source.name)} by ${quoted(nameAt(op.key))}${op.keepUnmatched ? "" : ", rows with no match left out"}`;
    }
  }
}

/** Technical signature shown as the second line of a recorded step. */
export function describeTransformOpDetail(op: TransformOp, headers: readonly string[]): string {
  const nameAt = (index: number): string => JSON.stringify(headers[index] ?? `#${index + 1}`);
  switch (op.kind) {
    case "dedupe":
      return op.ignore !== undefined && op.ignore.length > 0 ? `dedupe(keep=${op.keep}, ignore=[${op.ignore.map(nameAt).join(", ")}])` : `dedupe(keep=${op.keep})`;
    case "drop":
      return `drop(column=${nameAt(op.column)})`;
    case "round":
      return `round(column=${nameAt(op.column)}, decimals=${op.decimals})`;
    case "groupBy":
      return `groupBy(dimension=${nameAt(op.dimension)}, measure=${
        op.measure === null ? "null" : nameAt(op.measure)
      }, aggregate=${op.aggregate})`;
    case "impute": {
      const strategy =
        op.strategy.kind === "constant"
          ? `constant(${JSON.stringify(op.strategy.value)})`
          : op.strategy.kind;
      return `impute(column=${nameAt(op.column)}, strategy=${strategy}, groupColumn=${
        op.groupColumn === null ? "null" : nameAt(op.groupColumn)
      })`;
    }
    case "knn":
      return `knn(fill=[${op.fill.map(nameAt).join(", ")}], predictors=[${op.predictors
        .map(nameAt)
        .join(", ")}], k=${op.k})`;
    case "melt":
      return `melt(idVars=[${op.idVars.map(nameAt).join(", ")}], valueVars=[${op.valueVars
        .map(nameAt)
        .join(", ")}], varName=${JSON.stringify(op.varName)}, valueName=${JSON.stringify(op.valueName)}${op.dropEmpty === true ? ", dropEmpty=true" : ""}${op.strip !== undefined ? `, strip=${JSON.stringify(op.strip)}` : ""})`;
    case "spread":
      return `spread(index=[${op.index.map(nameAt).join(", ")}], key=${nameAt(op.key)}, value=${nameAt(op.value)}, aggregate=${op.aggregate}, keys=${JSON.stringify(op.keys ?? null)})`;
    case "combineDate":
      return `combineDate(parts=[${op.parts
        .map((part) => `${nameAt(part.column)}=${part.role}`)
        .join(", ")}], output=${op.output}, order=${op.order}, timeZone=${JSON.stringify(
        op.timeZone,
      )}, dropParts=${op.dropParts})`;
    case "splitColumn":
      return `splitColumn(column=${nameAt(op.column)}, pattern=${JSON.stringify(op.pattern)}, regex=${op.regex}, dropEmpty=${op.dropEmpty}, dropOriginal=${op.dropOriginal}, prefix=${JSON.stringify(op.prefix)})`;
    case "explodeColumn":
      return `explodeColumn(column=${nameAt(op.column)}, pattern=${JSON.stringify(op.pattern)}, regex=${op.regex}, trim=${op.trim}, dropEmpty=${op.dropEmpty})`;
    case "aggregate":
      return `aggregate(dimensions=[${op.dimensions
        .map((spec) => nameAt(spec.column))
        .join(", ")}], measures=[${op.measures
        .map((measure) =>
          measure.agg === "expr"
            ? `expr(${JSON.stringify(measure.expr ?? "")})`
            : `${measure.agg}(${measure.column === null ? "*" : nameAt(measure.column)})`,
        )
        .join(", ")}], fill=${op.fill ?? "none"})`;
    case "flagAnomalies":
      return `flagAnomalies(column=${nameAt(op.column)})`;
    case "derive":
      return `derive(name=${JSON.stringify(op.name)}, at=${op.at}, formula=${JSON.stringify(op.formula)})`;
    case "cluster":
      return `cluster(columns=[${op.columns.map(nameAt).join(", ")}], method=${op.model.method}, k=${op.model.k}${op.model.eps === undefined ? "" : `, eps=${op.model.eps.toFixed(3)}`}, values=${op.values})`;
    case "flagOutliers":
      return `flagOutliers(method=${op.method}, columns=[${op.columns.map(nameAt).join(", ")}], contamination=${op.contamination}${op.trees === undefined ? "" : `, trees=${op.trees}`}, seed=${op.seed}, values=${op.values})`;
    case "winsorize":
      return `winsorize(column=${nameAt(op.column)}, percent=${op.percent})`;
    case "clip":
      return `clip(column=${nameAt(op.column)}, min=${op.min ?? "None"}, max=${op.max ?? "None"}, outside=${op.outside})`;
    case "lookup":
      return `lookup(key=${nameAt(op.key)}, source=${JSON.stringify(op.source.name)}, on=${JSON.stringify(op.source.key)}, columns=[${op.table.columns.map((c) => c.name).join(", ")}], match=${op.settings.mode}${op.settings.mode === "fuzzy" ? `/${["strict", "normal", "loose"][op.settings.strictness]}` : ""}, capitals=${op.settings.caseSensitive ? "matter" : "ignored"}, unmatched=${op.keepUnmatched ? "kept" : "left out"})`;
  }
}

/** Schema produced by applying an op, used by the UI to chain steps. */
export function schemaAfter(schema: readonly ColumnSchema[], op: TransformOp): ColumnSchema[] {
  switch (op.kind) {
    case "dedupe":
      return schema.slice();
    case "drop":
      return schema.filter((_, index) => index !== op.column);
    case "round":
    case "impute":
    case "knn":
      return schema.slice();
    case "groupBy": {
      const dimension = schema[op.dimension];
      const measure = op.measure === null ? null : schema[op.measure];
      return [
        {
          name: dimension?.name ?? `Column ${op.dimension + 1}`,
          numeric: dimension?.numeric ?? false,
        },
        { name: aggregateHeader(op.aggregate, measure?.name ?? null), numeric: true },
      ];
    }
    case "melt": {
      const idSet = new Set(op.idVars);
      const valueVars = (
        op.valueVars.length > 0
          ? op.valueVars
          : schema.map((_, index) => index).filter((index) => !idSet.has(index))
      ).filter((index) => index >= 0 && index < schema.length);
      const numeric =
        valueVars.length > 0 && valueVars.every((index) => schema[index]?.numeric === true);
      const idSchema = op.idVars
        .filter((index) => index >= 0 && index < schema.length)
        .map((index) => ({ name: schema[index].name, numeric: schema[index].numeric }));
      return [
        ...idSchema,
        { name: op.varName.trim() || "variable", numeric: false },
        { name: op.valueName.trim() || "value", numeric },
      ];
    }
    case "spread": {
      const idSchema = op.index
        .filter((index) => index >= 0 && index < schema.length && index !== op.key && index !== op.value)
        .map((index) => ({ name: schema[index].name, numeric: schema[index].numeric }));
      const numeric = op.aggregate === "count" || op.aggregate === "sum" || op.aggregate === "mean" || op.aggregate === "min" || op.aggregate === "max" || schema[op.value]?.numeric === true;
      const keys = op.keys !== undefined ? spreadHeaders(op.keys, idSchema.map((c) => c.name)) : [];
      return [...idSchema, ...keys.map((name) => ({ name, numeric }))];
    }
    case "combineDate": {
      const dropped = new Set(op.dropParts ? op.parts.map((part) => part.column) : []);
      const kept = schema.filter((_, index) => !dropped.has(index));
      const base = op.outputName.trim() || (op.output === "date" ? "date" : "datetime");
      const taken = new Set(kept.map((entry) => entry.name));
      let name = base;
      let suffix = 2;
      while (taken.has(name)) name = `${base} (${suffix++})`;
      return [...kept, { name, numeric: false, type: op.output }];
    }
    case "splitColumn": {
      // The number of new columns depends on the data, so schema tracking keeps
      // only the source column (or removes it); the panel refreshes pickers
      // from the transform preview's actual column names.
      if (!op.dropOriginal) return schema.slice();
      return schema.filter((_, index) => index !== op.column);
    }
    case "explodeColumn":
      return schema.map((entry, index) => (index === op.column ? { name: entry.name, numeric: false } : entry));
    case "aggregate": {
      const dims = op.dimensions
        .filter((spec) => schema[spec.column] !== undefined)
        .map((spec) => ({ name: dimensionHeader(spec, schema), numeric: false }));
      const measures = op.measures.map((measure) => ({
        name: measureHeader(measure, schema),
        numeric: true,
      }));
      return [...dims, ...measures];
    }
    case "flagAnomalies": {
      const base = schema[op.column]?.name ?? `Column ${op.column + 1}`;
      const flagBase =
        op.name !== undefined && op.name.trim() !== "" ? op.name.trim() : `flag: ${base}`;
      const taken = new Set(schema.map((entry) => entry.name));
      let name = flagBase;
      let suffix = 2;
      while (taken.has(name)) name = `${flagBase} (${suffix++})`;
      return [...schema, { name, numeric: false }];
    }
    case "derive": {
      const compiled = compileFormula(op.formula, schema.map((c) => ({ name: c.name, type: c.type ?? (c.numeric ? "number" : "string") })));
      if (!compiled.ok) return schema.slice();
      const type = outputColumnType(compiled.type);
      const next = schema.slice();
      next.splice(Math.max(0, Math.min(op.at, next.length)), 0, {
        name: freeColumnName(op.name, schema.map((c) => c.name)),
        numeric: type === "integer" || type === "number",
        type,
      });
      return next;
    }
    case "cluster": {
      const names = clusterOutputNames(op, schema.map((entry) => entry.name));
      return [
        ...schema,
        { name: names.label, numeric: op.values !== "name" },
        ...(names.title === undefined ? [] : [{ name: names.title, numeric: false }]),
        ...(names.distance === undefined ? [] : [{ name: names.distance, numeric: true }]),
        ...(names.confidence === undefined ? [] : [{ name: names.confidence, numeric: true }]),
      ];
    }
    case "flagOutliers": {
      const names = outlierOutputNames(op, schema.map((entry) => entry.name));
      return [
        ...schema,
        { name: names.label, numeric: op.values === "number" },
        ...(names.flag === undefined ? [] : [{ name: names.flag, numeric: true }]),
        ...(names.score === undefined ? [] : [{ name: names.score, numeric: true }]),
        ...(names.methods === undefined ? [] : [{ name: names.methods, numeric: false }]),
        ...(names.reason === undefined ? [] : [{ name: names.reason, numeric: false }]),
      ];
    }
    case "winsorize":
    case "clip":
      return schema.slice();
    case "lookup": {
      const names = lookupColumnNames(op, schema.map((c) => c.name));
      return [...schema, ...op.table.columns.map((column, c) => ({ name: names[c]!, numeric: lookupColumnNumeric(column.values) }))];
    }
  }
}
