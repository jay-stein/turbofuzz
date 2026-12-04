/**
 * Time Series: how complex each model is and what it fitted, for the hover card on the model
 * list (and the accuracy-vs-simplicity plot). Complexity is a tier by how hard a model is to
 * explain and check, not a parameter count: Seasonal average fits twelve means yet is the
 * easiest idea on the page, and ARIMA fits few values yet is the hardest to read. The count
 * is shown beside it, as AIC counts it (smoothing parameters plus starting values, fpp3 8.6).
 * Pure: plain text, the caller escapes it.
 */

import type { ArimaResult } from "../data/timeseries/arima-run.js";
import { MODEL_INFO, type ModelKey, type ModelSummary } from "../data/timeseries/models.js";

export const TIERS = ["Benchmark", "Light smoothing", "Full smoothing", "Combination", "ARIMA", "With drivers", "Blend"] as const;
/** The same, for a narrow plot. */
export const TIER_SHORT = ["Bench.", "Light", "Full", "Comb.", "ARIMA", "Drivers", "Blend"] as const;
const TIER_OF: Record<ModelKey, number> = { sn: 0, naive: 0, mean: 0, drift: 0, clim: 0, ses: 1, theta: 1, croston: 1, sba: 1, tsb: 1, imapa: 1, hw: 2, ets: 2, comb: 3, reg: 5, ens: 6 };
export const tierOf = (k: ModelKey | "arima"): number => (k === "arima" ? 4 : TIER_OF[k]);

/** One fitted value: its name, its value, and what it means in plain words. */
export type ParamRow = [label: string, value: string, meaning: string];
/** count reads after "Fits": "about 17 values", "nothing", "12 means, nothing to tune". */
export interface ParamCard { tier: string; count: string; rows: ParamRow[]; note: string }

/** What the model needs, to count values: the season length and whether the smoothing models carry it themselves. */
export interface ParamContext { m: number; seasonal: boolean; fmt: (v: number) => string }

const f2 = (v: number | undefined): string => (v === undefined || !Number.isFinite(v) ? "–" : v.toFixed(2));
const SMOOTH = {
  alpha: "how fast the level follows new data: near 0 slow, near 1 almost the last value",
  beta: "how fast the trend changes",
  gamma: "how fast the season pattern changes",
  phi: "how fast the trend fades: 1 never, lower sooner",
};
const ETS_WORD = { error: { A: "additive", M: "multiplicative" }, trend: { N: "no", A: "straight", Ad: "damped" }, season: { N: "no", A: "fixed-size", M: "growing" } } as const;

const startsNote = (trend: boolean, season: boolean): string => `Plus a starting level${trend && season ? ", trend and season" : trend ? " and trend" : season ? " and season" : ""}.`;
/** What an ARIMA term weighs, from its name (ar1, ma2, sar1, sma1). */
function arimaMeaning(name: string): string {
  const x = /^(s?)(ar|ma)(\d+)$/.exec(name);
  if (!x) return name === "drift" ? "the average change per period" : name === "intercept" || name === "mean" ? "the level the series settles around" : "";
  const back = `${x[3]} ${x[1] ? "cycle" : "period"}${x[3] === "1" ? "" : "s"} back`;
  return x[2] === "ar" ? `weight on the value ${back}` : `weight on the miss ${back}`;
}
/** Values a smoothing model fits: its weights and its starting level, trend and season. */
function etsCount(trend: string, season: string, m: number, seasonOwn: boolean): number {
  const t = trend !== "N", s = season !== "N" && seasonOwn && m > 1;
  return 2 + (t ? 2 : 0) + (trend === "Ad" ? 1 : 0) + (s ? m : 0);
}
function countOf(k: ModelKey, S: Record<ModelKey, ModelSummary>, c: ParamContext): number {
  const s = S[k];
  switch (k) {
    case "sn": case "naive": return 0;
    case "mean": case "drift": return 1;
    case "clim": return s.clim?.m ?? c.m;
    case "ses": return 2;
    case "theta": return 3;
    case "croston": case "sba": return 3;
    case "tsb": return 4;
    case "imapa": return 3;
    case "hw": return etsCount("Ad", c.seasonal ? "A" : "N", c.m, true);
    case "ets": { const [, t = "N", se = "N"] = (s.ets?.spec ?? "A,N,N").split(","); return etsCount(t, se, c.m, !s.ets?.adjusted); }
    case "reg": return s.reg ? 2 + s.reg.K + 2 * (s.reg.Ky + s.reg.Kw + s.reg.Kd) + s.reg.drivers.length : 2;
    case "comb": return countOf("ets", S, c) + countOf("theta", S, c) + countOf("hw", S, c);
    case "ens": return countOf("ets", S, c) + countOf("theta", S, c) + countOf("reg", S, c);
  }
}

/** The card for one of the page's own models. */
export function paramCard(k: ModelKey, S: Record<ModelKey, ModelSummary>, c: ParamContext): ParamCard {
  const s = S[k], n = countOf(k, S, c), rows: ParamRow[] = [];
  let note = "";
  switch (k) {
    case "sn": rows.push(["Copies", `one cycle back (${c.m} periods)`, "nothing is fitted"]); break;
    case "naive": rows.push(["Last value", s.bench ? c.fmt(s.bench.level) : "–", "repeated for every future period"]); break;
    case "mean": rows.push(["Average", s.bench ? c.fmt(s.bench.level) : "–", "of the whole history, repeated"]); break;
    case "drift": rows.push(["Last value", s.bench ? c.fmt(s.bench.level) : "–", "where the line starts"], ["Change per period", s.bench?.slope !== undefined ? c.fmt(s.bench.slope) : "–", "the average step from the first value to the last"]); break;
    case "clim": rows.push(["Means", `${s.clim?.m ?? c.m}, one per point in the cycle`, "each is the average of that point in every earlier cycle"]); note = "It fits many values but has nothing to tune, so it counts as a benchmark."; break;
    case "ses": rows.push(["α (alpha)", f2(s.bench?.alpha), SMOOTH.alpha], ["Level now", s.bench ? c.fmt(s.bench.level) : "–", "the flat forecast"]); break;
    case "theta": if (s.theta) rows.push(["α (alpha)", f2(s.theta.alpha), SMOOTH.alpha], ["Long-run slope", c.fmt(s.theta.b0), "half of it is added each period"], ["Season", s.theta.seasonal ? "taken out first, put back after" : "none", "a fixed pattern, not fitted by the smoothing"]); break;
    case "hw": { const [a, b, g, p] = s.hw?.params ?? []; rows.push(["α (alpha)", f2(a), SMOOTH.alpha], ["β (beta)", f2(b), SMOOTH.beta]); if (c.seasonal) rows.push(["γ (gamma)", f2(g), SMOOTH.gamma]); rows.push(["φ (phi)", f2(p), SMOOTH.phi]); note = startsNote(true, c.seasonal); break; }
    case "ets": {
      if (!s.ets) break;
      const [e = "A", t = "N", se = "N"] = s.ets.spec.split(",");
      const w = (o: Record<string, string>, x: string): string => o[x] ?? x;
      rows.push(["Form", `ETS(${s.ets.spec})`, `${w(ETS_WORD.error, e)} error, ${w(ETS_WORD.trend, t)} trend, ${w(ETS_WORD.season, se)} season; picked from ${s.ets.tried} forms by AICc`], ["α (alpha)", f2(s.ets.alpha), SMOOTH.alpha]);
      if (t !== "N") rows.push(["β (beta)", f2(s.ets.beta), SMOOTH.beta]);
      if (se !== "N") rows.push(["γ (gamma)", f2(s.ets.gamma), SMOOTH.gamma]);
      if (t === "Ad") rows.push(["φ (phi)", f2(s.ets.phi), SMOOTH.phi]);
      if (Number.isFinite(s.ets.aicc)) rows.push(["AICc", s.ets.aicc.toFixed(1), "fit penalised for size: lower is better, only within one series"]);
      note = s.ets.adjusted && se !== "N" ? "The season is taken out before smoothing, so its values are not counted here." : startsNote(t !== "N", se !== "N");
      break;
    }
    case "reg":
      if (!s.reg) break;
      rows.push(["Trend bends", String(s.reg.K), "places where the trend can change slope"]);
      for (const [lab, v] of [["Yearly waves", s.reg.Ky], ["Weekly waves", s.reg.Kw], ["Daily waves", s.reg.Kd]] as const) if (v > 0) rows.push([lab, `${v} pairs`, "sine and cosine pairs that draw the season"]);
      if (s.reg.logY) rows.push(["Log scale", "yes", "fitted on the log, so effects are in percent"]);
      for (const d of s.reg.drivers) rows.push([`β ${d.col}${d.log ? " (log)" : ""}`, f2(d.beta), d.log || s.reg.logY ? "change in the forecast for a change in this column" : `change in the forecast for each +1 in ${d.col}`]);
      break;
    case "comb": rows.push(["Members", "Best smoothing, Steady trend, Smooth and damp", "their forecasts averaged, a third each"]); note = "It fits nothing of its own: the count is its members' together."; break;
    case "ens": rows.push(["Members", "Best smoothing, Steady trend, Trend, seasons and drivers", "their forecasts averaged, a third each"]); note = "It fits nothing of its own: the count is its members' together."; break;
    case "croston": case "sba": case "tsb": case "imapa": rows.push(["Method", MODEL_INFO[k].meth, "a rate for demand that comes now and then"]); break;
  }
  return { tier: TIERS[tierOf(k)], count: k === "comb" || k === "ens" ? `about ${n} values, none of its own` : n === 0 ? "nothing" : k === "clim" ? `${n} means, nothing to tune` : `about ${n} value${n === 1 ? "" : "s"}`, rows, note };
}

/** The card for an AutoARIMA or DV-ARIMA result. */
export function arimaCard(r: Extract<ArimaResult, { ok: true }>): ParamCard {
  const rows: ParamRow[] = [["Form", r.label, "p, d, q: past values, differences, past errors; the bracket is the same for the season"]];
  for (const co of r.coefs) rows.push([co.name, `${f2(co.value)}${co.se !== null && Number.isFinite(co.se) ? ` ± ${f2(co.se)}` : ""}`, arimaMeaning(co.name)]);
  rows.push(["AICc", r.aicc.toFixed(1), "fit penalised for size: lower is better, only within one series"]);
  return { tier: TIERS[4], count: `${r.k} value${r.k === 1 ? "" : "s"}`, rows, note: "Each estimate shows ± its standard error. Few values, but each is hard to read on its own." };
}
