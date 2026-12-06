/**
 * Checks behind the Relationships page's correlation map.
 *
 * - Split halves: the same correlations on the even and the odd rows, so a pair can say whether it "holds" or is
 *   "shaky" (one half disagrees with the other), the page's guard against reading noise as a finding.
 * - Same number: two columns where one is always an exact straight-line function of the other (pounds and tonnes,
 *   °C and °F, a value and the same value × 100). They are one number in two units, so the map leaves one out and
 *   the page says so, rather than showing a red 1.00 that is no finding at all.
 */

import { computeCorrelation, type CorrelationResult } from "./chart-stats.js";

/** The rows at even and at odd positions of a row list. */
export function splitHalves(ids: Uint32Array): [Uint32Array, Uint32Array] {
  const even = new Uint32Array(Math.ceil(ids.length / 2)), odd = new Uint32Array(Math.floor(ids.length / 2));
  for (let i = 0; i < ids.length; i++) (i % 2 === 0 ? even : odd)[i >> 1] = ids[i]!;
  return [even, odd];
}

/**
 * Two halves by a hash of the row number, for fitting on one and checking on the other. Not alternate rows: a file
 * sorted in a repeating pattern (cities in turn) would put each group in one half only, so nothing learned on one
 * half could be checked on the other. The same row always lands in the same half.
 */
export function hashedHalves(ids: Uint32Array): [Uint32Array, Uint32Array] {
  const a: number[] = [], b: number[] = [];
  for (const row of ids) (Math.imul(row + 1, 2654435761) >>> 31 === 0 ? a : b).push(row);
  return [Uint32Array.from(a), Uint32Array.from(b)];
}

/** One column as an exact straight-line function of another: b = slope × a + intercept on every row that has both. */
export interface SameNumber {
  /** Positions in the column list: b is the one the map leaves out. */
  a: number;
  b: number;
  slope: number;
  intercept: number;
  n: number;
}

/** Below this, a pair is too short to call the same number. */
const MIN_ROWS = 10;
/**
 * How far from the line a row may sit, as a share of b's range. Rounding to the file's decimals moves a value by at
 * most half its last digit (0.1% of the range for tonnes to two decimals); two different measures correlated at
 * 0.9999 still stray about 1% of the range. So 0.2% lets rounding through and nothing more.
 */
const TOLERANCE = 2e-3;

/** The line through a and b when every row sits on it; null otherwise. */
export function sameNumber(a: Float64Array, b: Float64Array, ids: Uint32Array): { slope: number; intercept: number; n: number } | null {
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, minY = Infinity, maxY = -Infinity;
  for (let r = 0; r < ids.length; r++) {
    const x = a[ids[r]!]!, y = b[ids[r]!]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    n++; sx += x; sy += y; sxx += x * x; sxy += x * y;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (n < MIN_ROWS) return null;
  const vx = sxx - (sx * sx) / n;
  if (!(vx > 0) || !(maxY > minY)) return null;
  const slope = (sxy - (sx * sy) / n) / vx, intercept = (sy - slope * sx) / n;
  const limit = (maxY - minY) * TOLERANCE;
  for (let r = 0; r < ids.length; r++) {
    const x = a[ids[r]!]!, y = b[ids[r]!]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (Math.abs(slope * x + intercept - y) > limit) return null;
  }
  // An offset smaller than the rounding is no offset: pounds to tonnes is a plain ratio.
  return { slope, intercept: Math.abs(intercept) <= limit ? 0 : intercept, n };
}

export interface CorrelationChecks {
  /** The correlation matrix on the even rows, then on the odd rows (same layout as the full one). */
  halves: [Float64Array, Float64Array];
  /** Pairs that are one number in two units; each later column at most once, paired with the first it matches. */
  same: SameNumber[];
  /** The rank (Spearman) correlation of every pair, same layout: where it differs from the plain one, a few values decide it. */
  ranks?: Float64Array;
  /** Missing-value codes left out of the map, by column position. */
  codes?: { column: number; value: string; cells: number }[];
}

/**
 * Halves for every pair; "same number" is tested only where the full correlation is already ±0.9999, so the exact
 * row-by-row check runs on a handful of pairs at most.
 */
export function correlationChecks(columns: readonly Float64Array[], ids: Uint32Array, full: CorrelationResult): CorrelationChecks {
  const [even, odd] = splitHalves(ids);
  const halves: [Float64Array, Float64Array] = [computeCorrelation(columns, even).values, computeCorrelation(columns, odd).values];
  // Ranks only feed a caveat (plain and rank more than 0.2 apart), so an evenly spread sample is plenty: within a few
  // hundredths at 5,000 rows, and ranking every row of 100k would take the map far past its budget.
  const sample = spreadSample(ids, RANK_SAMPLE);
  const ranks = computeCorrelation(columns.map((column) => toRanks(column, sample)), sample).values;
  const k = columns.length, same: SameNumber[] = [], taken = new Set<number>();
  for (let j = 1; j < k; j++) {
    for (let i = 0; i < j; i++) {
      if (taken.has(i) || taken.has(j)) continue;
      if (!(Math.abs(full.values[i * k + j]!) >= 0.9999)) continue;
      const line = sameNumber(columns[i]!, columns[j]!, ids);
      if (line !== null) { same.push({ a: i, b: j, ...line }); taken.add(j); break; }
    }
  }
  return { halves, same, ranks };
}

const RANK_SAMPLE = 5000;

/** At most `max` of the rows, evenly spaced through them; all of them when there are fewer. */
function spreadSample(ids: Uint32Array, max: number): Uint32Array {
  if (ids.length <= max) return ids;
  const out = new Uint32Array(max);
  const step = ids.length / max;
  for (let i = 0; i < max; i++) out[i] = ids[Math.floor(i * step)]!;
  return out;
}

/**
 * Each value's rank among the column's values on these rows (ties share the average rank); other rows NaN. The
 * correlation of ranks (Spearman's) says what most rows say: a handful of extreme values cannot make or hide it.
 */
export function toRanks(column: Float64Array, ids: Uint32Array): Float64Array {
  const out = new Float64Array(column.length).fill(Number.NaN);
  // A typed numeric sort of the values, then each value's rank by two binary searches: far quicker than sorting row
  // numbers with a comparator (the map must stay inside its 100 ms budget at 100k rows).
  let count = 0;
  const sorted = new Float64Array(ids.length);
  for (const row of ids) {
    const value = column[row]!;
    if (Number.isFinite(value)) sorted[count++] = value;
  }
  const values = sorted.subarray(0, count).sort();
  const bound = (value: number, upper: boolean): number => {
    let lo = 0, hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (values[mid]! < value || (upper && values[mid] === value)) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  for (const row of ids) {
    const value = column[row]!;
    if (Number.isFinite(value)) out[row] = (bound(value, false) + bound(value, true) - 1) / 2 + 1;
  }
  return out;
}

/**
 * A column with the values the page already calls missing-value codes (-999, 9999) left out, as NaN: a code is not a
 * measurement, and a few hundred -999s beside quantities of 1 to 20 decide a straight-line correlation by themselves.
 */
export function withoutCodes(column: Float64Array, codes: readonly number[]): { values: Float64Array; cells: number } {
  if (codes.length === 0) return { values: column, cells: 0 };
  const values = new Float64Array(column);
  let cells = 0;
  for (let row = 0; row < values.length; row++) {
    if (codes.includes(values[row]!)) {
      values[row] = Number.NaN;
      cells++;
    }
  }
  return { values, cells };
}
