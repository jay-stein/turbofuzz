/**
 * Would a "prefer the simpler model when it is about as good" rule help Auto? Monash archive protocol (as monash.ts):
 * train on all but the last h points, forecast h, MASE against the training data's seasonal naive.
 *
 * Rule B, applied only under the combination policy (seasons up to 24): among models in a simpler complexity tier
 * than Auto's pick (the tiers the page shows: benchmark, light smoothing, full smoothing, combination, ...), one
 * qualifies when its MASE on the selection folds is within TOL of the pick's and its MASE on the lockbox fold is no
 * worse. The simplest qualifying model (lowest tier, then lowest selection MASE) replaces the pick. With no lockbox
 * fold the rule does nothing: there is no unseen check.
 *
 *   npx tsx tools/ts-eval/tiebreak.ts <folder of .tsf files> [max series per dataset, default 300] [file-name filter]
 *   TS_TIE_TOL=0.05 (default) sets the tolerance.
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { CORE_KEYS, BENCHMARK_KEYS, type ModelKey } from "../../src/data/timeseries/models.js";
import { tierOf } from "../../src/ui/timeseries-params.js";
import { FREQ, mase, meanOf, readTsf, setup, type FreqName } from "./lib.js";

const HORIZON: Record<string, number> = {
  m1_yearly_dataset: 6, m1_quarterly_dataset: 8, m1_monthly_dataset: 18, m3_other_dataset: 8, hospital_dataset: 12,
  nn5_daily_dataset_with_missing_values: 56, nn5_weekly_dataset: 8, pedestrian_counts_dataset: 24, us_births_dataset: 30,
  saugeenday_dataset: 30, car_parts_dataset_with_missing_values: 12, covid_deaths_dataset: 30, fred_md_dataset: 12,
  electricity_weekly_dataset: 8, traffic_weekly_dataset: 8, tourism_monthly_dataset: 24, m4_hourly_dataset: 48, m4_weekly_dataset: 13,
};
const TOL = Number(process.env.TS_TIE_TOL ?? 0.05);
const POOL: ModelKey[] = [...new Set([...CORE_KEYS, ...BENCHMARK_KEYS])].filter((k) => k !== "sn");

const dir = process.argv[2];
if (!dir) throw new Error("usage: npx tsx tools/ts-eval/tiebreak.ts <folder> [max series] [filter]");
const cap = Number(process.argv[3] ?? 300), filter = process.argv[4] ?? "";
const all: { id: string; auto: number; b: number }[] = [];
for (const file of readdirSync(dir).filter((f) => f.endsWith(".tsf") && f.includes(filter)).sort()) {
  const id = file.replace(/\.tsf$/, "");
  const { freq, horizon, series } = readTsf(join(dir, file));
  const name = (freq || (id === "m3_other_dataset" ? "yearly" : "")) as FreqName;
  if (!FREQ[name]) { console.log(`skip ${id}: frequency ${freq}`); continue; }
  const H = horizon ?? HORIZON[id] ?? 12;
  const pick = series.length <= cap ? series : Array.from({ length: cap }, (_, k) => series[Math.floor((k * series.length) / cap)]!);
  const autoM: number[] = [], bM: number[] = [];
  let switched = 0, better = 0, worse = 0, skipped = 0;
  const to: Record<string, number> = {};
  for (const s of pick) {
    const r = setup(s, name, H);
    if ("skip" in r) { skipped++; continue; }
    const M = r.snap.models as Exclude<typeof r.snap.models, { error: string }>, F = r.snap.futures!;
    const p = M.auto.mase.pick;
    let b: ModelKey = p;
    if (M.autoPolicy === "combination" && M.lockbox) {
      const sel = (k: ModelKey): number => M.models[k].metrics.mase, lock = (k: ModelKey): number => M.models[k].lock?.mase ?? NaN;
      const ok = POOL.filter((k) => M.shown.includes(k) && tierOf(k) < tierOf(p) && Number.isFinite(sel(k)) && sel(k) <= sel(p) * (1 + TOL) && Number.isFinite(lock(k)) && lock(k) <= lock(p));
      if (ok.length) b = ok.sort((x, y) => tierOf(x) - tierOf(y) || sel(x) - sel(y))[0]!;
    }
    const a = mase(r.train, r.test, F[p].F, r.fq.season), bb = mase(r.train, r.test, F[b].F, r.fq.season);
    if (!Number.isFinite(a) || !Number.isFinite(bb)) continue;
    autoM.push(a); bM.push(bb);
    if (b !== p) { switched++; to[b] = (to[b] ?? 0) + 1; if (bb < a) better++; else if (bb > a) worse++; }
  }
  const ma = meanOf(autoM), mb = meanOf(bM);
  all.push({ id, auto: ma, b: mb });
  const top = Object.entries(to).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, n]) => `${k} ${n}`).join(", ");
  console.log(`${id.replace(/_dataset.*$/, "").padEnd(24)} n=${String(autoM.length).padStart(4)} | auto ${ma.toFixed(3)}  B ${mb.toFixed(3)}  ${((mb / ma - 1) * 100).toFixed(1).padStart(5)}% | switched ${String(switched).padStart(3)} (better ${better}, worse ${worse})${top ? ` to ${top}` : ""}${skipped ? ` | skipped ${skipped}` : ""}`);
}
if (all.length > 1) {
  const rel = all.map((d) => d.b / d.auto).filter(Number.isFinite);
  const gm = Math.exp(meanOf(rel.map(Math.log)));
  console.log(`\nAcross ${all.length} datasets: B / auto geometric mean ${gm.toFixed(4)} (${((gm - 1) * 100).toFixed(2)}%); B better on ${rel.filter((x) => x < 0.999).length}, worse on ${rel.filter((x) => x > 1.001).length}. Tolerance ${TOL}.`);
}
