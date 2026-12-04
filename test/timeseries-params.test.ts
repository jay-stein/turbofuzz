import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTable } from "../src/data/timeseries/base.js";
import { defaultConfig, TsEngine } from "../src/data/timeseries/engine.js";
import { scorecardRows } from "../src/ui/timeseries-export.js";
import { paramCard, tierOf, TIERS } from "../src/ui/timeseries-params.js";
import { simplerAlternative } from "../src/ui/timeseries-pick.js";

function run() {
  const n = 144;
  const times = Float64Array.from({ length: n }, (_, i) => Date.UTC(1949, i, 1));
  const v = Float64Array.from({ length: n }, (_, i) => (100 + 2 * i) * (1 + 0.2 * Math.sin((2 * Math.PI * i) / 12)) + 5 * Math.sin(i * 1.3));
  const e = new TsEngine(buildTable({ times, cols: { sales: v }, flags: {}, groups: ["all"], rowGroup: new Uint16Array(n), groupCol: null, dateCol: "month", dropped: 0 })!);
  const s = e.compute({ ...defaultConfig(e.info()), grain: "month", horizon: 12 }, "forecast", {});
  if ("error" in s.models) throw new Error(s.models.error);
  return s;
}
const ctx = (m: number) => ({ m, seasonal: true, fmt: (x: number) => x.toFixed(1) });

test("complexity tiers run from benchmarks to the blend, with ARIMA between the combination and drivers", () => {
  assert.equal(TIERS.length, 7);
  assert.equal(TIERS[tierOf("clim")], "Benchmark");
  assert.equal(TIERS[tierOf("theta")], "Light smoothing");
  assert.equal(TIERS[tierOf("ets")], "Full smoothing");
  assert.ok(tierOf("comb") < tierOf("arima") && tierOf("arima") < tierOf("reg") && tierOf("reg") < tierOf("ens"));
});

test("each model's card counts what it fits and names every fitted value", () => {
  const s = run(), M = s.models as Exclude<typeof s.models, { error: string }>;
  const S = M.models, c = ctx(M.m);
  assert.equal(paramCard("naive", S, c).count, "nothing");
  assert.equal(paramCard("clim", S, c).count, "12 means, nothing to tune");
  assert.equal(paramCard("ses", S, c).count, "about 2 values");
  // Smooth and damp: four weights, a starting level and trend, and eleven free starting season values.
  assert.equal(paramCard("hw", S, c).count, "about 17 values");
  const ets = paramCard("ets", S, c);
  assert.match(ets.rows[0]![1], /^ETS\((A|M),(N|A|Ad),(N|A|M)\)$/);
  assert.ok(ets.rows.some(([l]) => l === "α (alpha)"));
  // The combination fits nothing itself: its count is its members' together.
  const sum = ["ets", "theta", "hw"].map((k) => Number(/\d+/.exec(paramCard(k as "ets", S, c).count)![0])).reduce((a, b) => a + b, 0);
  assert.equal(paramCard("comb", S, c).count, `about ${sum} values, none of its own`);
  // Benchmarks carry their fitted values now, so the card and the export can show them.
  assert.ok(Number.isFinite(S.ses.bench?.alpha) && S.ses.bench!.alpha! > 0 && S.ses.bench!.alpha! <= 1);
  assert.equal(S.naive.bench?.level, s.A.yModel[M.T - 1], "Repeat last value holds the last value of the history");
  assert.notEqual(paramCard("drift", S, c).rows[1]![1], "–");
});

test("Auto records which rival it weighed and which test settled it, for the plain why sentence", () => {
  const s = run(), M = s.models as Exclude<typeof s.models, { error: string }>;
  assert.equal(M.autoPolicy, "combination");
  for (const a of Object.values(M.auto)) {
    assert.ok(a.stop, "every measure says what settled it");
    if (a.stop === "won") assert.equal(a.pick, a.rival);
    else assert.equal(a.pick, "comb");
    if (a.stop !== "none" && a.stop !== "short") assert.ok(a.rival && a.rival !== "comb");
  }
});

test("a simpler model about as good as Auto's pick is named only when it is simpler, close and no worse on the lockbox", () => {
  const s = run(), M = s.models as Exclude<typeof s.models, { error: string }>;
  const pick = M.auto.mase.pick, alt = simplerAlternative(M, "mase", pick);
  if (alt) {
    assert.ok(tierOf(alt.key) < tierOf(pick), "simpler tier");
    assert.ok(M.models[alt.key].metrics.mase <= M.models[pick].metrics.mase * 1.05, "within 5% on the selection folds");
    if (M.lockbox) assert.ok(M.models[alt.key].lock!.mase <= M.models[pick].lock!.mase, "no worse on the lockbox");
  }
  // Nothing is simpler than a benchmark.
  assert.equal(simplerAlternative(M, "mase", "naive"), null);
});

test("the scorecard export no longer gives every simple model the Blend's description", () => {
  const s = run(), iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const sc = scorecardRows(s, "mase", "comb", iso), col = sc[0]!.indexOf("parameters");
  const of = (name: string) => sc.find((r) => r[0] === name)?.[col];
  assert.equal(of("Combination"), "mean of best smoothing, steady trend and smooth and damp");
  assert.match(of("Drift") ?? "", /^last_value=[\d.-]+ slope_per_period=[\d.-]+$/);
});
