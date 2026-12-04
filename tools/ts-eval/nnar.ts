/**
 * A simple neural network for forecasting, tried on the Monash archive before it goes anywhere near the app.
 * NNAR(p, P, k) as in fpp3 12.4 and R's forecast::nnetar: a feed-forward net with one hidden layer whose inputs are
 * the last p values and the value one season back; p is the AR order chosen by AIC on the seasonally adjusted
 * series, P = 1 when there is a season, k = round((p + P + 1) / 2) hidden units (logistic), a linear output, the
 * series scaled to mean 0 and sd 1, and the forecast the average of 20 nets from different (seeded) starts.
 * Multi-step forecasts feed each forecast back in as an input. No dependencies: plain TypeScript, fitted by Adam.
 *
 *   npx tsx tools/ts-eval/nnar.ts <folder of .tsf files> [max series per dataset, default 300] [file-name filter]
 *
 * Reports, per dataset, mean MASE (archive protocol, as monash.ts) of today's Auto, the Combination (ETS + Theta +
 * damped Holt-Winters), NNAR alone, and the Combination with NNAR as a fourth member.
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { FREQ, mase, meanOf, readTsf, setup, type FreqName } from "./lib.js";

const HORIZON: Record<string, number> = {
  m1_yearly_dataset: 6, m1_quarterly_dataset: 8, m1_monthly_dataset: 18, m3_other_dataset: 8, hospital_dataset: 12,
  nn5_daily_dataset_with_missing_values: 56, nn5_weekly_dataset: 8, pedestrian_counts_dataset: 24, us_births_dataset: 30,
  saugeenday_dataset: 30, car_parts_dataset_with_missing_values: 12, covid_deaths_dataset: 30, fred_md_dataset: 12,
  electricity_weekly_dataset: 8, traffic_weekly_dataset: 8, tourism_monthly_dataset: 24, m4_hourly_dataset: 48, m4_weekly_dataset: 13,
  tourism_yearly_dataset: 4, tourism_quarterly_dataset: 8, cif_2016_dataset: 12, australian_electricity_demand_dataset: 336,
  kdd_cup_2018_dataset_with_missing_values: 168, rideshare_dataset_with_missing_values: 168, vehicle_trips_dataset_with_missing_values: 30,
  sunspot_dataset_with_missing_values: 30,
};
const REPEATS = Number(process.env.NNAR_REPEATS ?? 20), EPOCHS = Number(process.env.NNAR_EPOCHS ?? 200), MAX_ROWS = 1000;

/** A small seeded generator (xorshift32), so the same series always gives the same forecast. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;

/** The AR order with the lowest AIC (Levinson–Durbin on the sample autocovariances), at least 1. */
function arOrder(z: number[], maxP: number): number {
  const n = z.length, mu = mean(z), c = (k: number): number => { let s = 0; for (let t = k; t < n; t++) s += (z[t]! - mu) * (z[t - k]! - mu); return s / n; };
  const r = Array.from({ length: maxP + 1 }, (_, k) => c(k));
  if (!(r[0]! > 0)) return 1;
  let phi: number[] = [], v = r[0]!, best = 1, bestAic = Infinity;
  for (let k = 1; k <= maxP; k++) {
    let acc = r[k]!;
    for (let j = 0; j < phi.length; j++) acc -= phi[j]! * r[k - 1 - j]!;
    const a = acc / v;
    phi = [...phi.map((p, j) => p - a * phi[phi.length - 1 - j]!), a];
    v *= 1 - a * a;
    if (!(v > 0)) break;
    const aic = n * Math.log(v) + 2 * k;
    if (aic < bestAic) { bestAic = aic; best = k; }
  }
  return best;
}

/** The series with each phase's mean taken out (a classical seasonal adjustment), for choosing p. */
function adjust(y: number[], m: number): number[] {
  const sums = new Array<number>(m).fill(0), cnt = new Array<number>(m).fill(0);
  y.forEach((v, t) => { sums[t % m]! += v; cnt[t % m]!++; });
  const all = mean(y);
  return y.map((v, t) => v - sums[t % m]! / cnt[t % m]! + all);
}

/** NNAR forecast of H steps for one series (NaNs carried forward). m: the season length, 1 for none. */
export function nnarForecast(raw: number[], m: number, H: number, seed = 1): number[] {
  const y: number[] = [];
  for (const v of raw) y.push(Number.isFinite(v) ? v : (y.length ? y[y.length - 1]! : 0));
  const n = y.length, mu = mean(y), sd = Math.sqrt(mean(y.map((v) => (v - mu) ** 2))) || 1;
  const z = y.map((v) => (v - mu) / sd);
  const seasonal = m > 1 && n >= 3 * m;
  const p = Math.max(1, arOrder(seasonal ? adjust(z, m) : z, Math.max(1, Math.min(10, Math.floor(n / 4)))));
  const lags = Array.from({ length: p }, (_, i) => i + 1);
  if (seasonal && m > p) lags.push(m);
  const I = lags.length, K = Math.max(1, Math.round((I + 1) / 2)), maxLag = lags[lags.length - 1]!;
  if (n - maxLag < 4) return new Array<number>(H).fill(y[n - 1]!);
  const from = Math.max(maxLag, n - MAX_ROWS), N = n - from;
  const X = new Float64Array(N * I), T = new Float64Array(N);
  for (let r = 0; r < N; r++) { const t = from + r; for (let i = 0; i < I; i++) X[r * I + i] = z[t - lags[i]!]!; T[r] = z[t]!; }
  // Parameters: hidden weights K×I, hidden biases K, output weights K, output bias 1.
  const nP = K * I + K + K + 1, sum = new Float64Array(H);
  const h = new Float64Array(K);
  for (let rep = 0; rep < REPEATS; rep++) {
    const rand = rng(seed * 7919 + rep * 104729 + n);
    const w = Float64Array.from({ length: nP }, () => (rand() - 0.5) * 0.7);
    const g = new Float64Array(nP), m1 = new Float64Array(nP), m2 = new Float64Array(nP);
    const W1 = 0, B1 = K * I, W2 = B1 + K, B2 = W2 + K;
    const lr = 0.02, b1 = 0.9, b2 = 0.999, decay = 1e-4;
    for (let ep = 1; ep <= EPOCHS; ep++) {
      g.fill(0);
      for (let r = 0; r < N; r++) {
        let o = w[B2]!;
        for (let k = 0; k < K; k++) {
          let a = w[B1 + k]!;
          for (let i = 0; i < I; i++) a += w[W1 + k * I + i]! * X[r * I + i]!;
          h[k] = 1 / (1 + Math.exp(-a));
          o += w[W2 + k]! * h[k]!;
        }
        const e = (2 * (o - T[r]!)) / N;
        g[B2]! += e;
        for (let k = 0; k < K; k++) {
          g[W2 + k]! += e * h[k]!;
          const d = e * w[W2 + k]! * h[k]! * (1 - h[k]!);
          g[B1 + k]! += d;
          for (let i = 0; i < I; i++) g[W1 + k * I + i]! += d * X[r * I + i]!;
        }
      }
      for (let j = 0; j < nP; j++) {
        const gj = g[j]! + decay * w[j]!;
        m1[j] = b1 * m1[j]! + (1 - b1) * gj;
        m2[j] = b2 * m2[j]! + (1 - b2) * gj * gj;
        w[j]! -= (lr * (m1[j]! / (1 - b1 ** ep))) / (Math.sqrt(m2[j]! / (1 - b2 ** ep)) + 1e-8);
      }
    }
    const hist = z.slice();
    for (let s = 0; s < H; s++) {
      let o = w[B2]!;
      for (let k = 0; k < K; k++) {
        let a = w[B1 + k]!;
        for (let i = 0; i < I; i++) a += w[W1 + k * I + i]! * hist[hist.length - lags[i]!]!;
        o += w[W2 + k]! / (1 + Math.exp(-a));
      }
      hist.push(o);
      sum[s]! += o;
    }
  }
  return Array.from(sum, (v) => (v / REPEATS) * sd + mu);
}

const dir = process.argv[2];
if (dir) {
  const cap = Number(process.argv[3] ?? 300), filter = process.argv[4] ?? "";
  const rel: { nn: number; c4: number }[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".tsf") && f.includes(filter)).sort()) {
    const id = file.replace(/\.tsf$/, "");
    const { freq, horizon, series } = readTsf(join(dir, file));
    const name = (freq || (id === "m3_other_dataset" ? "yearly" : "")) as FreqName;
    if (!FREQ[name]) { console.log(`skip ${id}: frequency ${freq}`); continue; }
    const H = horizon ?? HORIZON[id] ?? 12;
    const pick = series.length <= cap ? series : Array.from({ length: cap }, (_, k) => series[Math.floor((k * series.length) / cap)]!);
    const a: number[] = [], c: number[] = [], nn: number[] = [], c4: number[] = [];
    let skipped = 0;
    const t0 = performance.now();
    for (const s of pick) {
      const r = setup(s, name, H);
      if ("skip" in r) { skipped++; continue; }
      const M = r.snap.models as Exclude<typeof r.snap.models, { error: string }>, F = r.snap.futures!;
      const fn = nnarForecast(r.train, M.m, H);
      const comb = Array.from({ length: H }, (_, h) => (F.ets.F[h]! + F.theta.F[h]! + F.hw.F[h]!) / 3);
      const comb4 = Array.from({ length: H }, (_, h) => (F.ets.F[h]! + F.theta.F[h]! + F.hw.F[h]! + fn[h]!) / 4);
      const sc = (f: ArrayLike<number>): number => mase(r.train, r.test, f, r.fq.season);
      const v = [sc(F[M.best].F), sc(comb), sc(fn), sc(comb4)];
      if (!v.every(Number.isFinite)) continue;
      a.push(v[0]!); c.push(v[1]!); nn.push(v[2]!); c4.push(v[3]!);
    }
    const ms = (performance.now() - t0) / Math.max(1, a.length);
    const [ma, mc, mn, m4] = [meanOf(a), meanOf(c), meanOf(nn), meanOf(c4)];
    if (a.length) rel.push({ nn: mn / ma, c4: m4 / mc });
    const pct = (x: number, y: number): string => `${((x / y - 1) * 100).toFixed(1)}%`.padStart(7);
    console.log(`${id.replace(/_dataset.*$/, "").padEnd(24)} n=${String(a.length).padStart(4)} ${ms.toFixed(0).padStart(5)}ms/s | auto ${ma.toFixed(3)} comb ${mc.toFixed(3)} | nnar ${mn.toFixed(3)} (${pct(mn, ma)} vs auto) | comb+nnar ${m4.toFixed(3)} (${pct(m4, mc)} vs comb)${skipped ? ` | skipped ${skipped}` : ""}`);
  }
  if (rel.length > 1) {
    const gm = (xs: number[]): number => Math.exp(meanOf(xs.map(Math.log)));
    const g1 = gm(rel.map((r) => r.nn)), g2 = gm(rel.map((r) => r.c4));
    console.log(`\nAcross ${rel.length} datasets: NNAR / Auto ${g1.toFixed(4)} (better on ${rel.filter((r) => r.nn < 0.999).length}, worse on ${rel.filter((r) => r.nn > 1.001).length}); Combination + NNAR / Combination ${g2.toFixed(4)} (better on ${rel.filter((r) => r.c4 < 0.999).length}, worse on ${rel.filter((r) => r.c4 > 1.001).length}). ${REPEATS} nets, ${EPOCHS} epochs.`);
  }
}
