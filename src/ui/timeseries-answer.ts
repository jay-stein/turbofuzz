/**
 * Time Series, Forecast tab: the line under the decision card. It says the forecast in words, the typical miss, and
 * whether the series holds a steady level (stationarity), with the tests one click away. The choice of model, and how
 * it did on backtests and on unseen data, is the decision card above it (timeseries-pick). Pure HTML builders; the
 * page fills the numbers.
 */

import type { Stationarity, TsSnapshot } from "../data/timeseries/engine.js";
import { escapeHtml } from "./timeseries-findings.js";
import { metricText } from "./timeseries-metrics.js";
import { unitsOf } from "./timeseries-pick.js";

/**
 * The typical miss in the series' own terms, beside the ratio: MAE in units and WAPE as a share of the total, named. Finance signs
 * off in dollars, not in a multiple of a yardstick. HTML, for How it was checked.
 */
export function missLine(mae: number, wape: number, s: TsSnapshot): string {
  if (!Number.isFinite(mae)) return "";
  const share = Number.isFinite(wape) ? `, <b>${(wape * 100).toFixed(wape < 0.1 ? 1 : 0)}%</b> of the total <abbr title="Weighted absolute percentage error: total absolute error over total actuals">(WAPE)</abbr>` : "";
  return `<div class="ts-miss">On earlier stretches of this series it missed by <b>${metricText("mae", mae)}</b> ${s.cfg.agg === "count" ? "rows " : ""}per ${s.A.g.noun} on average${s.cfg.agg === "count" ? "" : `, ${unitsOf(s)}`} <abbr title="Mean absolute error, in the series' own units">(MAE)</abbr>${share}. <button type="button" class="ts-link" data-miss-metric="1" title="Change which measure ranks the models">Judge by another measure</button></div>`;
}

/**
 * Whether the series holds a steady level, from the differences it needs (as AutoARIMA's rules choose them): none; only the
 * seasonal one; a trend the level follows; or a level that wanders. A strong season alone fails the level test on the raw
 * series, so the seasonal difference is taken first and the verdict follows what is left.
 */
export function statCase(st: Stationarity): "steady" | "seasonal" | "trend" | "wanders" {
  if (st.d === 0) return st.D > 0 ? "seasonal" : "steady";
  return st.D === 0 && st.trendStationary ? "trend" : "wanders";
}
export function statWord(st: Stationarity): { word: string; line: string; cls: "good" | "weaker" | "poor" } {
  switch (statCase(st)) {
    case "steady": return { word: "Stationary", line: "steady level, no drift", cls: "good" };
    case "seasonal": return { word: "Stationary once de-seasoned", line: "steady after the season is removed", cls: "good" };
    case "trend": return { word: "Trend-stationary", line: "steady around a trend", cls: "weaker" };
    default: return { word: "Not stationary", line: "the level wanders", cls: "poor" };
  }
}

/** The tests behind the stationarity chip, for analysts: KPSS level and trend against their 5% limits, and the differences taken. HTML. */
export function statMoreHtml(st: Stationarity, noun: string, nouns: string): string {
  const pass = (x: number, c: number): string => (x <= c ? `under the 5% limit of ${c.toFixed(3)}: <b>passes</b>` : `over the 5% limit of ${c.toFixed(3)}: <b>fails</b>`);
  const diffs = st.d === 0 ? "none" : st.d === 1 ? `one (each ${noun} minus the one before)` : `${st.d}`;
  const c = statCase(st);
  const meaning = c === "steady" ? "The level holds steady, so models that assume a steady mean can use the series as it is."
    : c === "seasonal" ? `Once the repeating season is taken out (each ${noun} minus the same ${noun} a season before), the level is steady: no further differencing is needed. The raw tests below fail because of the season itself, which is expected.`
    : c === "trend" ? "A trend plus noise, not a random walk: differencing handles it, and so does a model with a trend term (smoothing, regression). Neither is wrong."
    : `The level wanders${st.D > 0 ? " even after the season is removed" : ""}: shocks persist rather than fade, so the forecast range widens quickly with the horizon. AutoARIMA differences it; the smoothing models carry the drift as a trend.`;
  return `<div class="ts-ac-statmore"><p>${meaning}</p><dl>
    <div><dt>Seasonal differences <small>(D, season of ${st.m} ${st.m === 1 ? noun : nouns})</small></dt><dd>${st.D === 0 ? "none" : st.D}${st.m > 1 ? ` · season strength <span class="ts-mono">${st.strength.toFixed(2)}</span>, one is taken above 0.64` : ""}</dd></div>
    <div><dt>Then, differences to a steady level <small>(d, KPSS at 5% after any seasonal difference)</small></dt><dd>${diffs}</dd></div>
    <div><dt>KPSS on the raw series, level <small>(H₀: steady level)</small></dt><dd><span class="ts-mono">${st.kpss.toFixed(3)}</span>, ${pass(st.kpss, st.critical)}</dd></div>
    <div><dt>KPSS on the raw series, around a trend <small>(H₀: steady around a straight line)</small></dt><dd><span class="ts-mono">${st.trendKpss.toFixed(3)}</span>, ${pass(st.trendKpss, st.trendCritical)}</dd></div>
  </dl><p class="ts-ac-foot">KPSS (Kwiatkowski–Phillips–Schmidt–Shin) tests the null of stationarity, so a large statistic is evidence against it. Same tests and rules as R's forecast::ndiffs and nsdiffs (fpp3 9.1).</p></div>`;
}

/** How the model did on unseen data, from its backtest and unseen errors over the benchmark's. */
export type HoldLevel = "good" | "weaker" | "poor" | "untested";

/**
 * Good: it kept at least half of its edge over the benchmark on unseen data (or did better there). Weaker: it kept
 * some. Poor: none, or it had no edge to begin with. Untested: there was too little history to hold a stretch back.
 */
export function holdLevel(seen: number, held: number | null): HoldLevel {
  if (held === null || !Number.isFinite(held)) return "untested";
  if (!(seen < 1) || held >= 1) return "poor";
  return 1 - held >= (1 - seen) / 2 ? "good" : "weaker";
}

export type AnswerData = {
  /** One period ("month") and several ("months"). */
  noun: string; nouns: string; H: number;
  avg: string; lo: string; hi: string;
  /** The typical miss in the series' units, and as a share of the total when there is one. */
  miss: string; missPct: string;
  /** The stationarity tests, and whether their detail is open. */
  stat: Stationarity | null; statOpen: boolean;
};

/** The average forecast and 80% band over the first H steps, and the steps of the peak and the low. */
export function summarise(F: ArrayLike<number>, lo80: ArrayLike<number>, hi80: ArrayLike<number>, H: number): { avg: number; lo: number; hi: number; pk: number; lw: number } {
  let sum = 0, lo = 0, hi = 0, pk = 0, lw = 0;
  for (let h = 0; h < H; h++) { sum += F[h]!; lo += lo80[h]!; hi += hi80[h]!; if (F[h]! > F[pk]!) pk = h; if (F[h]! < F[lw]!) lw = h; }
  return { avg: sum / H, lo: lo / H, hi: hi / H, pk, lw };
}

/** The forecast in one line, the typical miss, the series' stationarity, and the export. HTML. */
export function forecastLineHtml(d: AnswerData): string {
  const span = `${d.H} ${d.H === 1 ? d.noun : d.nouns}`;
  const stat = d.stat ? ((w) => `<span class="ts-ac-stat ${w.cls}" title="Whether the series keeps a steady level over time (KPSS test, 5% level). A property of the series, not of the model.">Series: <b>${w.word}</b>, ${w.line} · <button type="button" class="ts-link" data-ac="stat" aria-expanded="${d.statOpen}">${d.statOpen ? "Hide the tests ▴" : "The tests ▾"}</button></span>`)(statWord(d.stat)) : "";
  return `<div class="ts-ac-line">
    <div class="ts-ac-text">
      <p class="ts-ac-h"><span class="ts-ac-kick">The forecast</span> About <span class="ts-mono">${d.avg}</span> a ${escapeHtml(d.noun)} over the next ${escapeHtml(span)}, most likely between <span class="ts-mono">${d.lo}</span> and <span class="ts-mono">${d.hi}</span></p>
      <p class="ts-ac-sub"><span class="ts-ac-miss" title="The average size of its misses in the backtests (MAE)${d.missPct ? ", and that as a share of the total (WAPE)" : ""}">Typical miss so far: <b class="ts-mono">±${d.miss}</b> a ${escapeHtml(d.noun)}${d.missPct ? ` (${d.missPct})` : ""}</span>${stat ? ` · ${stat}` : ""}</p>
    </div>
    <div class="ts-ac-acts">
      <button type="button" class="ts-ac-primary" data-ac="export">Export this forecast</button>
      <button type="button" class="ts-ghost" data-ac="months">See the ${escapeHtml(span)}</button>
    </div>
  </div>${d.stat && d.statOpen ? statMoreHtml(d.stat, d.noun, d.nouns) : ""}`;
}
