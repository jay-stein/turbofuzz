/**
 * The Clusters page's request, end to end: optionally pick the columns (cluster-select.ts), optionally
 * pick k from the k-curve on them, then fit and work out everything the page shows. The worker and the
 * benchmark both run this, so the bench measures what the page waits for.
 */
import { buildMatrix, completeRows, computeClusterAnalysis, kCurveOn, pickK, planScaling, type ClusterAnalysis, type ClusterMethod, type ClusterScaling } from "./cluster.js";
import { selectClusterColumns, type ColumnSelection, type SelectStage } from "./cluster-select.js";

export interface ClusterRunInput {
  /** Table column indexes: the candidates when picking columns, else the columns to group on. */
  columns: number[];
  profileColumns: number[];
  method: ClusterMethod;
  k: number;
  eps: number | null;
  minPts: number;
  seed: number;
  scaling: ClusterScaling;
  autoLog: boolean;
  withKCurve: boolean;
  withCompare: boolean;
  auto?: { columns: boolean; k: boolean; profileLimit: number };
}

export interface ClusterRunResult extends ClusterAnalysis {
  columns: number[];
  profileColumns: number[];
  selection: ColumnSelection | null;
  autoK: number | null;
}

export function runClusterAnalysis(
  input: ClusterRunInput,
  read: (column: number) => Float64Array,
  name: (column: number) => string,
  ids: ArrayLike<number>,
  rowCount: number,
  progress: (stage: SelectStage | "k" | "fit", done: number, total: number) => void = () => undefined,
): ClusterRunResult {
  let columns = input.columns;
  let profileColumns = input.profileColumns;
  let selection: ColumnSelection | null = null;
  if (input.auto?.columns === true) {
    // The verdicts come back with table column indexes.
    const picked = selectClusterColumns(input.columns.map(read), input.columns.map(name), ids, { seed: input.seed, onStage: progress });
    const table = (position: number): number => input.columns[position];
    selection = {
      ...picked,
      chosen: picked.chosen.map(table),
      choices: picked.choices.map((choice) => ({ ...choice, column: table(choice.column), ...(choice.representedBy === undefined ? {} : { representedBy: table(choice.representedBy) }) })),
    };
    columns = selection.chosen;
    const others = input.columns.filter((column) => !columns.includes(column));
    profileColumns = [...columns, ...others].slice(0, Math.max(input.auto.profileLimit, columns.length));
  }
  // k from the same k-curve the page shows, on the grouped columns, before the fit.
  let k = input.k;
  let kCurve: ClusterAnalysis["kCurve"] = null;
  if (input.auto?.k === true && input.method !== "dbscan" && columns.length >= 2) {
    progress("k", 0, 1);
    const raw = columns.map(read);
    const rows = completeRows(raw, ids);
    if (rows.length >= 20) {
      const plan = planScaling(raw, rows, input.scaling, input.autoLog);
      kCurve = kCurveOn(buildMatrix(raw, rows, plan), rows.length, raw.length, plan, input.seed);
      k = pickK(kCurve) ?? k;
    }
    progress("k", 1, 1);
  }
  progress("fit", 0, 1);
  const result = computeClusterAnalysis(columns.map(read), profileColumns.map(read), ids, rowCount, {
    method: input.method,
    k,
    eps: input.eps ?? 1,
    minPts: input.minPts,
    seed: input.seed,
    scaling: input.scaling,
    autoLog: input.autoLog,
    epsOverride: input.eps,
    withKCurve: input.withKCurve && kCurve === null,
    withCompare: input.withCompare,
  });
  return { ...result, kCurve: kCurve ?? result.kCurve, columns, profileColumns, selection, autoK: kCurve === null ? null : k };
}
