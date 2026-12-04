/**
 * Time Series page, layer 3: forecasts. Eight models, every one backtested from earlier
 * dates against "repeat the last cycle"; bands come from those backtest errors, not
 * from a formula. No dependencies: a few hundred lines of typed arrays.
 */

import { eventWindowLen, type Grain, type TsTable } from "./base.js";
import { HOLIDAY_COL, WORKDAY_COL, holidayShare, monthPeriodStart, workingDays, regular, type Aggregated, type TsConfig, type TsDriver } from "./aggregate.js";
import { cap, nounFor } from "./format.js";
import { chiSquareSf, tTwoSided } from "./stats.js";
import { seasonalityTest, type SeasonalityTest } from "./seasonality.js";
import { classicalFigure, etsFitted, etsForecast, etsFrom, etsRun, etsSelect, etsSpec, fitSes, type EtsFit, type EtsState } from "./ets.js";
export { etsSpec } from "./ets.js";
import { mstl } from "./stl.js";
import { allPositive, boxCox, guerrero, invBoxCox } from "./boxcox.js";
import { crostonRate, demandProfile, driftSlope, fitIntermittent, imapaRate, isIntermittent, meanLevel, naiveLevel, sbaRate, tsbRate } from "./benchmarks.js";

export type ModelKey = "sn" | "hw" | "ets" | "reg" | "theta" | "clim" | "ens" | "comb" | "naive" | "drift" | "mean" | "ses" | "croston" | "sba" | "tsb" | "imapa";
export const MODEL_KEYS: readonly ModelKey[] = ["sn", "hw", "ets", "reg", "theta", "clim", "ens", "comb", "naive", "drift", "mean", "ses", "croston", "sba", "tsb", "imapa"];
/** The intermittent-demand methods: computed and shown only for a series that is mostly zeros. */
export const INTERMITTENT_KEYS: readonly ModelKey[] = ["croston", "sba", "tsb", "imapa"];
/** Yardsticks: shown and ranked, but never picked by Auto and never part of the Combination. */
/** Auto's choice for intermittent demand: TSB (see its model card for the evidence). */
export const INTERMITTENT_PICK: ModelKey = "tsb";
export const BENCHMARK_KEYS: readonly ModelKey[] = ["sn", "clim", "naive", "drift", "mean", "ses"];
/** The models Auto chooses among and ranks itself against; the other benchmarks are only yardsticks beside them. */
export const CORE_KEYS: readonly ModelKey[] = ["sn", "hw", "ets", "reg", "theta", "clim", "ens", "comb"];
export const MODEL_INFO: Readonly<Record<ModelKey, { name: string; meth: string }>> = {
  sn: { name: "Repeat last cycle", meth: "Seasonal naive" },
  hw: { name: "Smooth and damp", meth: "Holt-Winters, damped trend" },
  reg: { name: "Trend, seasons and drivers", meth: "Prophet-style regression" },
  theta: { name: "Steady trend", meth: "Theta method" },
  clim: { name: "Seasonal average", meth: "Mean of the same point in earlier cycles" },
  ets: { name: "Best smoothing", meth: "ETS, picked by AICc (error additive or multiplicative; trend none, additive or damped; season none, additive or multiplicative)" },
  ens: { name: "Blend with regression", meth: "Average of best smoothing, steady trend and the trend, seasons and drivers model" },
  comb: { name: "Combination", meth: "Average of best smoothing, steady trend and smooth and damp (forecast combination, fpp3 13.4); with no season, best smoothing and smooth and damp" },
  naive: { name: "Repeat last value", meth: "Naive" },
  drift: { name: "Drift", meth: "Drift: the line through the first and last points, extended" },
  mean: { name: "Overall average", meth: "Mean of the whole history" },
  ses: { name: "Simple smoothing", meth: "Simple exponential smoothing" },
  croston: { name: "Croston", meth: "Croston's method for intermittent demand" },
  sba: { name: "Croston, corrected", meth: "Croston with the Syntetos-Boylan bias correction (SBA)" },
  tsb: { name: "Fading demand", meth: "Teunter-Syntetos-Babai (TSB) method for intermittent demand" },
  imapa: { name: "Several time scales", meth: "IMAPA for intermittent demand: the average of smoothed forecasts of the history added up in buckets of 1, 2, 3 ... periods" },
};

interface BandQ { q10: number; q90: number; q025: number; q975: number }
type HwParams = [number, number, number, number];
interface HwState { l: number; b: number; s: Float64Array }
interface RegFit {
  beta: Float64Array; p: number; fill: (i: number, x: Float64Array) => void; x: Float64Array; smear: number;
  K: number; Ky: number; Kw: number; Kd: number; T: number; drv: { d: TsDriver; log: boolean; mean: number }[]; iDrv: number; logY: boolean; maxLog: number;
}
/** prof: the season added back; scale: the season as factors (one that grows with the level). */
interface ThetaFit { prof: Float64Array | null; scale: Float64Array | null; b0: number; alpha: number; level: number; o: number; m: number }

/** Accuracy measures, all from the same backtest errors (see METRIC_INFO). */
export type MetricKey = "mase" | "mae" | "rmse" | "wape" | "smape" | "mape" | "bias";
export const METRIC_KEYS: readonly MetricKey[] = ["mase", "mae", "rmse", "wape", "smape", "mape", "bias"];
export type Metrics = Record<MetricKey, number>;
const METRIC_INFO_LABEL: Record<MetricKey, string> = { mase: "MASE", mae: "MAE", rmse: "RMSE", wape: "WAPE", smape: "sMAPE", mape: "MAPE", bias: "bias" };

/** What the page shows about one model (no closures, so it can leave the worker). */
export interface ModelSummary {
  key: ModelKey;
  mase: number;
  /** Backtest error relative to repeating the last cycle. */
  ratio: number;
  /** On the latest backtest: how many periods fell inside the 80% band built from the others. */
  check: { hit: number; tot: number } | null;
  /** On the selection folds (all but the last when there are 4 or more). */
  metrics: Metrics;
  /** On the lockbox: the last fold, never used to rank or pick; null with under 4 folds. */
  lock: Metrics | null;
  /** Selection folds where this model's error was below repeating the last cycle. */
  folds: { won: number; of: number };
  hw?: { params: HwParams };
  /** ETS components, e.g. "A,Ad,M" (error, trend, season), and its smoothing parameters. */
  ets?: { spec: string; alpha: number; beta: number; gamma: number; phi: number; aicc: number; tried: number; adjusted: boolean };
  reg?: { K: number; Ky: number; Kw: number; Kd: number; logY: boolean; drivers: { col: string; log: boolean; beta: number; flag: boolean }[] };
  theta?: { alpha: number; b0: number; seasonal: boolean };
  clim?: { m: number };
  /** The simple benchmarks' fitted values at the end of the history: last value, average change, mean, smoothed level. */
  bench?: { level: number; slope?: number; alpha?: number };
}
/** How the smoothing models treated the season (see runModels). */
export interface SeasonInfo {
  /**
   * none: no season, so ETS, Holt-Winters and Theta run without one; native: seasonal
   * ETS and Holt-Winters states (seasons up to 24 periods); mstl: the season is removed
   * first with MSTL and the adjusted series is smoothed (forecast::stlf).
   */
  mode: "none" | "native" | "mstl";
  /** Periods removed by MSTL, shortest first (empty unless mode is mstl). */
  periods: number[];
  /** The test on the history before the first backtest fold, at the main period. */
  test: SeasonalityTest | null;
  why: string;
}

export interface ModelRun {
  T: number;
  H: number;
  m: number;
  origins: number[];
  step: number;
  models: Record<ModelKey, ModelSummary>;
  best: ModelKey;
  /** The best model by each measure (bias by its size), on the selection folds only. */
  bestBy: Record<MetricKey, ModelKey>;
  /** The last fold is held back from selection and only scored (a lockbox). */
  lockbox: boolean;
  /**
   * What Auto picks for each measure, and why. With a season of 24 periods or less the
   * Combination is the default and a rival replaces it only by winning the selection
   * folds, then the lockbox fold, then a Diebold-Mariano test; with longer seasons Auto
   * picks the backtest winner.
   */
  /**
   * Auto's pick per measure. Under the combination policy, rival is the best other model on the selection folds and
   * stop says which test settled it: none (no rival led), short (no backtest), nolock (no unseen fold to confirm),
   * lock (lost on the unseen fold), dm (won, but not significantly), won (it replaced the Combination).
   */
  auto: Record<MetricKey, { pick: ModelKey; why: string; rival?: ModelKey; stop?: "none" | "short" | "nolock" | "lock" | "dm" | "won" }>;
  autoPolicy: "combination" | "backtest" | "intermittent";
  /** The power transformation the smoothing and regression models were fitted on, or null for none. */
  transform: { lambda: number; method: "guerrero" | "log" } | null;
  /** The history is mostly zeros with now and then a sale (average demand interval above 1.32). */
  intermittent: boolean;
  /** The models the page lists: the intermittent-demand methods only appear for an intermittent series. */
  shown: ModelKey[];
  season: SeasonInfo;
  cv: "expanding" | "rolling";
  /** Periods each rolling fold trains on; null when expanding. */
  trainLen: number | null;
  rough: boolean;
  profile: string;
}
export interface ModelError { error: string }
export interface Future {
  F: Float64Array; lo80: Float64Array; hi80: Float64Array; lo95: Float64Array; hi95: Float64Array;
  /** Against actuals after a backtest split. */
  held: { hit: number; tot: number; mae: number; ratio?: number } | null;
}
export type Futures = Record<ModelKey, Future>;

/** Inside the worker only: the run plus what the futures need (fits with closures). */
/** The final seasonally adjusted fit when the season is removed with MSTL. */
interface LongFinal { s: number; adj: Float64Array; adjM: Float64Array; etsFc: Float64Array; hwFc: Float64Array; thetaFc: Float64Array }
interface RunInternal extends ModelRun { mS: number; long: LongFinal | null; oc: Record<ModelKey, Float64Array>; etsFinal: EtsState; etsFit: EtsFit; hwFinal: HwState; hwParams: HwParams; regFit: RegFit; thetaFit: ThetaFit; climM: number; climMeans: Float64Array; q: Record<ModelKey, BandQ[]>; yFit: Float64Array; bench: { naive: number; slope: number; mean: number; ses: number; croston: number; sba: number; tsb: number; imapa: number } }

function hwInit(y: Float64Array, m: number, limit: number): HwState {
  let l = 0;
  for (let i = 0; i < m; i++) l += y[i];
  l /= m;
  let b = 0;
  if (limit >= 2 * m) { let l2 = 0; for (let i = m; i < 2 * m; i++) l2 += y[i]; b = (l2 / m - l) / m; }
  const s = new Float64Array(m);
  for (let i = 0; i < m; i++) s[i] = y[i] - l;
  return { l, b, s };
}
// Filled periods arrive as NaN in y (yi is the filled series, used only for the starting
// state): the state carries through them like a forecast and learns nothing from them.
function hwSSE(y: Float64Array, T: number, m: number, a: number, be: number, ga: number, ph: number, yi: Float64Array = y): number {
  const st = hwInit(yi, m, T);
  let l = st.l, b = st.b, sse = 0;
  const s = st.s;
  for (let t = m; t < T; t++) {
    const k = t % m, yt = y[t];
    if (!(yt === yt)) { l += ph * b; b *= ph; continue; }
    const e = yt - (l + ph * b + s[k]);
    sse += e * e;
    const ln = a * (yt - s[k]) + (1 - a) * (l + ph * b);
    b = be * (ln - l) + (1 - be) * ph * b;
    s[k] = ga * (yt - ln) + (1 - ga) * s[k];
    l = ln;
  }
  return sse;
}
function hwFit(y: Float64Array, T: number, m: number, warm: HwParams | undefined, yi: Float64Array = y): HwParams {
  const lo = [0.01, 0.001, 0.001, 0.8], hi = [0.99, 0.5, 0.7, 0.98];
  let p: HwParams = warm ? [...warm] : [0.3, 0.05, 0.15, 0.95];
  if (m === 1) p[2] = 0; // no season: plain damped trend
  let best = hwSSE(y, T, m, p[0], p[1], p[2], p[3], yi);
  const step = warm ? [0.04, 0.015, 0.04, 0.015] : [0.12, 0.04, 0.1, 0.04];
  for (let round = 0; round < 7; round++) {
    for (let j = 0; j < 4; j++) {
      if (m === 1 && j === 2) continue;
      for (const dir of [1, -1]) {
        const q: HwParams = [...p];
        q[j] = Math.min(hi[j], Math.max(lo[j], q[j] + dir * step[j]));
        const e = hwSSE(y, T, m, q[0], q[1], q[2], q[3], yi);
        if (e < best) { best = e; p = q; }
      }
    }
    for (let j = 0; j < 4; j++) step[j] *= 0.5;
  }
  return p;
}
function hwRun(y: Float64Array, T: number, m: number, p: HwParams, origins: number[], yi: Float64Array = y): { snaps: Map<number, HwState>; final: HwState } {
  const [a, be, ga, ph] = p;
  const st = hwInit(yi, m, origins.length ? origins[0] : T);
  let l = st.l, b = st.b;
  const s = st.s;
  const snaps = new Map<number, HwState>();
  let oi = 0;
  for (let t = m; t < T; t++) {
    while (oi < origins.length && origins[oi] === t) { snaps.set(t, { l, b, s: s.slice() }); oi++; }
    const k = t % m, yt = y[t];
    if (!(yt === yt)) { l += ph * b; b *= ph; continue; }
    const ln = a * (yt - s[k]) + (1 - a) * (l + ph * b);
    b = be * (ln - l) + (1 - be) * ph * b;
    s[k] = ga * (yt - ln) + (1 - ga) * s[k];
    l = ln;
  }
  return { snaps, final: { l, b, s } };
}
function hwForecast(st: HwState, m: number, ph: number, t0: number, H: number, out: Float64Array, off: number): void {
  let damp = 0, pw = 1;
  for (let h = 0; h < H; h++) { pw *= ph; damp += pw; out[off + h] = st.l + damp * st.b + st.s[(t0 + h) % m]; }
}
function cholSolve(Am: Float64Array, bv: Float64Array, p: number): Float64Array {
  const L = new Float64Array(p * p);
  for (let i = 0; i < p; i++) {
    for (let j = 0; j <= i; j++) {
      let s = Am[i * p + j];
      for (let k = 0; k < j; k++) s -= L[i * p + k] * L[j * p + k];
      if (i === j) L[i * p + i] = Math.sqrt(Math.max(s, 1e-12));
      else L[i * p + j] = s / L[j * p + j];
    }
  }
  const z = new Float64Array(p), x = new Float64Array(p);
  for (let i = 0; i < p; i++) { let s = bv[i]; for (let k = 0; k < i; k++) s -= L[i * p + k] * z[k]; z[i] = s / L[i * p + i]; }
  for (let i = p - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < p; k++) s -= L[k * p + i] * x[k]; x[i] = s / L[i * p + i]; }
  return x;
}

/** Recent typical value of a driver: the median of its last couple of months. */
export function driverRecent(A: Aggregated, col: string): number {
  return regular(A.colMean[col], A.n - eventWindowLen(A.g), A.n);
}
/** A driver's value at period i: actual where the table has it; after the data ends, the driver's rule. */
function driverAt(A: Aggregated, d: TsDriver, i: number): number {
  const s = A.colMean[d.col];
  if (i < A.n) return s[i];
  // The calendar knows its future: a holiday coming is not a guess.
  if (d.col === HOLIDAY_COL) { const t0 = A.t[A.n - 1]! + (i - (A.n - 1)) * A.g.days * 86_400_000; return holidayShare(A.holidays, t0, t0 + A.g.days * 86_400_000); }
  if (d.col === WORKDAY_COL) { const t0 = monthPeriodStart(A.t[A.n - 1]!, A.g.n, i - (A.n - 1)); return workingDays(A.holidays, t0, monthPeriodStart(t0, A.g.n, 1)); }
  if (d.rule === "lastyear") { let j = i - A.g.ly; while (j >= A.n) j -= A.g.ly; return j >= 0 ? s[j] : s[A.n - 1]; }
  const base = driverRecent(A, d.col);
  return d.rule === "pct" ? base * (1 + d.pct / 100) : base;
}

// Fits learn from the latest periods only: older ones barely move a forecast but cost
// as much to fit (a year of hours is 8,766 rows per refit). Daily data up to about ten
// years is never cut.
const REG_WIN = 4000;
/** Start of a fitting window ending at o: whole cycles of m, so every phase keeps its place. */
function fitFrom(o: number, m: number): number {
  const w = Math.max(REG_WIN, 3 * m);
  return o > w ? Math.floor((o - w) / m) * m : 0;
}
/** sin(ja), cos(ja) for j = 1..K into x from k, by rotation: two trig calls, not 2K. */
function harmonics(x: Float64Array, k: number, a: number, K: number): number {
  if (!K) return k;
  const s1 = Math.sin(a), c1 = Math.cos(a);
  let sj = s1, cj = c1;
  for (let j = 1; j <= K; j++) {
    x[k++] = sj; x[k++] = cj;
    const t = sj * c1 + cj * s1;
    cj = cj * c1 - sj * s1; sj = t;
  }
  return k;
}

/**
 * Regression in the design of Prophet (Taylor and Letham 2018) on log values: a piecewise
 * linear trend with shrunk bends, Fourier seasons (fpp3 7.4), any driver columns, fitted in
 * closed form by ridge regression (Hoerl and Kennard 1970).
 */
function regFit(A: Aggregated, table: TsTable, drivers: TsDriver[], y: Float64Array, T: number, flex: number, win = Infinity): RegFit {
  const g: Grain = A.g, from = Math.max(0, T - Math.min(REG_WIN, win)), W = T - from;
  // A season needs data to learn it from: yearly terms only with a full year, weekly and daily with three cycles.
  const Ky = W >= g.perYear ? Math.max(0, Math.min(4, Math.floor((g.perYear - 1) / 2))) : 0;
  const wk = g.unit === "day" && g.n === 1 ? 7 : g.perDay ? 7 * g.perDay : 0;
  const Kw = wk && W >= 3 * wk ? 3 : 0;
  const pd = g.perDay ?? 0;
  const Kd = pd && W >= 3 * pd ? Math.min(6, pd >> 1) : 0;
  const K = Math.max(1, Math.min(10, Math.floor(T / 10)));
  const hinges = Array.from({ length: K }, (_, k) => (0.85 * (k + 1)) / (K + 1));
  // A positive series is fitted on logs (effects read as percentages); anything with
  // zeros or negatives is fitted as it is (effects read in its own units).
  let logY = true;
  for (let i = 0; i < T; i++) if (!A.made[i] && !(y[i] > 0)) { logY = false; break; }
  const drv = drivers.filter((d) => A.colMean[d.col]).map((d) => {
    const s = A.colMean[d.col];
    let pos = true;
    for (let i = 0; i < T; i++) if (!(s[i] > 0)) { pos = false; break; }
    const log = logY && !table.flags[d.col] && pos;
    let mean = 0;
    for (let i = 0; i < T; i++) mean += log ? Math.log(s[i]) : s[i];
    return { d, log, mean: mean / T };
  });
  const iDrv = 2 + K + 2 * Ky + 2 * Kw + 2 * Kd;
  const p = iDrv + drv.length;
  const fill = (i: number, x: Float64Array): void => {
    let k = 0;
    const t = i / T;
    x[k++] = 1; x[k++] = t;
    for (const c of hinges) x[k++] = t > c ? t - c : 0;
    k = harmonics(x, k, (2 * Math.PI * i) / g.perYear, Ky);
    k = harmonics(x, k, (2 * Math.PI * i) / (wk || 1), Kw);
    k = harmonics(x, k, (2 * Math.PI * i) / (pd || 1), Kd);
    for (const v of drv) { const raw = driverAt(A, v.d, i); x[k++] = (v.log ? Math.log(raw) : raw) - v.mean; }
  };
  const M = new Float64Array(p * p), bv = new Float64Array(p), x = new Float64Array(p);
  let cnt = 0;
  for (let i = from; i < T; i++) {
    if (A.made[i] || !(y[i] === y[i]) || (logY && !(y[i] > 0))) continue;
    fill(i, x);
    const zt = logY ? Math.log(y[i]) : y[i];
    for (let a = 0; a < p; a++) {
      const xa = x[a];
      bv[a] += xa * zt;
      for (let c = 0; c <= a; c++) M[a * p + c] += xa * x[c];
    }
    cnt++;
  }
  for (let a = 0; a < p; a++) for (let c = 0; c < a; c++) M[c * p + a] = M[a * p + c];
  // Each bend is shrunk relative to its own scale, so late bends are as free as early ones.
  const rel = flexDetail(T, flex).lambda;
  M[1 * p + 1] += 1e-6 * cnt;
  for (let k = 0; k < K; k++) { const j = (2 + k) * p + (2 + k); M[j] += Math.max(M[j] * rel, 1e-6 * cnt); }
  for (let k = 2 + K; k < p; k++) M[k * p + k] += 1e-4 * cnt;
  M[0] += 1e-9;
  const beta = cholSolve(M, bv, p);
  let smear = 0, sc = 0;
  for (let i = from; i < T && logY; i++) {
    if (!(y[i] > 0) || A.made[i]) continue;
    fill(i, x);
    let s = 0;
    for (let a = 0; a < p; a++) s += x[a] * beta[a];
    smear += Math.exp(Math.log(y[i]) - s); sc++;
  }
  let maxLog = -Infinity;
  for (let i = 0; i < T && logY; i++) if (y[i] > 0) maxLog = Math.max(maxLog, Math.log(y[i]));
  return { beta, p, fill, x: new Float64Array(p), smear: sc ? smear / sc : 1, K, Ky, Kw, Kd, T, drv, iDrv, logY, maxLog };
}
function regAt(fit: RegFit, i: number): number {
  fit.fill(i, fit.x);
  let s = 0;
  for (let a = 0; a < fit.p; a++) s += fit.x[a] * fit.beta[a];
  // On logs a steep end slope compounds without limit; no forecast goes past 20x the largest value seen.
  return fit.logY ? Math.exp(Math.min(s, fit.maxLog + 3)) * fit.smear : s;
}
/** Theta method: simple smoothing plus half the long-run slope, on the deseasonalised series. */
function thetaFit(y: Float64Array, o: number, m: number, start = 0, skip?: Uint8Array, testM = m): ThetaFit {
  const s = Math.max(fitFrom(o, m), start);
  if (s) return thetaFit(y.subarray(s, o), o - s, m, 0, skip?.subarray(s, o), testM);
  // As forecast::thetaf: deseasonalise only when the seasonality test says there is a season
  // (with under three cycles it cannot be tested, and the season is kept).
  const seasonal = m > 1 && o >= 2 * m + 2 && (o < 3 * testM || seasonalityTest(y, o, testM).seasonal);
  // The classical decomposition thetaf uses: multiplicative for a positive series, else additive.
  let positive = true;
  for (let i = 0; i < o; i++) if (!(y[i]! > 0)) { positive = false; break; }
  const fig = seasonal ? classicalFigure(y, 0, o, m, positive) : null;
  const scale = fig && positive ? fig : null;
  const prof = fig && !positive ? fig : null;
  const z = new Float64Array(o);
  for (let i = 0; i < o; i++) z[i] = scale ? y[i]! / scale[i % m]! : y[i]! - (prof ? prof[i % m]! : 0);
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < o; i++) { sx += i; sy += z[i]!; sxx += i * i; sxy += i * z[i]!; }
  const b0 = (o * sxy - sx * sy) / (o * sxx - sx * sx || 1);
  // Simple exponential smoothing by maximum likelihood (alpha and the starting level), leaving
  // filled periods out of the likelihood.
  const zm = skip ? z.map((v, i) => (skip[i] ? NaN : v)) : z;
  const { alpha, level } = fitSes(zm, o);
  return { prof, scale, b0, alpha, level, o, m };
}
function thetaAt(f: ThetaFit, h: number): number {
  const a = f.alpha;
  const flat = f.level + (f.b0 / 2) * ((1 - Math.pow(1 - a, f.o)) / a + h);
  return f.scale ? flat * f.scale[(f.o + h) % f.m] : flat + (f.prof ? f.prof[(f.o + h) % f.m] : 0);
}
/** Climatology: the average of the same point in every earlier cycle. */
function phaseMeans(y: Float64Array, o: number, m: number, start = 0): Float64Array {
  const sum = new Float64Array(m), cnt = new Float64Array(m);
  let all = 0;
  for (let i = start; i < o; i++) { sum[i % m] += y[i]; cnt[i % m]++; all += y[i]; }
  const out = new Float64Array(m);
  for (let k = 0; k < m; k++) out[k] = cnt[k] ? sum[k] / cnt[k] : all / (o - start || 1);
  return out;
}
/** What the series looks like decides which model families apply (the model router). */
function seriesProfile(A: Aggregated, T: number): string {
  let zeros = 0, neg = 0, ints = 0, filled = 0, tot = 0, sum = 0;
  for (let i = 0; i < T; i++) {
    const v = A.y[i];
    if (!(v === v)) continue;
    tot++; sum += v;
    if (v === 0) zeros++;
    if (v < 0) neg++;
    if (Math.abs(v - Math.round(v)) < 1e-9) ints++;
    if (A.made[i]) filled++;
  }
  const bits: string[] = [];
  bits.push(zeros - filled > 0.3 * tot ? "mostly zero periods: models for sparse series would suit it better" : "few zero periods");
  bits.push(A.allPositive ? "all values above zero, so changes read as percentages" : neg ? "values below zero, so changes read in the series' own units and forecasts may go below zero" : "zero values present, so changes read in the series' own units");
  if (ints === tot && sum / tot < 30) bits.push("small whole numbers: a count model would suit it better");
  if (filled) bits.push(`${filled} filled ${nounFor(A.g, filled)} left out of fitting`);
  return cap(bits.join("; ")) + ".";
}
export function quantile(sorted: ArrayLike<number>, q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
/** Normal-error bands that widen like a random walk (sigma times the square root of the steps ahead): used only with no backtest to read them from. */
function normalBands(sigma: number, H: number): BandQ[] {
  const out: BandQ[] = [];
  for (let h = 0; h < H; h++) { const w = sigma * Math.sqrt(h + 1); out.push({ q10: -Z80 * w, q90: Z80 * w, q025: -Z95 * w, q975: Z95 * w }); }
  return out;
}

/**
 * The band at each step ahead: a normal band from the spread of this model's own backtest errors at that step, pooled
 * over the folds and the neighbouring steps (fpp3 5.5: forecast +/- z x sigma, with sigma estimated from the errors).
 * Sigma is the root mean square, so a miss counts at its full size. The first version took the 10% and 90% quantiles
 * of those errors instead; with a handful of folds they sat well inside the real spread, and the 80% band held the real
 * value 68% of the time against 83% for this one (141 Monash series, and the same on series held out of that choice).
 * The 95% band is 1.53 times as wide as the 80% one, the ratio of the normal quantiles.
 */
function bandQuantiles(errs: Float64Array, ks: number[], H: number): BandQ[] {
  const w = Math.max(1, Math.round(H / 8));
  const out: BandQ[] = [];
  for (let h = 0; h < H; h++) {
    let s2 = 0, c = 0;
    for (const k of ks) for (let j = Math.max(0, h - w); j <= Math.min(H - 1, h + w); j++) { const e = errs[k * H + j]!; if (e === e) { s2 += e * e; c++; } }
    const sd = c > 1 ? Math.sqrt(s2 / c) : NaN;
    out.push({ q10: -Z80 * sd, q90: Z80 * sd, q025: -Z95 * sd, q975: Z95 * sd });
  }
  return out;
}
const Z80 = 1.2816, Z95 = 1.96;

/**
 * The longest forecast this history can check: every forecast is backtested from earlier
 * dates, which needs a training stretch plus the horizon plus room for several origins
 * (see runModels). Past that there is nothing to measure the forecast or its band
 * against, so the page does not offer it. A hard ceiling keeps very fine series quick.
 */
export function maxHorizon(A: Aggregated): number {
  const m = A.modelM || 1, minTrain = Math.max(m + Math.max(4, Math.ceil(m / 4)), 8);
  let H = Math.max(1, Math.floor((3 * (A.modelN - minTrain)) / 5));
  while (H > 1 && minTrain + H + 2 * Math.max(1, Math.round(H / 3)) > A.modelN) H--;
  // A short series can still be forecast without a full backtest: up to half its length, leaving the minimum to train on.
  const short = Math.min(Math.floor(A.modelN / 2), A.modelN - minTrain);
  return Math.min(Math.max(H, short), 20_000);
}
export function horizonOf(A: Aggregated, cfg: TsConfig): number { return Math.max(1, Math.min(maxHorizon(A), cfg.horizon ?? A.g.horizon)); }

/** Holt-Winters starting points carried between runs of the same series. */
export type HwWarm = Map<string, HwParams>;

interface BacktestPlan { T: number; origins: number[]; step: number; rolling: boolean; trainLen: number | null; startOf: (o: number) => number; scale: number }

/**
 * Where the backtest folds start and what each trains on. Up to 10 origins, H/3 apart,
 * ending H before the split. MASE's scale is the in-sample error of repeating the last
 * cycle on the training data before the first origin only (fpp3 5.8), so no test
 * period leaks into it.
 */
function backtestPlan(A: Aggregated, cfg: TsConfig, splitReq: number | null, H: number): BacktestPlan | ModelError {
  const g = A.g, N = A.modelN, m = A.modelM;
  const minTrain = Math.max(m + Math.max(4, Math.ceil(m / 4)), 8);
  const step = Math.max(1, Math.round(H / 3));
  const minSplit = minTrain + H + 2 * step;
  // Too little history for several folds is not a reason to refuse: forecast from the whole history with few
  // folds (or none) and say so. Only a series that cannot even hold the training stretch plus the horizon fails.
  if (N < minTrain + H) return { error: `A ${H}-${g.noun} forecast needs at least ${minTrain + H} ${g.nouns} of history; this series has ${N}. Forecast less far ahead or pick a finer grain.` };
  // A requested split is honoured down to the shortest training stretch: earlier than the fold room it leaves few folds (or none).
  const T = splitReq == null ? N : Math.max(minTrain, Math.min(N, splitReq));
  const y = A.yModel;
  const origins: number[] = [];
  for (let k = 0; k < 10; k++) { const o = T - H - k * step; if (o < minTrain) break; origins.push(o); }
  origins.reverse();
  const R = origins.length;
  // Rolling: every fold trains on the same length as the first (whole cycles, so phases keep their place).
  const rolling = cfg.cv === "rolling" && R > 1;
  const trainLen = rolling ? origins[0]! : null;
  const startOf = (o: number): number => (rolling ? Math.max(0, Math.floor((o - trainLen!) / Math.max(1, m)) * Math.max(1, m)) : 0);
  const scaleEnd = R ? origins[0]! : T;
  let scale = 0, sc = 0;
  for (let t = m; t < scaleEnd; t++) { const d = Math.abs(y[t] - y[t - m]); if (d === d) { scale += d; sc++; } }
  scale = scale / (sc || 1) || 1;
  return { T, origins, step, rolling, trainLen, startOf, scale };
}

/**
 * A validation curve for Trend flexibility: the backtest MASE of the trend, seasons and
 * drivers model at every setting from 1 to 10, on the same folds as the board. A curve
 * that keeps falling as the trend gets bendier is real structure; one that turns back
 * up is the model starting to fit noise.
 */
export function flexCurve(A: Aggregated, table: TsTable, cfg: TsConfig, H: number): { flex: number; mase: number }[] {
  const plan = backtestPlan(A, cfg, cfg.split, H);
  if ("error" in plan) return [];
  const y = A.yModel, out: { flex: number; mase: number }[] = [];
  // The regression learns on the transformed scale when the board's does; its error is scored on the original one.
  const bc = pickTransform(y, cfg, A.modelM || 1, plan.origins, plan.T);
  const yFit = bc ? boxCox(y, bc.lambda) : y;
  const back = (w: number): number => (bc ? invBoxCox(w, bc.lambda) : w);
  for (let flex = 1; flex <= 10; flex++) {
    let ae = 0, ac = 0;
    for (const o of plan.origins) {
      const f = regFit(A, table, cfg.drivers, yFit, o, flex, plan.rolling ? o - plan.startOf(o) : Infinity);
      for (let h = 0; h < H; h++) { if (A.made[o + h]) continue; const e = Math.abs(y[o + h] - back(regAt(f, o + h))); if (e === e) { ae += e; ac++; } }
    }
    out.push({ flex, mase: ae / (ac || 1) / plan.scale });
  }
  return out;
}

/** The trend's hinge count and ridge penalty at a flexibility, as the page explains them. */
export function flexDetail(T: number, flex: number): { hinges: number; lambda: number } {
  return { hinges: Math.max(1, Math.min(10, Math.floor(T / 10))), lambda: 0.3 * Math.pow(10, (5 - flex) / 2.5) };
}

/** The power transformation asked for, or null when none is wanted or the series cannot take one (see runModels). */
function pickTransform(yO: Float64Array, cfg: TsConfig, m: number, origins: number[], T: number): ModelRun["transform"] {
  if (cfg.transform === "none" || !allPositive(yO, 0, T)) return null;
  if (cfg.transform === "log") return { lambda: 0, method: "log" };
  const basis = origins.length && origins[0]! >= 3 * Math.max(m, 2) ? origins[0]! : T;
  const lam = guerrero(yO, 0, basis, m);
  return lam === null ? null : { lambda: lam, method: "guerrero" };
}

/** Fits every model on [0, T) and backtests it from earlier origins. */
export function runModels(A: Aggregated, table: TsTable, cfg: TsConfig, splitReq: number | null, H: number, warm: HwWarm): (ModelRun & { internal: RunInternal }) | ModelError {
  const g = A.g, m = A.modelM;
  const plan = backtestPlan(A, cfg, splitReq, H);
  if ("error" in plan) return plan;
  const { T, origins, step, rolling, trainLen, startOf, scale } = plan;
  // yO is the series as it is scored; y is what the smoothing and regression models learn from: the same unless a
  // power transformation applies (the benchmarks, the seasonal naive and the seasonal average stay on the original scale).
  const yO = A.yModel;
  // The power is decided on the history before the first fold (all of it when there is no fold), once, so every fold
  // and the forecast use the same transformation; only a series above zero everywhere can be transformed.
  const bc = pickTransform(yO, cfg, m, origins, T);
  const y = bc ? boxCox(yO, bc.lambda) : yO;
  const inv = (w: number): number => (bc ? invBoxCox(w, bc.lambda) : w);
  // The smoothing models see filled periods as missing: they bridge them but never learn from them.
  const yM = y.slice();
  for (let t = 0; t < yM.length; t++) if (A.made[t]) yM[t] = NaN;
  const yMo = yO.slice();
  for (let t = 0; t < yMo.length; t++) if (A.made[t]) yMo[t] = NaN;
  const R = origins.length;
  const oc = Object.fromEntries(MODEL_KEYS.map((k) => [k, new Float64Array(R * H)])) as Record<ModelKey, Float64Array>;

  origins.forEach((o, k) => { for (let h = 0; h < H; h++) oc.sn[k * H + h] = yO[o - m + (h % m)]; });
  // The other benchmarks (fpp3 5.2), on each fold's training stretch; filled periods count as missing.
  const sesAt = (o: number, from: number): number => { const seg = yMo.subarray(from, o); return seg.length >= 2 ? fitSes(seg, seg.length).level : naiveLevel(seg, seg.length); };
  origins.forEach((o, k) => {
    const from = startOf(o), seg = yMo.subarray(from, o), last = naiveLevel(seg, seg.length), slope = driftSlope(seg, seg.length), mu = meanLevel(seg, seg.length);
    const level = sesAt(o, Math.max(from, etsFrom(o, m)));
    for (let h = 0; h < H; h++) {
      oc.naive[k * H + h] = last; oc.drift[k * H + h] = last + slope * (h + 1); oc.mean[k * H + h] = mu; oc.ses[k * H + h] = level;
    }
  });
  // Intermittent demand is decided once, on all the history the forecast is fitted on (up to the split), so the
  // same methods are used in every fold; the kind of series is not something the held-out values can change.
  const intermittent = isIntermittent(yMo, T);
  const rates = (seg: Float64Array): [number, number, number, number] => {
    const f = fitIntermittent(seg, seg.length);
    return f ? [crostonRate(f), sbaRate(f), tsbRate(f), imapaRate(seg, seg.length)] : [0, 0, 0, 0];
  };
  origins.forEach((o, k) => {
    const [cr, sb, ts, im] = intermittent ? rates(yMo.subarray(startOf(o), o)) : [NaN, NaN, NaN, NaN];
    for (let h = 0; h < H; h++) { oc.croston[k * H + h] = cr; oc.sba[k * H + h] = sb; oc.tsb[k * H + h] = ts; oc.imapa[k * H + h] = im; }
  });
  const [crF, sbF, tsF, imF] = intermittent ? rates(yMo.subarray(0, T)) : [NaN, NaN, NaN, NaN];
  // The final simple smoothing fit, kept whole: the forecast uses its level, the parameter card its alpha.
  const sesSeg = yMo.subarray(etsFrom(T, m), T);
  const sesFinal = sesSeg.length >= 2 ? fitSes(sesSeg, sesSeg.length) : { alpha: NaN, level: naiveLevel(sesSeg, sesSeg.length) };
  const benchFinal = { naive: naiveLevel(yMo, T), slope: driftSlope(yMo, T), mean: meanLevel(yMo, T), ses: sesFinal.level, croston: crF, sba: sbF, tsb: tsF, imapa: imF };

  // Smoothing parameters for the backtest are fitted on data before the first origin
  // only, so no model is scored on periods it was tuned on (that would flatter it).
  const wkey = [cfg.grain, cfg.agg, cfg.measure, cfg.group, cfg.gaps].join("|");
  const first0 = origins.length ? origins[0] : T;
  // The cut is rounded down to a coarse step: still before every origin (honest), and
  // the same while the horizon is dragged, so fits are reused.
  const quantum = Math.max(m, 64);
  const cut = Math.max(Math.min(first0, 2 * m + 10), Math.floor(first0 / quantum) * quantum);

  // What to do about the season, decided once on the history before the first fold so it
  // is the same procedure in every fold and for the forecast. forecast::ets refuses seasons
  // over 24 ("try stlf()"), and thetaf tests before it deseasonalises.
  // The test is made at the shortest period that fits: at a long period (168 hours) its
  // standard error sums the squared autocorrelations of 167 lags, which a trend inflates
  // until it can see nothing.
  const pFit = g.periods.filter((p) => p >= 2 && cut >= 2 * p + 2).sort((a, b) => a - b);
  const testM = m > 24 && pFit.length ? pFit[0]! : m;
  const test = testM > 1 ? seasonalityTest(y.subarray(Math.max(0, cut - 4000), cut), Math.min(cut, 4000), testM) : null;
  const testWords = test && test.tested ? `lag-${testM} autocorrelation ${test.r.toFixed(2)} against a bar of ${test.limit.toFixed(2)}` : "";
  let season: SeasonInfo;
  if (m <= 1) season = { mode: "none", periods: [], test, why: "There is no season at this grain, or too little history for one, so the smoothing models run without it." };
  else if (m > 24 && test && test.tested && !test.seasonal) season = { mode: "none", periods: [], test, why: `The seasonality test (${testWords}) finds no season in the history before the first fold, so ETS and Holt-Winters run without one. Theta applies the same test, as forecast::thetaf does.` };
  else if (m > 24) season = { mode: "mstl", periods: pFit.length ? pFit : [m], test, why: `A season of ${m} periods is longer than seasonal ETS can learn (R's ets() stops at 24 and says to try stlf()). The ${pFit.length > 1 ? `seasons (${pFit.join(", ")})` : `season (${m})`} are removed with ${pFit.length > 1 ? "MSTL" : "STL"}, ETS and damped Holt run on the seasonally adjusted series, and each seasonal component is repeated (forecast::stlf).` };
  else season = { mode: "native", periods: [], test, why: test && test.tested ? `ETS and Holt-Winters learn seasonal states of ${m} periods, and AICc may drop them from ETS. The seasonality test (${testWords}) ${test.seasonal ? "finds a season" : "finds none, but a trend inflates its error bar and can hide a real season (it cost 1-4% on several monthly and quarterly datasets when it was allowed to switch the season off), so it does not decide at seasons of 24 periods or less"}.` : `Under three cycles of history is too little to test for a season, so seasonal states of ${m} periods are kept and AICc may drop them from ETS.` };
  const mS = season.mode === "native" ? m : 1;

  let hwParams: HwParams, etsFit: EtsFit, etsFinal: EtsState, hwFinal: HwState, long: LongFinal | null = null, thetaLong: ThetaFit | null = null;
  if (season.mode === "mstl") {
    // The season is removed with MSTL on each fold's own history; ETS and damped Holt then
    // smooth the adjusted series, with parameters fitted before the first fold.
    // One MSTL pass over about six cycles: measured as accurate as the default two passes
    // over eight cycles on the hourly Monash datasets, at under half the cost (CHG-2026-10-31-31).
    const win = Math.max(1000, 6 * m);
    const adjustedAt = (e: number, s0: number): { s: number; n: number; adj: Float64Array; adjM: Float64Array; seasonFc: Float64Array } => {
      const s = Math.max(s0, e - win, 0), n = e - s;
      const ps = season.periods.filter((p) => n >= 2 * p + 2);
      const adj = y.slice(s, e), adjM = new Float64Array(n), seasonFc = new Float64Array(H);
      if (ps.length) {
        const dec = mstl(adj, ps, 1);
        ps.forEach((p, i) => {
          const comp = dec.seasonal[i]!;
          for (let t = 0; t < n; t++) adj[t] -= comp[t]!;
          for (let h = 0; h < H; h++) seasonFc[h] += comp[n - p + (h % p)]!;
        });
      }
      for (let t = 0; t < n; t++) adjM[t] = A.made[s + t] ? NaN : adj[t]!;
      return { s, n, adj, adjM, seasonFc };
    };
    const dc = adjustedAt(cut, 0);
    const etsBackL = etsSelect(dc.adjM, 0, dc.n, 1, dc.adj);
    const hwBackL = hwFit(dc.adjM, dc.n, 1, warm.get(wkey + "|adj"), dc.adj);
    const tmp = new Float64Array(H);
    origins.forEach((o, k) => {
      const d = adjustedAt(o, startOf(o));
      etsForecast(etsRun(d.adjM, 0, d.n, etsBackL, [], d.adj, false).final, etsBackL, d.n, H, tmp, 0);
      for (let h = 0; h < H; h++) oc.ets[k * H + h] = tmp[h]! + d.seasonFc[h]!;
      hwForecast(hwRun(d.adjM, d.n, 1, hwBackL, [], d.adj).final, 1, hwBackL[3], d.n, H, tmp, 0);
      for (let h = 0; h < H; h++) oc.hw[k * H + h] = tmp[h]! + d.seasonFc[h]!;
      // Theta on the adjusted series too (stlf with Theta), refitted on each fold's history.
      const tf = thetaFit(d.adj, d.n, 1, 0, A.made.subarray(d.s, d.s + d.n), 1);
      for (let h = 0; h < H; h++) oc.theta[k * H + h] = thetaAt(tf, h) + d.seasonFc[h]!;
    });
    const df = adjustedAt(T, 0);
    etsFit = etsSelect(df.adjM, 0, df.n, 1, df.adj);
    hwParams = hwFit(df.adjM, df.n, 1, warm.get(wkey + "|adj"), df.adj);
    warm.set(wkey + "|adj", hwParams);
    etsFinal = etsRun(df.adjM, 0, df.n, etsFit, [], df.adj).final;
    hwFinal = hwRun(df.adjM, df.n, 1, hwParams, [], df.adj).final;
    const etsFc = new Float64Array(H), hwFc = new Float64Array(H);
    etsForecast(etsFinal, etsFit, df.n, H, etsFc, 0);
    hwForecast(hwFinal, 1, hwParams[3], df.n, H, hwFc, 0);
    thetaLong = thetaFit(df.adj, df.n, 1, 0, A.made.subarray(df.s, df.s + df.n), 1);
    const thetaFc = new Float64Array(H);
    for (let h = 0; h < H; h++) { etsFc[h] += df.seasonFc[h]!; hwFc[h] += df.seasonFc[h]!; thetaFc[h] = thetaAt(thetaLong, h) + df.seasonFc[h]!; }
    long = { s: df.s, adj: df.adj, adjM: df.adjM, etsFc, hwFc, thetaFc };
  } else {
    const hb = etsFrom(cut, mS);
    const hwBack = cut - hb >= 2 * mS + 2 ? hwFit(yM.subarray(hb), cut - hb, mS, warm.get(wkey), y.subarray(hb)) : null;
    const hs = fitFrom(T, mS);
    hwParams = hwFit(yM.subarray(hs), T - hs, mS, warm.get(wkey), y.subarray(hs));
    warm.set(wkey, hwParams);
    const backRun = hwRun(yM, T, mS, hwBack ?? hwParams, origins, y);
    origins.forEach((o, k) => {
      const s0 = startOf(o), p = hwBack ?? hwParams;
      const st = s0 > 0 ? hwRun(yM.subarray(s0), o - s0, mS, p, [], y.subarray(s0)).final : backRun.snaps.get(o);
      if (st) hwForecast(st, mS, p[3], o - s0, H, oc.hw, k * H);
    });
    hwFinal = hwRun(yM, T, mS, hwParams, [], y).final;

    // ETS: the form and its parameters chosen before the first origin for the backtest, again on all data for the forecast.
    const eb = etsFrom(cut, mS);
    const etsBack = etsSelect(yM, eb, cut, mS, y);
    const etsBackRun = etsRun(yM, eb, T, etsBack, origins, y);
    origins.forEach((o, k) => {
      const s0 = startOf(o);
      const st = s0 > 0 ? etsRun(yM, s0, o, etsBack, [], y, false).final : etsBackRun.snaps.get(o);
      if (st) etsForecast(st, etsBack, o, H, oc.ets, k * H); else for (let h = 0; h < H; h++) oc.ets[k * H + h] = oc.hw[k * H + h];
    });
    const es = etsFrom(T, mS);
    etsFit = etsSelect(yM, es, T, mS, y);
    etsFinal = etsRun(yM, es, T, etsFit, [], y).final;
  }

  origins.forEach((o, k) => { const f = regFit(A, table, cfg.drivers, y, o, cfg.flex, rolling ? o - startOf(o) : Infinity); for (let h = 0; h < H; h++) oc.reg[k * H + h] = regAt(f, o + h); });
  const reg = regFit(A, table, cfg.drivers, y, T, cfg.flex);

  let theta: ThetaFit;
  if (thetaLong) theta = thetaLong;
  else {
    origins.forEach((o, k) => { const f = thetaFit(y, o, m, startOf(o), A.made, testM); for (let h = 0; h < H; h++) oc.theta[k * H + h] = thetaAt(f, h); });
    theta = thetaFit(y, T, m, 0, A.made, testM);
  }

  const first = origins.length ? origins[0] : T;
  const climM = g.periods.filter((pp) => first >= pp).pop() || m;
  origins.forEach((o, k) => { const means = phaseMeans(yO, o, climM, rolling ? Math.max(0, Math.floor((o - trainLen!) / climM) * climM) : 0); for (let h = 0; h < H; h++) oc.clim[k * H + h] = means[(o + h) % climM]; });
  const climMeans = phaseMeans(yO, T, climM);

  if (bc) for (const key of ["hw", "ets", "reg", "theta"] as const) for (let i = 0; i < R * H; i++) oc[key][i] = inv(oc[key][i]!);
  // With no season at this grain the Combination leaves Theta out: Theta is built for a deseasonalised series, and on
  // the yearly Monash sets (about 770 series) Best smoothing with Smooth and damp beat the three-way average (see the changelog).
  const noSeason = m <= 1;
  for (let i = 0; i < R * H; i++) {
    oc.ens[i] = (oc.ets[i] + oc.reg[i] + oc.theta[i]) / 3;
    oc.comb[i] = noSeason ? (oc.ets[i] + oc.hw[i]) / 2 : (oc.ets[i] + oc.theta[i] + oc.hw[i]) / 3;
  }

  const models = {} as Record<ModelKey, ModelSummary>;
  const q = {} as Record<ModelKey, BandQ[]>;
  // The one-step error of the fitted ETS over its own history (or of the first differences when there is none):
  // the width of a band with no backtest to read it from.
  let sigmaCache = NaN;
  const shortSigma = (): number => {
    if (sigmaCache === sigmaCache) return sigmaCache;
    let s2 = 0, c = 0;
    if (!long) {
      const from = etsFrom(T, mS), pred = new Float64Array(T);
      etsFitted(yM, from, T, etsFit, pred);
      for (let t = from; t < T; t++) { const e = yMo[t]! - inv(pred[t]!); if (e === e) { s2 += e * e; c++; } }
    }
    if (c < 3) { s2 = 0; c = 0; for (let t = 1; t < T; t++) { const e = yMo[t]! - yMo[t - 1]!; if (e === e) { s2 += e * e; c++; } } }
    return (sigmaCache = c ? Math.sqrt(s2 / c) : 0);
  };
  const foldMae = {} as Record<ModelKey, Float64Array>;
  const errsAll = {} as Record<ModelKey, Float64Array>;
  // With 4 or more folds the last is a lockbox: models are ranked and the Auto pick is
  // made on the others only, then the pick is scored once on data the choice never saw.
  // The best of seven on the same folds is optimistic (selection bias); the lockbox is not.
  const lockbox = R >= 4;
  const sel = (k: number): boolean => !lockbox || k < R - 1;
  for (const key of MODEL_KEYS) {
    const errs = (errsAll[key] = new Float64Array(R * H).fill(NaN));
    const fm = (foldMae[key] = new Float64Array(R));
    const all = newAcc(), last = newAcc();
    origins.forEach((o, k) => {
      const acc = sel(k) ? all : last;
      let fae = 0, fc = 0;
      for (let h = 0; h < H; h++) {
        if (A.made[o + h]) continue;
        const act = yO[o + h], f = oc[key][k * H + h], e = act - f;
        if (!(e === e)) continue;
        errs[k * H + h] = e; fae += Math.abs(e); fc++;
        addErr(acc, act, f);
      }
      fm[k] = fc ? fae / fc : NaN;
    });
    const metrics = metricsOf(all, scale);
    q[key] = bandQuantiles(errs, origins.map((_, k) => k), H);
    // Under three folds, or ten scored errors, an empirical band is not a band (two folds can both miss the same way,
    // and the band then sits to one side of the forecast): use the series' own one-step error instead.
    let usable = 0;
    for (let i = 0; i < errs.length; i++) if (errs[i]! === errs[i]!) usable++;
    if (R < 3 || usable < 10) q[key] = normalBands(shortSigma(), H);
    let check: ModelSummary["check"] = null;
    if (R >= 4) {
      const qx = bandQuantiles(errs, origins.slice(0, -1).map((_, k) => k), H);
      let hit = 0, tot = 0;
      for (let h = 0; h < H; h++) { const e = errs[(R - 1) * H + h]; if (e !== e) continue; tot++; if (e >= qx[h].q10 && e <= qx[h].q90) hit++; }
      check = { hit, tot };
    }
    models[key] = { key, mase: metrics.mase, ratio: 0, check, metrics, lock: lockbox ? metricsOf(last, scale) : null, folds: { won: 0, of: 0 } };
  }
  for (const key of MODEL_KEYS) {
    let won = 0, of = 0;
    for (let k = 0; k < R; k++) {
      if (!sel(k)) continue; const a = foldMae[key][k]!, b = foldMae.sn[k]!; if (a === a && b === b) { of++; if (a < b) won++; } }
    models[key].folds = { won, of };
  }
  const base = models.sn.mase || 1;
  for (const key of MODEL_KEYS) models[key].ratio = models[key].mase / base;
  models.hw.hw = { params: hwParams };
  models.ets.ets = { spec: etsSpec(etsFit), alpha: etsFit.a, beta: etsFit.be, gamma: etsFit.ga, phi: etsFit.ph, aicc: etsFit.aicc, tried: etsFit.tried, adjusted: season.mode === "mstl" };
  models.reg.reg = { K: reg.K, Ky: reg.Ky, Kw: reg.Kw, Kd: reg.Kd, logY: reg.logY, drivers: reg.drv.map((v, j) => ({ col: v.d.col, log: v.log, beta: reg.beta[reg.iDrv + j], flag: !!table.flags[v.d.col] })) };
  models.theta.theta = { alpha: theta.alpha, b0: theta.b0, seasonal: long !== null || theta.prof !== null || theta.scale !== null };
  models.clim.clim = { m: climM };
  models.naive.bench = { level: benchFinal.naive };
  models.drift.bench = { level: benchFinal.naive, slope: benchFinal.slope };
  models.mean.bench = { level: benchFinal.mean };
  models.ses.bench = { level: benchFinal.ses, alpha: sesFinal.alpha };
  const order: ModelKey[] = ["comb", "ets", "hw", "reg", "ens", "theta", "clim", "sn"];
  const size = (key: ModelKey, mk: MetricKey): number => { const v = models[key].metrics[mk]; return v === v ? (mk === "bias" ? Math.abs(v) : v) : Infinity; };
  const bestBy = Object.fromEntries(METRIC_KEYS.map((mk) => [mk, order.reduce((a, b) => (size(b, mk) < size(a, mk) ? b : a))])) as Record<MetricKey, ModelKey>;
  // Auto. Choosing the winner of several models from a few short, overlapping folds is
  // noisy (Cawley and Talbot 2010), and an average of forecasts (fpp3 13.4; Bates and
  // Granger 1969; the M4 competition) rarely loses to it (it beats every published classical method on M3 monthly and quarterly,
  // Monash benchmark, CHG-2026-10-31-27). So up to the 24-period seasons that seasonal ETS
  // handles, the Combination is the default and a rival has to earn the pick.
  const autoPolicy: ModelRun["autoPolicy"] = intermittent ? "intermittent" : m <= 24 ? "combination" : "backtest";
  const dmLag = Math.max(0, Math.ceil(H / step) - 1);
  const lockSize = (key: ModelKey, mk: MetricKey): number => { const v = models[key].lock?.[mk] ?? NaN; return v === v ? (mk === "bias" ? Math.abs(v) : v) : Infinity; };
  const nm = (k: ModelKey): string => MODEL_INFO[k].name;
  const demandInterval = demandProfile(yMo, T).adi;
  const auto = {} as ModelRun["auto"];
  for (const mk of METRIC_KEYS) {
    if (autoPolicy === "intermittent") {
      auto[mk] = { pick: INTERMITTENT_PICK, why: `Most periods have no demand (an average of ${demandInterval.toFixed(1)} periods between sales, above the 1.32 that marks intermittent demand), where smoothing and trend models forecast a steady level that never happens. Auto uses ${nm(INTERMITTENT_PICK)} (Teunter, Syntetos and Babai 2011), which updates its chance of a sale every period so it fades through a long run of zeros, and is fixed in advance rather than chosen from a few folds. MASE and MAE reward forecasting zero on data like this, so check RMSE and bias too.` };
      continue;
    }
    if (autoPolicy === "backtest") {
      // The Combination's members are the seasonal-smoothing family, so it is not a candidate here.
      const pool = order.filter((k) => k !== "comb");
      auto[mk] = { pick: pool.reduce((a, b) => (size(b, mk) < size(a, mk) ? b : a)), why: `A season of ${m} periods is longer than seasonal ETS and Theta handle well (R's ets() stops at 24), so Auto picks the backtest winner on the selection folds, and the Combination of those models is not a candidate.` };
      continue;
    }
    if (noSeason && R > 0) {
      // Short, non-seasonal series give a backtest of a few folds, and picking a winner from those lost to simply keeping the average.
      auto[mk] = { pick: "comb", why: "With no season at this grain Auto is the Combination of Best smoothing and Smooth and damp, and no rival replaces it: on the yearly Monash sets, letting a few short folds pick a winner was no better than keeping the average, and on M3 Other it was worse (1.95 against 1.84)." };
      continue;
    }
    const rivals = order.filter((k) => k !== "comb");
    const cand = rivals.reduce((a, b) => (size(b, mk) < size(a, mk) ? b : a));
    const label = METRIC_INFO_LABEL[mk];
    if (R === 0) auto[mk] = { pick: "comb", stop: "short", why: `Only ${T} ${g.nouns} of history: too few for a backtest of ${H} ${g.nouns} ahead, so nothing could be compared and Auto uses the Combination, the most dependable default (fpp3 13.4). Its range is the fitted model's own one-step error, widened like a random walk: a rough guide.` };
    else if (!(size(cand, mk) < size("comb", mk))) auto[mk] = { pick: "comb", stop: "none", why: `The Combination is Auto's default, and no other model beat it on ${label} over the selection folds.` };
    else if (!lockbox) auto[mk] = { pick: "comb", rival: cand, stop: "nolock", why: `${nm(cand)} led the Combination on ${label}, but with under 4 folds there is no unseen fold to confirm it, so the Combination stays.` };
    else if (!(lockSize(cand, mk) < lockSize("comb", mk))) auto[mk] = { pick: "comb", rival: cand, stop: "lock", why: `${nm(cand)} led the Combination on ${label} over the selection folds but not on the unseen lockbox fold, so the Combination stays.` };
    else {
      const dm = dmTest(errsAll[cand], errsAll["comb"], lockbox ? R - 1 : R, H, dmLag);
      if (dm.p < 0.05 && dm.diff < 0) auto[mk] = { pick: cand, rival: cand, stop: "won", why: `${nm(cand)} replaced the Combination: it led on ${label} over the selection folds and on the lockbox fold, and a Diebold-Mariano test finds it more accurate (p = ${dm.p < 0.001 ? "< 0.001" : dm.p.toFixed(3)}).` };
      else auto[mk] = { pick: "comb", rival: cand, stop: "dm", why: `${nm(cand)} led the Combination on ${label} over the selection folds and the lockbox fold, but not significantly (Diebold-Mariano p = ${dm.p === dm.p ? dm.p.toFixed(2) : "n/a"} over ${dm.n} folds), so the Combination stays.` };
    }
  }
  const best = auto.mase.pick;
  const shown = MODEL_KEYS.filter((k) => intermittent || !INTERMITTENT_KEYS.includes(k));
  const out: ModelRun = { T, H, m, origins, step, models, best, bestBy, lockbox, auto, autoPolicy, transform: bc, intermittent, shown, season, cv: rolling ? "rolling" : "expanding", trainLen, rough: R < 3, profile: seriesProfile(A, T) };
  return { ...out, internal: { ...out, yFit: y, bench: benchFinal, mS, long, oc, etsFinal, etsFit, hwFinal, hwParams, regFit: reg, thetaFit: theta, climM, climMeans, q } };
}

interface ErrAcc { ae: number; ac: number; se: number; ay: number; sum: number; sm: number; smc: number; mp: number; mpc: number }
const newAcc = (): ErrAcc => ({ ae: 0, ac: 0, se: 0, ay: 0, sum: 0, sm: 0, smc: 0, mp: 0, mpc: 0 });
function addErr(a: ErrAcc, act: number, f: number): void {
  const e = act - f;
  a.ae += Math.abs(e); a.ac++; a.se += e * e; a.ay += Math.abs(act); a.sum -= e;
  const d = Math.abs(act) + Math.abs(f);
  if (d > 0) { a.sm += (2 * Math.abs(e)) / d; a.smc++; }
  if (act !== 0) { a.mp += Math.abs(e / act); a.mpc++; }
}
function metricsOf(a: ErrAcc, scale: number): Metrics {
  const mae = a.ac ? a.ae / a.ac : NaN;
  return {
    mase: mae / scale, mae, rmse: a.ac ? Math.sqrt(a.se / a.ac) : NaN,
    wape: a.ay > 0 ? a.ae / a.ay : NaN, smape: a.smc ? a.sm / a.smc : NaN, mape: a.mpc ? a.mp / a.mpc : NaN,
    bias: a.ay > 0 ? a.sum / a.ay : NaN,
  };
}

/** Future values and bands for every model. */
export function computeFutures(A: Aggregated, run: RunInternal): Futures {
  const { T, H, m } = run;
  const y = A.yModel;
  const F: Record<ModelKey, Float64Array> = {
    sn: new Float64Array(H), hw: new Float64Array(H), ets: new Float64Array(H), reg: new Float64Array(H), theta: new Float64Array(H), clim: new Float64Array(H), ens: new Float64Array(H), comb: new Float64Array(H),
    naive: new Float64Array(H), drift: new Float64Array(H), mean: new Float64Array(H), ses: new Float64Array(H),
    croston: new Float64Array(H), sba: new Float64Array(H), tsb: new Float64Array(H), imapa: new Float64Array(H),
  };
  if (run.long) { F.hw.set(run.long.hwFc); F.ets.set(run.long.etsFc); }
  else {
    hwForecast(run.hwFinal, run.mS, run.hwParams[3], T, H, F.hw, 0);
    etsForecast(run.etsFinal, run.etsFit, T, H, F.ets, 0);
  }
  const bc = run.transform, inv = (w: number): number => (bc ? invBoxCox(w, bc.lambda) : w);
  for (let h = 0; h < H; h++) {
    F.reg[h] = regAt(run.regFit, T + h);
    F.theta[h] = run.long ? run.long.thetaFc[h]! : thetaAt(run.thetaFit, h);
  }
  // The models fitted on the transformed scale are brought back before anything is combined or banded.
  if (bc) for (const key of ["hw", "ets", "reg", "theta"] as const) for (let h = 0; h < H; h++) F[key][h] = inv(F[key][h]!);
  for (let h = 0; h < H; h++) {
    F.sn[h] = y[T - m + (h % m)];
    F.clim[h] = run.climMeans[(T + h) % run.climM];
    F.ens[h] = (F.ets[h] + F.reg[h] + F.theta[h]) / 3;
    F.comb[h] = run.m <= 1 ? (F.ets[h] + F.hw[h]) / 2 : (F.ets[h] + F.theta[h] + F.hw[h]) / 3;
    F.naive[h] = run.bench.naive; F.drift[h] = run.bench.naive + run.bench.slope * (h + 1); F.mean[h] = run.bench.mean; F.ses[h] = run.bench.ses;
    F.croston[h] = run.bench.croston; F.sba[h] = run.bench.sba; F.tsb[h] = run.bench.tsb; F.imapa[h] = run.bench.imapa;
  }
  const floor0 = A.nonNeg ? (v: number): number => Math.max(0, v) : (v: number): number => v;
  const out = {} as Futures;
  for (const key of MODEL_KEYS) {
    const qk = run.q[key], f = F[key];
    const lo80 = new Float64Array(H), hi80 = new Float64Array(H), lo95 = new Float64Array(H), hi95 = new Float64Array(H);
    for (let h = 0; h < H; h++) {
      f[h] = floor0(f[h]);
      lo80[h] = floor0(f[h] + qk[h].q10); hi80[h] = f[h] + qk[h].q90;
      lo95[h] = floor0(f[h] + qk[h].q025); hi95[h] = f[h] + qk[h].q975;
    }
    let held: Future["held"] = null;
    if (T < A.modelN) {
      let hit = 0, tot = 0, ae = 0;
      for (let h = 0; h < H && T + h < A.modelN; h++) {
        const v = A.y[T + h];
        if (!(v === v) || A.made[T + h]) continue;
        tot++; ae += Math.abs(v - f[h]);
        if (v >= lo80[h] && v <= hi80[h]) hit++;
      }
      held = { hit, tot, mae: tot ? ae / tot : NaN };
    }
    out[key] = { F: f, lo80, hi80, lo95, hi95, held };
  }
  // With held-out actuals, grade on them: a backtest on an easy stretch must not hide a miss.
  const snHeld = out.sn.held;
  if (snHeld && snHeld.mae > 0) for (const k of MODEL_KEYS) { const h = out[k].held; if (h) h.ratio = h.mae / snHeld.mae; }
  return out;
}

export function grade(ratio: number, key: ModelKey): { cls: "base" | "good" | "okay" | "poor"; text: string } {
  if (key === "sn") return { cls: "base", text: "Baseline" };
  if (!Number.isFinite(ratio)) return { cls: "base", text: "Untested" };
  if (ratio < 0.8) return { cls: "good", text: "Good" };
  if (ratio < 1) return { cls: "okay", text: "OK" };
  return { cls: "poor", text: "Poor" };
}

// ---------------------------------------------------------------- Deep check (on request)
// Checks run only when the person asks (no latency budget): is the pick significantly
// better than each rival (Diebold and Mariano 1995), how does each model's error grow with
// the horizon (fpp3 5.10), are the bands calibrated on every fold (fpp3 5.9), and do the
// pick's one-step residuals look like white noise (Ljung and Box 1978; fpp3 5.4).

export interface DeepCheck {
  pick: ModelKey;
  /** Diebold–Mariano on absolute error, pick against each rival, over the selection folds. */
  dm: { other: ModelKey; n: number; diff: number; stat: number; p: number }[];
  /** HAC lag used for the DM variance (folds overlap when they are closer than the horizon). */
  dmLag: number;
  /** MAE by step ahead (1-based steps, sampled to at most 60) on the selection folds. */
  horizon: { steps: number[]; mae: Record<ModelKey, number[]> };
  /** Leave-one-fold-out band coverage on every fold, and the mean 80% Winkler score scaled like MASE. */
  calib: Record<ModelKey, { n: number; cov80: number; cov95: number; winkler: number }>;
  /** The pick's one-step (or fitted) residuals on the training data. */
  resid: { kind: string; n: number; mean: number; acf: number[]; crit: number; m: number; lb: { lag: number; q: number; p: number } } | null;
  ms: number;
}

/** In-sample one-step errors of a model on its own fitting window (NaN where not defined or filled). */
function oneStepErrors(A: Aggregated, run: RunInternal, key: ModelKey): { e: Float64Array; kind: string } {
  const { T, m } = run, y = A.yModel, yF = run.yFit, e = new Float64Array(T).fill(NaN), pred = new Float64Array(T).fill(NaN);
  // The fitted models learn on the transformed scale; their one-step predictions are brought back so the residuals are on the scale of the data.
  const bcl = run.transform, invP = (arr: Float64Array): void => { if (bcl) for (let t = 0; t < arr.length; t++) arr[t] = invBoxCox(arr[t]!, bcl.lambda); };
  const etsPred = (): void => {
    const f = run.etsFit, L = run.long;
    if (L) {
      const tmp = new Float64Array(L.adj.length);
      etsFitted(L.adjM, 0, L.adj.length, f, tmp);
      for (let t = 0; t < tmp.length; t++) pred[L.s + t] = tmp[t]!;
      return;
    }
    const masked = yF.slice();
    for (let t = 0; t < masked.length; t++) if (A.made[t]) masked[t] = NaN;
    etsFitted(masked, etsFrom(T, run.mS), T, f, pred);
  };
  const regPred = (): void => { for (let t = Math.max(0, T - REG_WIN); t < T; t++) pred[t] = regAt(run.regFit, t); };
  const thetaPred = (): void => {
    const tf = run.thetaFit, L = run.long, s = L ? L.s : T - tf.o;
    const mul = (i: number): number => (tf.scale ? tf.scale[i % tf.m]! : 1), add = (i: number): number => (tf.prof ? tf.prof[i % tf.m]! : 0);
    const val = (i: number): number => (L ? L.adj[i]! : yF[s + i]!);
    const z = (i: number): number => (tf.scale ? val(i) / mul(i) : val(i) - add(i));
    let l = z(0);
    for (let i = 1; i < tf.o; i++) {
      const flat = l + tf.b0 / 2;
      pred[s + i] = tf.scale ? flat * mul(i) : flat + add(i);
      l += tf.alpha * (z(i) - l);
    }
  };
  let kind = "one-step";
  switch (key) {
    case "sn": for (let t = m; t < T; t++) pred[t] = y[t - m]; break;
    case "clim": for (let t = 0; t < T; t++) pred[t] = run.climMeans[t % run.climM]!; kind = "fitted"; break;
    case "hw": oneStepErrorsHw(A, run, pred); invP(pred); break;
    case "ets": etsPred(); invP(pred); break;
    case "reg": regPred(); invP(pred); kind = "fitted"; break;
    case "theta": thetaPred(); invP(pred); kind = "one-step (approximate)"; break;
    case "comb": {
      etsPred(); invP(pred); const pe = pred.slice(); pred.fill(NaN);
      thetaPred(); invP(pred); const pt = pred.slice(); pred.fill(NaN);
      oneStepErrorsHw(A, run, pred); invP(pred);
      for (let t = 0; t < T; t++) pred[t] = (pe[t]! + pt[t]! + pred[t]!) / 3;
      kind = "one-step (approximate)";
      break;
    }
    case "ens": {
      etsPred(); invP(pred); const pe = pred.slice(); pred.fill(NaN);
      regPred(); invP(pred); const pr = pred.slice(); pred.fill(NaN);
      thetaPred(); invP(pred); const pt = pred.slice();
      for (let t = 0; t < T; t++) pred[t] = (pe[t]! + pr[t]! + pt[t]!) / 3;
      kind = "mixed one-step and fitted";
      break;
    }
  }
  for (let t = 0; t < T; t++) if (!A.made[t]) e[t] = y[t] - pred[t]!;
  return { e, kind };
}

/** Runs every Deep check for the pick. */
export function deepCheck(A: Aggregated, run: RunInternal, pick: ModelKey): DeepCheck {
  const t0 = performance.now();
  const { origins, H, step, T, m } = run, R = origins.length, y = A.yModel;
  const selR = run.lockbox ? R - 1 : R;
  const errs = {} as Record<ModelKey, Float64Array>;
  for (const k of run.shown) {
    const a = (errs[k] = new Float64Array(R * H).fill(NaN));
    origins.forEach((o, f) => { for (let h = 0; h < H; h++) if (!A.made[o + h]) a[f * H + h] = y[o + h] - run.oc[k][f * H + h]!; });
  }
  // Diebold–Mariano on fold means of |e_pick| - |e_other|: overlapping folds are dependent,
  // so a Bartlett (Newey–West) variance with lag = overlap - 1, the Harvey–Leybourne–Newbold
  // small-sample correction, and t with n - 1 degrees of freedom.
  const dmLag = Math.max(0, Math.ceil(H / step) - 1);
  const dm: DeepCheck["dm"] = [];
  for (const other of run.shown) {
    if (other === pick) continue;
    dm.push({ other, ...dmTest(errs[pick], errs[other], selR, H, dmLag) });
  }
  // Error by horizon.
  const nSteps = Math.min(H, 60), steps = Array.from({ length: nSteps }, (_, i) => Math.round(1 + (i * (H - 1)) / Math.max(1, nSteps - 1)));
  const mae = {} as Record<ModelKey, number[]>;
  for (const k of run.shown) mae[k] = steps.map((st) => { let s = 0, c = 0; for (let f = 0; f < selR; f++) { const e = errs[k][f * H + st - 1]!; if (e === e) { s += Math.abs(e); c++; } } return c ? s / c : NaN; });
  // Calibration: each fold's errors against bands built from the other folds.
  let scale = 0, sc = 0;
  for (let t = m; t < (R ? origins[0]! : T); t++) { const v = Math.abs(y[t] - y[t - m]); if (v === v) { scale += v; sc++; } }
  scale = scale / (sc || 1) || 1;
  const nh = Math.min(H, 120);
  const hs = Array.from(new Set(Array.from({ length: nh }, (_, i) => Math.floor((i * H) / nh))));
  const calib = {} as DeepCheck["calib"];
  for (const k of run.shown) {
    let n = 0, in80 = 0, in95 = 0, wk = 0;
    if (R >= 3) for (let f = 0; f < R; f++) {
      const qx = bandQuantiles(errs[k], origins.map((_, j) => j).filter((j) => j !== f), H);
      for (const h of hs) {
        const e = errs[k][f * H + h]!, q = qx[h]!;
        if (!(e === e)) continue;
        n++;
        if (e >= q.q10 && e <= q.q90) in80++;
        if (e >= q.q025 && e <= q.q975) in95++;
        wk += q.q90 - q.q10 + (e < q.q10 ? 10 * (q.q10 - e) : e > q.q90 ? 10 * (e - q.q90) : 0);
      }
    }
    calib[k] = { n, cov80: n ? in80 / n : NaN, cov95: n ? in95 / n : NaN, winkler: n ? wk / n / scale : NaN };
  }
  // Residuals of the pick: ACF and Ljung–Box (lag 2m for seasonal data, 10 otherwise, at most n/5).
  let resid: DeepCheck["resid"] = null;
  const { e, kind } = oneStepErrors(A, run, pick);
  const r: number[] = [];
  for (let t = Math.max(0, T - 3000); t < T; t++) if (e[t] === e[t]) r.push(e[t]!);
  const n = r.length;
  if (n >= 20) {
    const mean = r.reduce((x, v) => x + v, 0) / n;
    let c0 = 0;
    for (const v of r) c0 += (v - mean) * (v - mean);
    const maxLag = Math.min(Math.max(m > 1 ? 2 * m : 20, 20), Math.floor(n / 4), 400);
    const acf: number[] = [];
    for (let k = 1; k <= maxLag; k++) { let s = 0; for (let i = k; i < n; i++) s += (r[i]! - mean) * (r[i - k]! - mean); acf.push(c0 > 0 ? s / c0 : 0); }
    const lag = Math.max(1, Math.min(m > 1 ? 2 * m : 10, Math.floor(n / 5), acf.length));
    let q = 0;
    for (let k = 1; k <= lag; k++) q += (acf[k - 1]! * acf[k - 1]!) / (n - k);
    q *= n * (n + 2);
    resid = { kind, n, mean, acf, crit: 1.96 / Math.sqrt(n), m, lb: { lag, q, p: chiSquareSf(q, lag) } };
  }
  return { pick, dm, dmLag, horizon: { steps, mae }, calib, resid, ms: performance.now() - t0 };
}

/**
 * Diebold-Mariano test (Diebold and Mariano 1995; as in forecast::dm.test) that model A's absolute error is below model B's, over
 * the first `folds` folds. The loss is each fold's mean absolute error; overlapping folds
 * are dependent, so the variance is Bartlett (Newey-West) with lag `lag`, with the
 * Harvey-Leybourne-Newbold small-sample correction and a t distribution on n - 1 df.
 * diff < 0 means A is more accurate. NaN with fewer than 3 folds.
 */
export function dmTest(errA: Float64Array, errB: Float64Array, folds: number, H: number, lag: number): { n: number; diff: number; stat: number; p: number } {
  const d: number[] = [];
  for (let f = 0; f < folds; f++) {
    let s = 0, c = 0;
    for (let h = 0; h < H; h++) { const a = errA[f * H + h]!, b = errB[f * H + h]!; if (a === a && b === b) { s += Math.abs(a) - Math.abs(b); c++; } }
    if (c) d.push(s / c);
  }
  const n = d.length;
  if (n < 3) return { n, diff: NaN, stat: NaN, p: NaN };
  const mean = d.reduce((x, v) => x + v, 0) / n, L = Math.min(lag, n - 1);
  const gamma = (j: number): number => { let s = 0; for (let i = j; i < n; i++) s += (d[i]! - mean) * (d[i - j]! - mean); return s / n; };
  let v = gamma(0);
  for (let j = 1; j <= L; j++) v += 2 * (1 - j / (L + 1)) * gamma(j);
  const hh = L + 1, hln = (n + 1 - 2 * hh + (hh * (hh - 1)) / n) / n;
  const stat = v > 0 ? (mean / Math.sqrt(v / n)) * (hln > 0 ? Math.sqrt(hln) : 1) : mean === 0 ? 0 : Math.sign(mean) * Infinity;
  return { n, diff: mean, stat, p: Number.isFinite(stat) ? tTwoSided(stat, n - 1) : 0 };
}

/** The damped Holt-Winters one-step forecasts on the fitting window, written into pred (NaN elsewhere). */
function oneStepErrorsHw(A: Aggregated, run: RunInternal, pred: Float64Array): void {
  // With the season removed by MSTL the one-step errors are those of the seasonally adjusted series.
  const L = run.long, T = run.T, m = L ? 1 : run.mS, hs = L ? L.s : fitFrom(T, m), sub = L ? L.adj : run.yFit.subarray(hs), [a, be, ga, ph] = run.hwParams, st = hwInit(sub, m, T - hs);
  let l = st.l, b = st.b;
  const sv = st.s;
  for (let t = m; t < T - hs; t++) {
    const k = t % m, yt = sub[t];
    pred[hs + t] = l + ph * b + sv[k];
    if (A.made[hs + t]) { l += ph * b; b *= ph; continue; }
    const ln = a * (yt - sv[k]) + (1 - a) * (l + ph * b);
    b = be * (ln - l) + (1 - be) * ph * b; sv[k] = ga * (yt - ln) + (1 - ga) * sv[k]; l = ln;
  }
}
