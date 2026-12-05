/**
 * "What drives a number?" on the Relationships page: how much of a number column's variation each other column
 * explains, all on one scale (the share of variance explained):
 *
 *   category  η²: the share explained by the group averages
 *   number    r²: the share explained by a straight line
 *
 * Both overfit when the data are few or a category has many small groups (a column with a value per row explains
 * everything). So each is also scored out of sample: fitted on half the rows (chosen by a hash of the row number) and scored on the
 * other half, then the other way round, and averaged. A group unseen in the fitting half predicts that half's mean.
 * "On new rows" is that score, floored at 0.
 */

import type { ColumnData } from "./column.js";
import { hashedHalves } from "./correlation-checks.js";

export interface DriverGroup {
  label: string;
  n: number;
  mean: number;
}

export interface Driver {
  column: number;
  kind: "number" | "category";
  /** Share of the target's variance explained on all rows: η² or r². */
  share: number;
  /** The same, fitted on one half of the rows and scored on the other (averaged both ways, floored at 0). */
  fresh: number;
  /** Rows with both values. */
  n: number;
  /** Categories: the biggest groups' averages (by rows). Numbers: the target's average over five equal-count bands. */
  groups: DriverGroup[];
  /** Categories: how many groups in all. */
  levels?: number;
  /** Numbers: the correlation and the fitted line, target = slope × column + intercept. */
  r?: number;
  slope?: number;
  intercept?: number;
}

export interface DriversResult {
  target: number;
  /** Rows with a target value. */
  n: number;
  mean: number;
  drivers: Driver[];
}

const MIN_ROWS = 20;
const GROUPS_SHOWN = 12;
const MAX_LEVELS = 2000;

/** R² of predictions on the rows given, against those rows' own mean. */
function rsq(y: Float64Array, rows: readonly number[], predict: (row: number) => number): number {
  if (rows.length < 2) return 0;
  let mean = 0;
  for (const r of rows) mean += y[r]!;
  mean /= rows.length;
  let sse = 0, sst = 0;
  for (const r of rows) {
    const v = y[r]!, e = v - predict(r);
    sse += e * e;
    sst += (v - mean) * (v - mean);
  }
  return sst > 0 ? 1 - sse / sst : 0;
}

function categoryDriver(column: ColumnData, index: number, y: Float64Array, ids: Uint32Array, halves: [Uint32Array, Uint32Array]): Driver | null {
  const key = (row: number): string | null => {
    if (column.nullMask.get(row)) return null;
    const raw = (column.raw[row] ?? "").trim();
    return raw === "" ? null : raw;
  };
  const fit = (rows: Uint32Array): { means: Map<string, { sum: number; n: number }>; mean: number; used: number[] } => {
    const means = new Map<string, { sum: number; n: number }>();
    const used: number[] = [];
    let total = 0;
    for (const row of rows) {
      const v = y[row]!;
      if (!Number.isFinite(v)) continue;
      const k = key(row);
      if (k === null) continue;
      const g = means.get(k);
      if (g === undefined) means.set(k, { sum: v, n: 1 }); else { g.sum += v; g.n++; }
      total += v;
      used.push(row);
    }
    return { means, mean: used.length > 0 ? total / used.length : 0, used };
  };
  const all = fit(ids);
  if (all.used.length < MIN_ROWS || all.means.size < 2 || all.means.size > MAX_LEVELS) return null;
  const share = Math.max(0, rsq(y, all.used, (row) => { const g = all.means.get(key(row)!)!; return g.sum / g.n; }));
  const a = fit(halves[0]), b = fit(halves[1]);
  const across = (from: typeof a, to: typeof a): number => rsq(y, to.used, (row) => { const g = from.means.get(key(row)!); return g === undefined ? from.mean : g.sum / g.n; });
  const fresh = Math.max(0, (across(a, b) + across(b, a)) / 2);
  const groups = [...all.means.entries()]
    .sort((p, q) => q[1].n - p[1].n || p[0].localeCompare(q[0]))
    .slice(0, GROUPS_SHOWN)
    .map(([label, g]) => ({ label, n: g.n, mean: g.sum / g.n }));
  return { column: index, kind: "category", share, fresh, n: all.used.length, groups, levels: all.means.size };
}

function numberDriver(x: Float64Array, index: number, y: Float64Array, ids: Uint32Array, halves: [Uint32Array, Uint32Array]): Driver | null {
  const line = (rows: Uint32Array): { slope: number; intercept: number; r: number; used: number[] } => {
    let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    const used: number[] = [];
    for (const row of rows) {
      const a = x[row]!, b = y[row]!;
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      n++; sx += a; sy += b; sxx += a * a; syy += b * b; sxy += a * b;
      used.push(row);
    }
    const vx = sxx - (sx * sx) / n, vy = syy - (sy * sy) / n, cxy = sxy - (sx * sy) / n;
    const slope = vx > 0 ? cxy / vx : 0;
    return { slope, intercept: n > 0 ? (sy - slope * sx) / n : 0, r: vx > 0 && vy > 0 ? cxy / Math.sqrt(vx * vy) : 0, used };
  };
  const all = line(ids);
  if (all.used.length < MIN_ROWS) return null;
  const a = line(halves[0]), b = line(halves[1]);
  const across = (from: typeof a, to: typeof a): number => rsq(y, to.used, (row) => from.slope * x[row]! + from.intercept);
  const fresh = Math.max(0, (across(a, b) + across(b, a)) / 2);
  // Five bands of equal row counts along the column, each with the target's average.
  const sorted = [...all.used].sort((p, q) => x[p]! - x[q]!);
  const groups: DriverGroup[] = [];
  for (let k = 0; k < 5; k++) {
    const part = sorted.slice(Math.floor((k * sorted.length) / 5), Math.floor(((k + 1) * sorted.length) / 5));
    if (part.length === 0) continue;
    const lo = x[part[0]!]!, hi = x[part[part.length - 1]!]!;
    const fmt = (v: number): string => (Math.abs(v) >= 1000 || Number.isInteger(v) ? Math.round(v).toLocaleString() : v.toPrecision(3));
    groups.push({ label: lo === hi ? fmt(lo) : `${fmt(lo)} – ${fmt(hi)}`, n: part.length, mean: part.reduce((s, r) => s + y[r]!, 0) / part.length });
  }
  return { column: index, kind: "number", share: all.r * all.r, fresh, n: all.used.length, groups, r: all.r, slope: all.slope, intercept: all.intercept };
}

/** target: the number column; candidates: the columns to score, each read as a number or as a category. */
export function computeDrivers(
  columns: readonly ColumnData[],
  target: number,
  candidates: readonly { column: number; kind: "number" | "category" }[],
  ids: Uint32Array,
): DriversResult {
  const y = columns[target]!.numbers();
  let n = 0, sum = 0;
  for (const row of ids) { const v = y[row]!; if (Number.isFinite(v)) { n++; sum += v; } }
  const halves = hashedHalves(ids);
  const drivers: Driver[] = [];
  for (const c of candidates) {
    const column = columns[c.column];
    if (column === undefined || c.column === target) continue;
    const d = c.kind === "number" ? numberDriver(column.numbers(), c.column, y, ids, halves) : categoryDriver(column, c.column, y, ids, halves);
    if (d !== null) drivers.push(d);
  }
  // Ranked by what holds on new rows: a column that only fits the rows it was fitted on sinks.
  drivers.sort((p, q) => q.fresh - p.fresh || q.share - p.share);
  return { target, n, mean: n > 0 ? sum / n : 0, drivers };
}
