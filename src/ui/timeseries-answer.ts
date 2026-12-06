/**
 * Time Series, Forecast tab: the answer card above the chart. It says the forecast in words, the typical miss, and whether
 * the model works on data it has never seen: its error on the backtests the choice was made on, against its error on the
 * held-back stretch (the lockbox), both as a multiple of the benchmark's. A model that was good on the first and poor on the
 * second has learned the past's quirks (overfitting). Pure HTML builders; the page fills the numbers.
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

/** The tests behind the stationarity tile, for analysts: KPSS level and trend against their 5% limits, and the differences taken. HTML. */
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

/** How the model did on new data, from its backtest and held-back errors over the benchmark's. */
export type HoldLevel = "good" | "weaker" | "poor" | "untested";

/**
 * Good: it kept at least half of its edge over the benchmark on the held-back stretch (or did better there). Weaker: it kept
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
  peak: { v: string; when: string }; low: { v: string; when: string };
  /** The typical miss in the series' units, and as a share of the total when there is one. */
  miss: string; missPct: string;
  model: string; mono: boolean; who: string;
  /** The benchmark in words: "repeat the same month from last year". */
  bench: string; benchName: string;
  seen: number; held: number | null; folds: number; measure: string;
  /** The stationarity tests, and whether their detail is open. */
  stat: Stationarity | null; statOpen: boolean;
};

/** The average forecast and 80% band over the first H steps, and the steps of the peak and the low. */
export function summarise(F: ArrayLike<number>, lo80: ArrayLike<number>, hi80: ArrayLike<number>, H: number): { avg: number; lo: number; hi: number; pk: number; lw: number } {
  let sum = 0, lo = 0, hi = 0, pk = 0, lw = 0;
  for (let h = 0; h < H; h++) { sum += F[h]!; lo += lo80[h]!; hi += hi80[h]!; if (F[h]! > F[pk]!) pk = h; if (F[h]! < F[lw]!) lw = h; }
  return { avg: sum / H, lo: lo / H, hi: hi / H, pk, lw };
}

const LEVEL_WORD: Record<HoldLevel, string> = { good: "Good on new data", weaker: "Weaker on new data", poor: "Poor on new data", untested: "Not tested on new data" };

/** "40% better" or "8% worse" than the benchmark. */
function vsBench(r: number): string {
  const p = Math.round(Math.abs(1 - r) * 100);
  return p === 0 ? "as good as the benchmark" : `${p}% ${r < 1 ? "better" : "worse"} than the benchmark`;
}

/** One bar against the benchmark line; widths are set by the page (data-w) since style attributes are blocked. */
function bar(label: string, sub: string, r: number, max: number, cls: string, word: string, title: string): string {
  return `<div class="ts-ac-lab" title="${escapeHtml(title)}"><b>${label}</b><small>${sub}</small></div>`
    + `<div class="ts-ac-track"><span class="ts-ac-bench" data-l="${(100 / max).toFixed(2)}"></span><span class="ts-ac-bar ${cls}" data-w="${((Math.min(r, max) / max) * 100).toFixed(2)}"></span><span class="ts-ac-val ${cls}">${r.toFixed(2)}×${word ? ` · ${word}` : ""}</span></div>`;
}

/** The card: the forecast and its buttons, the model and the benchmark, then "Does it work on new data?". HTML. */
export function answerCardHtml(d: AnswerData): string {
  const lv = holdLevel(d.seen, d.held), span = `${d.H} ${d.H === 1 ? d.noun : d.nouns}`;
  const max = Math.max(1.5, d.seen * 1.15, (d.held ?? 0) * 1.15);
  const seenWord = d.seen < 1 ? "Good" : "No better";
  const heldWord = lv === "good" ? "Good" : lv === "weaker" ? "Weaker" : lv === "poor" ? "Poor" : "";
  const bars = bar("Data it has seen", `${d.folds} earlier stretches of ${span}`, d.seen, max, d.seen < 1 ? "good" : "poor", seenWord, "Backtests: forecasts of earlier stretches of your history, each scored against what happened. Models are ranked and Auto picks on these.")
    + (d.held === null ? "" : bar("New data", `the latest ${span}, kept hidden`, d.held, max, lv === "good" ? "good" : lv === "weaker" ? "weaker" : "poor", heldWord, "The held-back stretch: kept aside while the models were scored and picked, then used once as a fair test."));
  const headline = lv === "untested" ? `${d.seen < 1 ? "Good" : "No better than the benchmark"} on data it has seen; not tested on new data.`
    : d.seen >= 1 ? "No better than the benchmark, even on data it has seen."
    : `Good on data it has seen, ${lv === "good" ? "and on new data" : lv === "weaker" ? "weaker on new data" : "poor on new data"}.`;
  const detail = lv === "untested" ? `${vsBench(d.seen).replace(/^./, (c) => c.toUpperCase())} on the past. There is too little history to keep a stretch hidden as a test.`
    : `${vsBench(d.seen).replace(/^./, (c) => c.toUpperCase())} on the past, ${vsBench(d.held!).replace(" than the benchmark", "")} on the ${span} it never saw.`;
  const means = lv === "good" ? `<p>It kept its edge on data it had never seen, so its past error is a fair guide to the future.</p>`
    : lv === "weaker" ? `<p>It kept some of its edge. Part of it may come from learning the past's quirks rather than the real pattern (<b>overfitting</b>).</p><p><b>So:</b> expect errors somewhere between the two bars.</p>`
    : lv === "poor" && d.seen < 1 ? `<p>It may have learned the past's quirks rather than the real pattern (<b>overfitting</b>).</p><p><b>So:</b> expect errors closer to the benchmark's. The benchmark would do about as well, and it is simpler.</p>`
    : lv === "poor" ? `<p>The simple benchmark is as good or better here: ${escapeHtml(d.bench)}.</p>`
    : `<p>Without a hidden stretch there is no fair test of new data, so treat the past error as optimistic.</p>`;
  const foot = lv === "untested" ? "" : `<p class="ts-ac-foot">Based on one hidden stretch, so ${lv === "good" ? "a good sign, not a guarantee" : "a warning sign, not proof"}. <button type="button" class="ts-link" data-ac="hood">See each stretch ↓</button></p>`;
  return `<div class="ts-ac-top">
    <div class="ts-ac-main">
      <span class="ts-ac-kick">The forecast</span>
      <h3 class="ts-ac-h">About <span class="ts-mono">${d.avg}</span> a ${escapeHtml(d.noun)} over the next ${escapeHtml(span)}, most likely between <span class="ts-mono">${d.lo}</span> and <span class="ts-mono">${d.hi}</span></h3>
      <div class="ts-ac-tiles">
        <div><small>Peak</small><b><span class="ts-mono">${d.peak.v}</span> <span>${escapeHtml(d.peak.when)}</span></b></div>
        <div><small>Low</small><b><span class="ts-mono">${d.low.v}</span> <span>${escapeHtml(d.low.when)}</span></b></div>
        <div title="The average size of its misses in the backtests (MAE)${d.missPct ? ", and that as a share of the total (WAPE)" : ""}"><small>Typical miss so far</small><b><span class="ts-mono">±${d.miss}</span> <span>a ${escapeHtml(d.noun)}${d.missPct ? ` (${d.missPct})` : ""}</span></b></div>
        ${d.stat ? ((w) => `<div class="ts-ac-stat ${w.cls}" title="Whether the series keeps a steady level over time (KPSS test, 5% level)"><small>Stationary?</small><b>${w.word}</b><span>${w.line} · <button type="button" class="ts-link" data-ac="stat" aria-expanded="${d.statOpen}">${d.statOpen ? "Hide the tests ▴" : "The tests ▾"}</button></span></div>`)(statWord(d.stat)) : ""}
      </div>
      ${d.stat && d.statOpen ? statMoreHtml(d.stat, d.noun, d.nouns) : ""}
      <div class="ts-ac-acts">
        <button type="button" class="ts-ac-primary" data-ac="export">Export this forecast</button>
        <button type="button" class="ts-ghost" data-ac="months">See the ${escapeHtml(span)}</button>
        <button type="button" class="ts-ghost" data-ac="compare">Compare models ↓</button>
      </div>
    </div>
    <aside class="ts-ac-side">
      <div><small>Model</small><br><b${d.mono ? ' class="ts-mono"' : ""}>${escapeHtml(d.model)}</b>, ${escapeHtml(d.who)} · <button type="button" class="ts-link" data-ac="why">why ↓</button></div>
      <p class="ts-ac-bench-note"><b>The benchmark</b> is the simplest sensible forecast: <i>${escapeHtml(d.bench)}</i> (${escapeHtml(d.benchName)}). Every model is scored against it on ${escapeHtml(d.measure)}: <span class="ts-mono">0.60×</span> means 40% less error than the benchmark, <span class="ts-mono">1.00×</span> means no better.</p>
    </aside>
  </div>
  <div class="ts-ac-hold" data-level="${lv}">
    <div class="ts-ac-hold-main">
      <div class="ts-ac-hold-head"><h3>Does it work on new data?</h3><span class="ts-ac-scale">${(["good", "weaker", "poor"] as const).map((k) => `<span${k === lv ? ` class="on ${k}"` : ""}>${LEVEL_WORD[k]}</span>`).join("")}</span></div>
      <div class="ts-ac-bars" role="img" aria-label="Error against the benchmark: ${d.seen.toFixed(2)} times on data it has seen${d.held === null ? "" : `, ${d.held.toFixed(2)} times on new data`}">${bars}
        <div></div><div class="ts-ac-axis"><span>← less error</span><b data-l="${(100 / max).toFixed(2)}">benchmark 1.00×</b></div>
      </div>
      <p class="ts-ac-sum"><b>${headline}</b> ${escapeHtml(detail)}</p>
    </div>
    <div class="ts-ac-means"><b>What this means</b>${means}${foot}</div>
  </div>`;
}

/** Sets the bar widths and the benchmark line from data-w and data-l (style attributes are blocked by the page's policy). */
export function sizeAnswerBars(box: HTMLElement): void {
  for (const el of box.querySelectorAll<HTMLElement>("[data-w]")) el.style.width = `${el.dataset.w}%`;
  for (const el of box.querySelectorAll<HTMLElement>("[data-l]")) el.style.left = `${el.dataset.l}%`;
}
