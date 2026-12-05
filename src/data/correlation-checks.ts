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
}

/**
 * Halves for every pair; "same number" is tested only where the full correlation is already ±0.9999, so the exact
 * row-by-row check runs on a handful of pairs at most.
 */
export function correlationChecks(columns: readonly Float64Array[], ids: Uint32Array, full: CorrelationResult): CorrelationChecks {
  const [even, odd] = splitHalves(ids);
  const halves: [Float64Array, Float64Array] = [computeCorrelation(columns, even).values, computeCorrelation(columns, odd).values];
  const k = columns.length, same: SameNumber[] = [], taken = new Set<number>();
  for (let j = 1; j < k; j++) {
    for (let i = 0; i < j; i++) {
      if (taken.has(i) || taken.has(j)) continue;
      if (!(Math.abs(full.values[i * k + j]!) >= 0.9999)) continue;
      const line = sameNumber(columns[i]!, columns[j]!, ids);
      if (line !== null) { same.push({ a: i, b: j, ...line }); taken.add(j); break; }
    }
  }
  return { halves, same };
}
