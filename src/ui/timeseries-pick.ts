/**
 * Time Series, Forecast tab: the parts that help someone choose between the most accurate model and one that is
 * simple and good enough. The accuracy-vs-simplicity scatter and the panel beside it, the one-sentence reason Auto
 * kept its model, the explainer of the chosen error measure, and the corner card for searches running in the
 * background. Pure: HTML and SVG strings from results the page already holds; the page wires them up.
 */

import type { ArimaProgress } from "../data/timeseries/arima-run.js";
import type { TsSnapshot } from "../data/timeseries/engine.js";
import { MODEL_INFO, type MetricKey, type ModelKey, type ModelRun } from "../data/timeseries/models.js";
import type { Verdict } from "../data/timeseries/verdict.js";
import { escapeHtml, measureWord } from "./timeseries-findings.js";
import { METRIC_INFO, metricText } from "./timeseries-metrics.js";
import { tierOf, TIER_SHORT, TIERS } from "./timeseries-params.js";

/**
 * The two ARIMA runs the page can hold for a series: "arima" is AutoARIMA (the textbook search, always kept, or the
 * run you started by hand), "dv" is DV-ARIMA, which runs by itself in the background once AutoARIMA has finished.
 */
export type ArSlot = "arima" | "dv";
export const isArSlot = (x: string | undefined): x is ArSlot => x === "arima" || x === "dv";

/** One model as the list, the scatter and the side panel show it. ratio and held are against repeating the last cycle. */
export type Cand = { id: string; key: ModelKey | null; name: string; plain: string; ratio: number; held: number | null; simple: boolean; arima: boolean; tag: string; verdict: Verdict | null };

/**
 * The best simple model: the simple one with the least error that beats repeating the last cycle, never that
 * yardstick itself (1.00× by definition, so no choice). Null when no simple model beats it. list is lowest error first.
 */
export const bestSimple = (list: Cand[]): Cand | null => list.find((c) => c.simple && c.id !== "sn" && c.ratio < 1) ?? null;

/** Units named by their column, never a bare word lifted from its name ("LBS"). HTML. */
export function unitsOf(s: TsSnapshot): string { return s.cfg.agg === "count" ? "in rows" : `in the units of “${measureWord(s)}”`; }

/** MAPE and sMAPE divide by the actual value: say so when this series has zeros or values close to zero, where they mislead. */
export function percentErrorCaution(metric: MetricKey, y: ArrayLike<number>): string {
  if (metric !== "mape" && metric !== "smape") return "";
  let sum = 0, n = 0, zeros = 0, tiny = 0;
  for (let t = 0; t < y.length; t++) if (Number.isFinite(y[t])) { sum += Math.abs(y[t]!); n++; }
  if (n === 0) return "";
  const mean = sum / n;
  for (let t = 0; t < y.length; t++) {
    if (!Number.isFinite(y[t])) continue;
    if (y[t] === 0) zeros++; else if (Math.abs(y[t]!) < 0.05 * mean) tiny++;
  }
  if (zeros === 0 && tiny === 0) return "";
  const label = METRIC_INFO[metric].label;
  return zeros > 0
    ? `${zeros.toLocaleString()} period${zeros === 1 ? " is" : "s are"} zero, so ${label} skips or inflates ${zeros === 1 ? "it" : "them"}; trust WAPE or MASE instead`
    : `${tiny.toLocaleString()} value${tiny === 1 ? " is" : "s are"} near zero, where ${label} explodes; trust WAPE or MASE instead`;
}

/**
 * The strip under the toolbar: what the chosen measure is, what it says about the model on the chart in this
 * series' own numbers, and when a forecaster reaches for it. For people who have never met WAPE.
 */
/** Which measure to judge by: the question an analyst is answering, and the measure that answers it. */
const GUIDE: [MetricKey, string, string][] = [
  ["mase", "Not sure, or comparing several series", "Recommended. Scale-free, and safe with zeros."],
  ["mae", "You want the typical miss in the column's own units", "Easy to explain: “off by about 4 a month”."],
  ["rmse", "A few big misses cost far more than many small ones", "Stock-outs, capacity, staffing: squaring makes big misses dominate."],
  ["wape", "You report to the business as a share of total volume", "Sales and demand totals. Misleading when the totals are near zero."],
  ["mape", "Every value is well above zero and you need a % per period", "Or sMAPE. Both break near zero; MAPE punishes over-forecasts more."],
  ["bias", "You want to know whether forecasts run high or low", "A check, not a way to pick: a model can be unbiased and still miss a lot."],
];
/** The chooser at the head of the measure explainer: each row switches Judge by to its measure; risky ones on this series are flagged. HTML. */
export function metricGuideHtml(mk: MetricKey, y: ArrayLike<number>): string {
  let sum = 0, n = 0;
  for (let t = 0; t < y.length; t++) if (Number.isFinite(y[t])) { sum += y[t]!; n++; }
  const lowTotal = n > 0 && Math.abs(sum / n) < 1e-9;
  const rows = GUIDE.map(([k, q, note]) => {
    const warn = k === "mape" ? percentErrorCaution("mape", y) : k === "wape" && lowTotal ? "the series averages about zero" : "";
    return `<button type="button" class="ts-mg-row${k === mk ? " on" : ""}" data-pick-metric="${k}" aria-pressed="${k === mk}"><span class="ts-mg-q">${escapeHtml(q)}</span><b class="ts-mg-k">${METRIC_INFO[k].label}${k === "mase" ? ' <small>default</small>' : ""}</b><span class="ts-mg-n">${escapeHtml(note)}${warn ? ` <span class="ts-warn">Not advised here: ${escapeHtml(warn)}.</span>` : ""}</span></button>`;
  }).join("");
  return `<div class="ts-mg"><span class="ts-mx-k">Which measure should I judge by?</span><div class="ts-mg-list">${rows}</div><p class="ts-mg-foot">The measure ranks the models and picks the Auto model. Changing it never refits anything: every model is already scored on all of them.</p></div>`;
}

export function metricExpHtml(s: TsSnapshot, M: ModelRun, sel: ModelKey, mk: MetricKey, cycle: string): string {
  const info = METRIC_INFO[mk], m = M.models[sel], v = m.metrics[mk];
  const name = `<b>${escapeHtml(MODEL_INFO[sel].name)}</b>`, noun = s.A.g.noun, units = unitsOf(s);
  const what = s.cfg.agg === "count" ? "rows" : `“${measureWord(s)}”`;
  const p = (x: number): string => `${(Math.abs(x) * 100).toFixed(Math.abs(x) < 0.1 ? 1 : 0)}%`;
  let eg = "";
  if (v === v && Number.isFinite(v)) {
    switch (mk) {
      case "mase": eg = `${name} scores <b>${v.toFixed(2)}×</b>: ${Math.abs(Math.round((1 - v) * 100))}% ${v <= 1 ? "less" : "more"} error than repeating the last ${cycle}.`; break;
      case "mae": eg = `${name} misses by about <b>${metricText("mae", v)}</b> in a typical ${noun}, ${units}.`; break;
      case "rmse": eg = `${name}: <b>${metricText("rmse", v)}</b> ${units}, against an MAE of ${metricText("mae", m.metrics.mae)}. The further RMSE sits above MAE, the more a few big misses dominate.`; break;
      case "wape": eg = `${name}: <b>${p(v)}</b>. Its misses add up to ${p(v)} of the total ${what}.`; break;
      case "mape": case "smape": eg = `${name}: <b>${p(v)}</b>. A typical ${noun} is off by about ${p(v)} of its actual value.`; break;
      case "bias": eg = `${name}: <b>${metricText("bias", v)}</b>. Its forecasts run about ${p(v)} too ${v >= 0 ? "high" : "low"} overall.`; break;
    }
  }
  const caution = percentErrorCaution(mk, s.A.yModel.slice(0, s.A.modelN));
  return `<div><span class="ts-mx-k">What it is</span><b class="ts-mx-h">${info.label}: ${escapeHtml(info.short.toLowerCase())}</b><p>${escapeHtml(info.plain)}</p></div>`
    + `<div><span class="ts-mx-k">On this series</span><p>${eg || "Not available for this model."}</p></div>`
    + `<div><span class="ts-mx-k">When to use it</span><p>${escapeHtml(info.pick)}${caution ? ` <span class="ts-warn">${escapeHtml(caution)}.</span>` : ""} <button type="button" class="ts-link" data-measure-guide="1">Every measure, with its formula</button></p></div>`;
}

/** The Model select in the toolbar: Auto (naming its pick), then every model, lowest error first. value: the one shown. */
export function modelOptionsHtml(list: Cand[], autoName: string, value: string): string {
  const opt = (v: string, label: string): string => `<option value="${escapeHtml(v)}"${v === value ? " selected" : ""}>${escapeHtml(label)}</option>`;
  return opt("auto", `Auto (${autoName})`) + list.map((c) => opt(c.id, `${c.name}, ${c.ratio.toFixed(2)}×`)).join("");
}

/** Lockbox error relative to repeating the last cycle on the same fold, as the scatter and the model list show it. */
function heldRatio(M: ModelRun, k: ModelKey, mk: MetricKey): number {
  const at = (key: ModelKey): number => { const x = M.models[key].lock?.[mk] ?? NaN; return mk === "bias" ? Math.abs(x) : x; };
  const sn = at("sn"), v = at(k);
  return M.lockbox && Number.isFinite(v) && Number.isFinite(sn) && sn > 0 ? v / sn : NaN;
}

/**
 * A model in a simpler tier than the pick that is about as good: within 5% of its error on the selection folds and,
 * when there is a lockbox fold, no worse there. The page's own advice is to prefer the simpler model when scores are
 * this close; Auto does not apply it (tools/ts-eval/tiebreak.ts tests whether it should), so the page says so.
 */
export function simplerAlternative(M: ModelRun, mk: MetricKey, pick: ModelKey): { key: ModelKey; gap: number; heldBetter: boolean } | null {
  const sel = (k: ModelKey): number => { const v = M.models[k].metrics[mk]; return mk === "bias" ? Math.abs(v) : v; };
  const lock = (k: ModelKey): number => { const v = M.models[k].lock?.[mk] ?? NaN; return mk === "bias" ? Math.abs(v) : v; };
  const ok = M.shown.filter((k) => k !== "sn" && k !== pick && tierOf(k) < tierOf(pick) && Number.isFinite(sel(k)) && sel(k) <= sel(pick) * 1.05
    && (!M.lockbox || (Number.isFinite(lock(k)) && lock(k) <= lock(pick))));
  if (!ok.length) return null;
  const key = ok.sort((x, y) => tierOf(x) - tierOf(y) || sel(x) - sel(y))[0]!;
  return { key, gap: sel(key) / sel(pick) - 1, heldBetter: M.lockbox && lock(key) < lock(pick) };
}

/** One plain sentence: why the chart shows this model and not the lowest-error one. picked: chosen by hand. HTML. */
export function whyLineHtml(M: ModelRun, mk: MetricKey, picked: boolean): string {
  const a = M.auto[mk], nm = (k: ModelKey): string => `<b>${escapeHtml(MODEL_INFO[k].name)}</b>`;
  return picked ? `Picked by you. Auto would show ${nm(a.pick)}.` : whyAuto(M, mk, nm);
}
/** A simpler model about as good as Auto's pick, and how close, for its button under Other good choices; or null. */
export function simplerNote(M: ModelRun, mk: MetricKey): { key: ModelKey; text: string } | null {
  const alt = simplerAlternative(M, mk, M.auto[mk].pick);
  if (!alt) return null;
  const gap = alt.gap <= 0 ? `${Math.round(-alt.gap * 100)}% less error` : `within ${Math.max(1, Math.round(alt.gap * 100))}% of its error`;
  return { key: alt.key, text: `About as accurate as ${MODEL_INFO[M.auto[mk].pick].name} (${gap}${alt.heldBetter ? ", better on unseen data" : ""}) and simpler: a fair pick if you want simple (on benchmarks, about 2% less accurate on average)` };
}
function whyAuto(M: ModelRun, mk: MetricKey, nm: (k: ModelKey) => string): string {
  const a = M.auto[mk];
  if (M.autoPolicy !== "combination" || !a.stop) return escapeHtml(a.why.split(/(?<=\.)\s/)[0] ?? a.why);
  const size = (k: ModelKey): number => { const v = M.models[k].metrics[mk]; return mk === "bias" ? Math.abs(v) : v; };
  const r = a.rival, gain = r ? Math.round((1 - size(r) / size("comb")) * 100) : 0;
  const x = (v: number): string => (Number.isFinite(v) ? `${v.toFixed(2)}×` : "–");
  const kept = `so Auto kept ${nm("comb")}, the safe default (an average of three smoothing models, which rarely loses)`;
  let t: string;
  switch (a.stop) {
    case "none": t = `Auto starts from ${nm("comb")}, an average of three smoothing models, and no other model beat it in the backtests.`; break;
    case "short": t = `There is too little history to test any model, so Auto uses ${nm("comb")}, the safest default.`; break;
    case "nolock": t = `${nm(r!)} had ${gain}% less error in the backtests, but there are too few of them to keep a stretch back to confirm it, ${kept}.`; break;
    case "lock": t = `${nm(r!)} had ${gain}% less error in the backtests, but on unseen data it did worse (${x(heldRatio(M, r!, mk))} against ${x(heldRatio(M, "comb", mk))}), ${kept}.`; break;
    case "dm": t = `${nm(r!)} won in the backtests and on unseen data, but by too little to rule out luck (a significance test), ${kept}.`; break;
    case "won": t = `${nm(r!)} won in the backtests and on unseen data, and a significance test says the win is real, so it replaced ${nm("comb")}.`; break;
  }
  return t;
}

/** A five-pointed star centred on x, y: the best simple model's mark on the scatter. */
function starPath(x: number, y: number): string {
  let d = "";
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 3.8 : 9, a = (Math.PI / 5) * i - Math.PI / 2; d += `${i ? "L" : "M"}${(x + r * Math.cos(a)).toFixed(1)} ${(y + r * Math.sin(a)).toFixed(1)}`; }
  return `${d}Z`;
}

/**
 * The scatter at its real size W × H: every model as a dot, backtest error (up) against complexity tier (across),
 * a ring on a stalk for its error on unseen data (amber when worse there), a ring on the model on the chart, a diamond on the
 * lowest error, a star on the best simple model. list is lowest error first; shown is the id on the chart.
 */
export function pickSvg(list: Cand[], shown: Cand | null, W: number, H: number): string {
  const L = 62, R = 14, T = 14, B = 50;
  const best = list[0]!, simple = bestSimple(list);
  const vals = list.flatMap((c) => [c.ratio, c.held ?? NaN]).filter(Number.isFinite);
  // One wild model must not squash the rest: the scale stops at 1.6×, and anything above sits on the edge with its value.
  const top = Math.min(1.6, Math.max(1.1, ...vals) + 0.05), lo = Math.max(0, Math.floor((Math.min(...vals) - 0.05) * 10) / 10);
  const sy = (v: number): number => T + (H - T - B) * (1 - (Math.min(v, top) - lo) / (top - lo));
  const cw = (W - L - R) / TIERS.length;
  const tierOfC = (c: Cand): number => tierOf(c.arima ? "arima" : c.key!);
  const byTier = TIERS.map((_, t) => list.filter((c) => tierOfC(c) === t).sort((p, q) => p.ratio - q.ratio));
  const pts = list.map((c) => { const g = byTier[tierOfC(c)]!, i = g.indexOf(c), n = g.length; return { c, x: L + cw * tierOfC(c) + cw * (n === 1 ? 0.5 : 0.2 + (0.6 * i) / (n - 1)), y: sy(c.ratio), yh: c.held !== null && Number.isFinite(c.held) ? sy(c.held) : null }; });
  const short = W < 760;
  const x0 = (t: number): number => L + cw * t, bottom = H - B;
  // The plot on a tint so it stands out, the shown model's column, and the two corners: simple and within 10% of the
  // lowest error (where to aim), complex and no better than repeating the last cycle (where not to).
  let o = `<rect class="ts-pk-bg" x="${L}" y="${T}" width="${W - L - R}" height="${bottom - T}" rx="6"/>`;
  if (shown) o += `<rect class="ts-pk-shown-col" x="${x0(tierOfC(shown))}" y="${T}" width="${cw}" height="${bottom - T}"/>`;
  const goodY = sy(Math.min(top, best.ratio * 1.1)), simpleTiers = TIERS.indexOf("Combination");
  const hasGood = goodY < bottom - 4 && simpleTiers > 0;
  if (hasGood) o += `<rect class="ts-pk-good" x="${L}" y="${goodY}" width="${cw * simpleTiers}" height="${bottom - goodY}" rx="4"><title>Simple and good enough: a simple model within 10% of the lowest error</title></rect>`;
  const complexFrom = TIERS.indexOf("ARIMA");
  if (1 < top && complexFrom > 0) o += `<rect class="ts-pk-bad" x="${x0(complexFrom)}" y="${T}" width="${W - R - x0(complexFrom)}" height="${sy(1) - T}" rx="4"/><text class="ts-pk-zlab bad" x="${W - R - 8}" y="${T + 16}" text-anchor="end">Complex and no better</text>`;
  for (let v = Math.ceil(lo * 5) / 5; v <= top + 1e-9; v += 0.2) o += `<line class="ts-pk-grid" x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}"/><text class="ts-pk-tick" x="${L - 6}" y="${sy(v) + 4}" text-anchor="end">${v.toFixed(1)}×</text>`;
  if (1 >= lo && 1 <= top) o += `<line class="ts-pk-base" x1="${L}" x2="${W - R}" y1="${sy(1)}" y2="${sy(1)}"/>`;
  TIERS.forEach((t, i) => {
    if (i) o += `<line class="ts-pk-col" x1="${L + cw * i}" x2="${L + cw * i}" y1="${T}" y2="${H - B}"/>`;
    o += `<text class="ts-pk-tier" x="${L + cw * (i + 0.5)}" y="${H - B + 18}" text-anchor="middle">${escapeHtml(short ? TIER_SHORT[i]! : t)}</text>`;
  });
  o += `<text class="ts-pk-axis" x="${L}" y="${H - 5}">← Simpler</text><text class="ts-pk-axis" x="${W - R}" y="${H - 5}" text-anchor="end">More complex →</text>`;
  // Down the left edge, turned to read upwards: "←" then points down, to less error.
  o += `<text class="ts-pk-axis" transform="translate(15 ${bottom}) rotate(-90)">← More accurate</text><text class="ts-pk-axis" transform="translate(15 ${T}) rotate(-90)" text-anchor="end">Less accurate →</text>`;
  // Labels for the three marked models: beside their dot, moved only when they would cover another label or dot.
  const labels: { y: number; x0: number; x1: number; html: string }[] = [], pinned: number[] = [];
  // The model we forecast with gets a tag above its dot (below, near the top edge), placed first so the others avoid it.
  const sp = shown ? pts.find((p) => p.c === shown) : undefined;
  let tagBox: { x0: number; x1: number; y0: number; y1: number } | null = null;
  if (sp) {
    const full = sp.c.arima ? sp.c.tag : sp.c.name, name = full.length > 26 ? full.slice(0, 24) + "…" : full;
    const tw = Math.max(96, name.length * 7.2 + 20);
    // Above the dot, else below, centred or slid to one side: whichever covers the fewest other dots and whiskers.
    const covers = (x: number, y: number): number => pts.filter((q) => q !== sp && q.x > x - 8 && q.x < x + tw + 8 && Math.min(q.y, q.yh ?? q.y) < y + 44 && Math.max(q.y, q.yh ?? q.y) > y - 8).length;
    const spots = [-54, 18].flatMap((dy) => [0.5, 0.85, 0.15].map((f) => ({ above: dy < 0, tx: Math.max(L + 2, Math.min(W - R - tw - 2, sp.x - tw * f)), ty: sp.y + dy })))
      .filter((p) => p.ty >= T && p.ty + 36 <= bottom);
    const pickSpot = spots.map((p) => ({ ...p, n: covers(p.tx, p.ty) })).sort((a, b) => a.n - b.n)[0] ?? { above: true, tx: Math.max(L + 2, sp.x - tw / 2), ty: Math.max(T, sp.y - 54) };
    const { above, tx, ty } = pickSpot;
    const ax = Math.max(tx + 8, Math.min(tx + tw - 8, sp.x));
    const arrow = above ? `M${ax - 6} ${ty + 36}L${sp.x} ${ty + 43}L${ax + 6} ${ty + 36}Z` : `M${ax - 6} ${ty}L${sp.x} ${ty - 7}L${ax + 6} ${ty}Z`;
    labels.push({ y: ty + 16, x0: tx, x1: tx + tw, html: `<g class="ts-pk-tag"><rect x="${tx}" y="${ty}" width="${tw}" height="36" rx="6"/><path d="${arrow}"/><text class="ts-pk-tag-k" x="${tx + tw / 2}" y="${ty + 14}" text-anchor="middle">FORECASTING</text><text class="ts-pk-tag-n" x="${tx + tw / 2}" y="${ty + 29}" text-anchor="middle">${escapeHtml(name)}</text></g>` });
    tagBox = { x0: tx, x1: tx + tw, y0: ty, y1: ty + 43 };
    labels.push({ y: ty + 31, x0: tx, x1: tx + tw, html: "" });
  }
  // The green corner's label: at its foot, its head or just above it, wherever no dot (the shown one has a 15 px ring)
  // or the tag sits; left out when none is free, as the corner's colour and hover title still say it.
  if (hasGood) {
    const tb = tagBox as { x0: number; x1: number; y0: number; y1: number } | null;
    const free = (y: number): boolean => !pts.some((q) => q.x < L + 180 && Math.abs(q.y - (y - 4)) < (q.c === shown ? 22 : 12))
      && !(tb && tb.x0 < L + 175 && tb.y0 < y + 3 && y - 13 < tb.y1);
    const ly = [bottom - 7, ...(bottom - goodY >= 34 ? [goodY + 15] : []), goodY - 5].find(free);
    if (ly !== undefined) o += `<text class="ts-pk-zlab good" x="${L + 8}" y="${ly}">Simple and good enough</text>`;
  }
  for (const p of pts) {
    const c = p.c, id = c.id, isShown = c === shown;
    const worse = p.yh !== null && c.held! > c.ratio * 1.05;
    const cls = isShown ? "shown" : c === simple ? "simple" : "";
    let g = `<g class="ts-pt ${cls}" tabindex="0" role="button" data-pcard="${id}" data-ans-show="${id}" data-ans-stay="1" data-errs="Backtests ${c.ratio.toFixed(2)}× · unseen data ${c.held !== null ? `${c.held.toFixed(2)}×` : "not tested"}" aria-label="${escapeHtml(c.name)}: ${c.ratio.toFixed(2)} times the error of repeating the last cycle${c.held !== null ? `, ${c.held.toFixed(2)} on unseen data` : ""}. Forecast with it.">`;
    // Its error on unseen data: a ring at the end of a stalk from the dot, amber when clearly worse there.
    if (p.yh !== null) g += `<line class="ts-pk-whisk${worse ? " warn" : ""}" x1="${p.x}" x2="${p.x}" y1="${p.y}" y2="${p.yh}"/><circle class="ts-pk-unseen${worse ? " warn" : ""}" cx="${p.x}" cy="${p.yh}" r="4.5"/>`;
    if (isShown) g += `<circle class="ts-pk-ring" cx="${p.x}" cy="${p.y}" r="15"/>`;
    g += c === best ? `<path class="ts-pk-dot best" d="M${p.x} ${p.y - 7}L${p.x + 7} ${p.y}L${p.x} ${p.y + 7}L${p.x - 7} ${p.y}Z"/>`
      : c === simple ? `<path class="ts-pk-dot simple" d="${starPath(p.x, p.y)}"/>`
      : `<circle class="ts-pk-dot" cx="${p.x}" cy="${p.y}" r="${isShown ? 8 : 5.5}"/>`;
    // Off the top of the scale: its value above it, unless a neighbour's already sits there (its hover card has it).
    if (c.ratio > top && !pinned.some((x) => Math.abs(x - p.x) < 40)) { pinned.push(p.x); g += `<text class="ts-pk-tick" x="${p.x}" y="${p.y - 8}" text-anchor="middle">↑ ${c.ratio.toFixed(1)}×</text>`; }
    g += `<circle class="ts-pk-hit" cx="${p.x}" cy="${p.y}" r="13"/></g>`;
    o += g;
    // The two ARIMA runs share a column and often an order, so each is always named by the search that found it.
    if (!(isShown || c === best || c === simple || c.arima)) continue;
    // The shown model's name is on its tag; beside the dot only its error.
    const nm = c.arima ? c.tag : c.name;
    const text = isShown ? `${c.ratio.toFixed(2)}×` : `${nm.length > 26 && short ? nm.slice(0, 24) + "…" : nm} ${c.ratio.toFixed(2)}×`;
    const tw = text.length * 7;
    // Beside the dot on the roomier side first, then the other, then a step up or down.
    const sides = p.x < W - 170 ? [true, false] : [false, true];
    const spot = (right: boolean): { x0: number; x1: number; lx: number } => { const lx = right ? p.x + 15 : p.x - 15; return { lx, x0: right ? lx : lx - tw, x1: right ? lx + tw : lx }; };
    const free = (right: boolean, y: number): boolean => {
      const { x0, x1 } = spot(right);
      if (x0 < L || x1 > W - R || y < T + 8 || y > H - B - 4) return false;
      if (labels.some((l) => Math.abs(l.y - y) < 15 && l.x0 < x1 && x0 < l.x1)) return false;
      return !pts.some((q) => q !== p && q.x + 8 > x0 && q.x - 8 < x1 && Math.abs(q.y - (y - 4)) < 12);
    };
    let side = sides[0]!, ly = p.y + 4;
    search: for (const d of [0, -15, 15, -30, 30, -45, 45]) for (const sd of sides) if (free(sd, p.y + 4 + d)) { side = sd; ly = p.y + 4 + d; break search; }
    const { lx, x0, x1 } = spot(side);
    labels.push({ y: ly, x0, x1, html: `<text class="ts-pk-lab" x="${lx}" y="${ly}" text-anchor="${side ? "start" : "end"}">${escapeHtml(text)}</text>` });
  }
  return o + labels.map((l) => l.html).join("");
}

/** A model's name as the card shows it: the two ARIMA runs can land on the same order, so they lead with which search found them. */
export const candName = (c: Cand): string => (c.arima ? `${c.tag}: ${c.name}` : c.name);

/**
 * Step 2 at the top of the decision card, after Judge by: whether the forecast uses the auto-selected model or one
 * you selected, a select for any model, and how Auto selects. list is lowest error first; shownId is the model on the chart.
 */
export function choiceBarHtml(list: Cand[], shownId: string, picked: boolean, autoName: string, metricLabel: string): string {
  const opts = `<option value=""${picked ? "" : " selected"} disabled>Select a model yourself…</option>`
    + list.map((c) => `<option value="${escapeHtml(c.id)}"${picked && c.id === shownId ? " selected" : ""}>${escapeHtml(candName(c))}, ${c.ratio.toFixed(2)}×</option>`).join("");
  const hint = picked
    ? `Auto would select <b>${escapeHtml(autoName)}</b>, the lowest error on <b>${escapeHtml(metricLabel)}</b>.`
    : `Auto selects the model with the lowest error on the backtests, judged by <b>${escapeHtml(metricLabel)}</b>.`;
  return `<span class="ts-model-ctl"><span class="ts-step" aria-hidden="true">2</span><span class="ts-step-lab">Model</span>
    <span class="ts-choice-seg${picked ? " you" : ""}" role="group" aria-label="Which model forecasts">
      <button type="button" data-ans-show="auto" data-ans-stay="1" aria-pressed="${!picked}">Auto-selected</button>
      <select data-choose="1" aria-label="Select a model yourself" title="Select any model; the auto-selected one is one click back">${opts}</select>
    </span></span>
    <span class="ts-choice-hint">${hint} Click any dot to forecast with it.</span>`;
}

/** The scatter's frame: the question, how to read it, the figure and its legend, with the side panel beside it. HTML. */
export function pickShellHtml(metricLabel: string, cycle: string, folds: number, lockbox: boolean): string {
  return `<div class="ts-pick">
      <div class="ts-pick-plot"><div class="ts-pick-head"><b>Every model: error against simplicity</b><details class="ts-howto"><summary>How to read this</summary><p>Each dot is a model: lower is less error in the backtests, judged by <b>${escapeHtml(metricLabel)}</b>, as a multiple of the benchmark's (repeating the last ${escapeHtml(cycle)}, 1.00×). The ring on a stalk is its error on unseen data${lockbox ? ": the last stretch, kept aside and never used to rank or pick" : ""}. The backtests forecast ${folds} earlier stretches of your own history the model had not seen. Complexity runs from benchmarks to blends by how hard a model is to explain and check, not by how many values it fits. Hover a dot for its fitted values; click it to forecast with it.</p></details></div>
        <div class="ts-pick-fig"><svg class="ts-pick-svg" data-ref="pickSvg" role="group" aria-label="Backtest error of each model against how complex it is"></svg></div>
        <div class="ts-pick-legend"><span><i class="ts-lg-dot"></i>error on the backtests</span><span><i class="ts-lg-unseen"></i>error on unseen data</span><span><i class="ts-lg-unseen warn"></i>clearly worse on unseen data</span><span><i class="ts-lg-best">◆</i>lowest error</span><span><i class="ts-lg-simple">★</i>best simple model</span><span><i class="ts-lg-base"></i>benchmark (repeating the last ${escapeHtml(cycle)}) = 1.00×</span></div>
      </div>
      <aside class="ts-pick-side" data-ref="pickSide"></aside>
    </div>`;
}

/** What the decision panel needs beyond the list: Auto's own choice, the reason it gave, and the backtests behind it. */
export type SideInfo = { auto: Cand | null; picked: boolean; why: string; note: { key: ModelKey; text: string } | null; cycle: string; folds: number };

/** "39% less error" or "8% more error", from a ratio of errors. */
const lessMore = (r: number): string => { const p = Math.round(Math.abs(1 - r) * 100); return p === 0 ? "the same error" : `${p}% ${r < 1 ? "less" : "more"} error`; };

/** What its unseen-data score means next to its backtest score, in a few words. */
function unseenWord(seen: number, held: number | null): string {
  if (held === null || !Number.isFinite(held)) return "Not tested: too little history to keep a stretch unseen";
  if (!(seen < 1) || held >= 1) return `${lessMore(held)} than the benchmark on the last stretch: no edge there`;
  return 1 - held >= (1 - seen) / 2 ? `${lessMore(held)} on the last stretch, never used to pick: it held up` : `${lessMore(held)} on the last stretch: it kept only some of its edge`;
}

/**
 * Beside the scatter, the decision: whose choice it is (Auto's or yours), its verdict, its two scores (backtests and
 * unseen data), the three checks behind the verdict, against the auto-selected model when you overrode it, and the models worth
 * considering instead, each one click away. HTML.
 */
export function decisionSideHtml(list: Cand[], shown: Cand, o: SideInfo): string {
  const best = list[0]!, simple = bestSimple(list), x = (v: number | null): string => (v !== null && Number.isFinite(v) ? `${v.toFixed(2)}×` : "–");
  const simpleWhat = (c: Cand): string => (o.note && o.note.key === c.key ? escapeHtml(o.note.text) : c.ratio <= best.ratio * 1.1 ? "Simplest that is good enough" : "The best of the simple models");
  const slipped = (c: Cand): boolean => c.held !== null && c.held > c.ratio * 1.05;
  const go = (c: Cand, mark: string, cls: string, what: string): string => `<button type="button" class="ts-ghost ts-choice ${cls}" data-ans-show="${c.id}" data-ans-stay="1"><span><i aria-hidden="true">${mark}</i> ${escapeHtml(candName(c))}, ${x(c.ratio)}</span><small>${what}</small></button>`;
  const others = [
    simple && simple !== shown ? go(simple, "★", "simple", simpleWhat(simple)) : "",
    best !== shown ? go(best, "◆", "best", slipped(best) ? "Lowest error, but clearly worse on unseen data" : "Lowest error on the backtests") : "",
    o.picked && o.auto && o.auto !== shown && o.auto !== best && o.auto !== simple ? go(o.auto, "", "", "The auto-selected model") : "",
  ].join("");
  const v = shown.verdict;
  const pill = v ? ` <span class="ts-pill ${v.cls}">${escapeHtml(v.label)}</span>` : "";
  const vs = o.picked && o.auto && o.auto !== shown
    ? `<div class="ts-dc-vs">Against the auto-selected model, <b>${escapeHtml(candName(o.auto))}</b>: ${lessMore(shown.ratio / o.auto.ratio)} on the backtests${shown.held !== null && o.auto.held !== null ? `, ${lessMore(shown.held / o.auto.held)} on unseen data` : ""}. <button type="button" class="ts-link" data-ans-show="auto" data-ans-stay="1">Back to Auto</button></div>`
    : `<p class="ts-why">${o.why}</p>`;
  const checks = v && v.answers.length > 1 ? `<ul class="ts-dc-checks">${v.answers.map((a) => `<li class="${a.cls}" title="${escapeHtml(a.text)}"><span>${escapeHtml(a.q)}</span><b>${escapeHtml(a.a)}</b></li>`).join("")}</ul>` : "";
  const noSimple = simple ? "" : '<p class="ts-note">No simple model does better than the benchmark (repeating the last cycle) here.</p>';
  const name = shown.arima ? `${escapeHtml(shown.tag)} <small class="ts-mono">${escapeHtml(shown.name)}</small>` : escapeHtml(shown.name);
  return `<div class="ts-dc-kick${o.picked ? " you" : ""}">${o.picked ? "Selected by you" : "Auto-selected model"}</div>
    <div class="ts-dc-name">${name}${pill}</div>
    ${shown.plain ? `<p class="ts-dc-plain">${escapeHtml(shown.plain)}</p>` : ""}
    <div class="ts-dc-scores">
      <div><small>Accuracy · backtests</small><b class="ts-mono">${x(shown.ratio)}</b><span>${lessMore(shown.ratio)} than repeating the last ${escapeHtml(o.cycle)}, over ${o.folds} backtests</span></div>
      <div><small>Accuracy · unseen data</small><b class="ts-mono">${x(shown.held)}</b><span>${unseenWord(shown.ratio, shown.held)}</span></div>
    </div>
    ${vs}${checks}
    ${others || noSimple ? `<div class="ts-pick-kick">Worth considering</div>${noSimple}<div class="ts-pick-go">${others}</div>` : ""}`;
}

export type SearchState = "done" | "running" | "waiting" | "failed";
/** The Background searches card's title line: each search that runs by itself and where it has got to. HTML. */
export function searchNoteHtml(items: [string, SearchState][]): string {
  const word = { done: "✓", running: "running…", waiting: "waiting", failed: "could not fit" } as const;
  return items.map(([name, st]) => `<span class="ts-srch ${st}">${escapeHtml(name)} ${word[st]}</span>`).join(" · ") + " · all run by themselves · optional: search every ARIMA order";
}

/** A search running in the background, or DV-ARIMA waiting for AutoARIMA to finish. */
export type BgJob = { slot: ArSlot; name: string; p: ArimaProgress | null; started: number; waiting: boolean };

/**
 * The search drawn small and alive, from its real progress: a little magnifier sweeps over a row of candidate models, each
 * lighting up as it is tried, then a row of squares fills as the backtest folds are scored. Nothing here is faked: with no
 * progress yet, only the sweep moves.
 */
function bgPicture(j: BgJob): string {
  const tried = Math.min(j.p?.tried ?? 0, 10), fold = /(\d+) of (\d+) folds/.exec(j.p?.stage ?? "");
  const done = fold ? Number(fold[1]) : 0, of = fold ? Math.min(Number(fold[2]), 10) : 0;
  let g = "";
  for (let i = 0; i < 10; i++) g += `<circle cx="${5 + i * 7}" cy="6" r="2.4" class="${i < tried ? "on" : ""}"/>`;
  for (let i = 0; i < of; i++) g += `<rect x="${2.5 + i * 7}" y="13" width="5" height="5" rx="1.2" class="${i < done ? "on" : i === done ? "now" : ""}"/>`;
  return `<svg class="ts-bg-pic" viewBox="0 0 74 20" aria-hidden="true">${g}<g class="ts-bg-lens"><circle cx="0" cy="6" r="4.2"/><path d="M3 9l3 3"/></g></svg>`;
}

/**
 * The pill beside Export: each search with its real stage once one has run for a second (fast ones never flash it), then
 * a line on where a finished one ranked. Null when there is nothing to show.
 */
export function bgPillHtml(jobs: BgJob[], now: number, done: string | null): string | null {
  const live = jobs.filter((j) => !j.waiting);
  if (!live.some((j) => now - j.started > 1000)) return done ? `<span class="ts-bg-done">✓ ${escapeHtml(done)}</span>` : null;
  const runs = live.map((j) => `${bgPicture(j)}<b>${j.name}</b> <small>${escapeHtml(j.p?.stage ?? "Starting")} · ${Math.round((now - j.started) / 1000)} s</small> <button type="button" class="ts-link" data-bg-stop="${j.slot}" aria-label="Stop ${j.name}">Stop</button>`);
  const next = jobs.filter((j) => j.waiting).map((j) => `<small>then ${j.name}</small>`);
  return `${[...runs, ...next].join(" · ")} <button type="button" class="ts-link" data-arima-open="1">Details</button>`;
}

