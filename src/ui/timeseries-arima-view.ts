/**
 * Time Series: the AutoARIMA write-up under Compute-intense models. The fitted model, how it was differenced
 * (and, for DV-ARIMA, voted on), each coefficient read in the series' own terms, the fit, the residual check,
 * the backtest beside the board's models, the forecast, and what every number means.
 * Pure: HTML from the result; the page adds the citations.
 */

import type { ArimaResult } from "../data/timeseries/arima-run.js";
import type { ArimaCoef } from "../data/timeseries/arima.js";
import type { TsSnapshot } from "../data/timeseries/engine.js";
import { full, nf, periodLabel } from "../data/timeseries/format.js";
import { MODEL_INFO, type MetricKey, type ModelKey, type ModelRun } from "../data/timeseries/models.js";
import { escapeHtml, measureWord, ratioOf } from "./timeseries-findings.js";

type ArimaOk = Extract<ArimaResult, { ok: true }>;

/** What one coefficient says about this series, in its own numbers. */
function arimaReading(c: ArimaCoef, r: ArimaOk, s: TsSnapshot): string {
  const sp = r.spec, g = s.A.g, unit = measureWord(s), m = sp.m, v = c.value;
  const diffd = sp.d + sp.D > 0, what = diffd ? "change" : "departure from the average";
  const fmt = (x: number): string => full(x);
  const z = c.se !== null && c.se > 0 ? Math.abs(v / c.se) : NaN;
  const sure = !Number.isFinite(z) ? "" : z >= 2 ? ` Clearly not zero (z ${z.toFixed(1)}).` : ` Could be zero (z ${z.toFixed(1)}, under 2): it stays because dropping it did not lower the AICc.`;
  const k = /^(sar|sma|ar|ma)(\d+)$/.exec(c.name);
  if (k) {
    const n = Number(k[2]), seasonal = k[1]!.startsWith("s"), isAr = k[1]!.endsWith("ar");
    const when = seasonal ? (n === 1 ? `one season earlier (${m} ${g.nouns})` : `${n} seasons earlier`) : n === 1 ? `the ${g.noun} before` : `${n} ${g.nouns} earlier`;
    if (isAr) {
      const lead = n === 1 && !seasonal
        ? v > 0 ? `<b>Momentum.</b> About ${Math.round(v * 100)}% of the last ${g.noun}'s ${what} carries into this one${Math.abs(v) < 1 && Math.abs(v) > 0.05 ? `, and an effect fades to half in about ${(Math.log(0.5) / Math.log(Math.abs(v))).toFixed(1)} ${g.nouns}` : ""}.`
        : `<b>Bounce-back.</b> A rise in the ${what} tends to be followed by a fall (${Math.round(-v * 100)}% of it reverses).`
        : `<b>${seasonal ? "The same time last season." : "Longer memory."}</b> The ${what} ${when} counts ${v >= 0 ? "for" : "against"} this one with weight ${v.toFixed(2)}${seasonal && v > 0 ? ": a pattern that repeats from season to season carries on" : ""}.`;
      return lead + sure;
    }
    const lead = seasonal
      ? `<b>Seasonal shock.</b> ${Math.round(Math.abs(v) * 100)}% of the surprise ${when} is ${v >= 0 ? "added again" : "taken back"} now${v <= -0.7 && sp.D > 0 ? ". Near −1 with a seasonal difference means a stable seasonal shape: the model averages many past seasons instead of copying only the last one" : ""}.`
      : `<b>Echo of a surprise.</b> ${Math.round(Math.abs(v) * 100)}% of the forecast error from ${when} is ${v >= 0 ? "carried into" : "reversed in"} this ${g.noun}${v <= -0.9 && diffd ? `. Near −1 beside a difference, the model is largely undoing it: the series sits closer to a steady level or trend than to a wandering path, so forecasts lean on the long-run level and not on the last value` : ""}.`;
    return lead + sure;
  }
  if (c.name === "drift") return `<b>Trend.</b> The forecast climbs ${v >= 0 ? "" : "(falls) "}by ${fmt(Math.abs(v))} ${unit} each ${g.noun}${m > 1 ? `, about ${fmt(Math.abs(v) * m)} per season` : ""}: the average change over the whole history.${sure}`;
  if (c.name === "mean") return `<b>Level.</b> The series settles around ${fmt(v)} ${unit}; forecasts pull towards it.${sure}`;
  return "";
}

/** The whole write-up. metric is the board's ranking measure (for Auto's pick); T the period starts, history and forecast. */
export function arimaHtml(r: ArimaOk, s: TsSnapshot, M: ModelRun, metric: MetricKey, T: ArrayLike<number>): string {
  const sp = r.spec, d = r.differences, m = sp.m;
  const diffd = sp.d + sp.D > 0;
  const diffWords = [
    d.d ? `differenced ${d.d === 1 ? "once" : "twice"} (the KPSS test found the series wandering: statistic ${d.kpss.map((v) => v.toFixed(2)).join(" then ")} against 0.46)` : `not differenced (the KPSS test found it steady: statistic ${d.kpss[0]?.toFixed(2) ?? "–"}, under 0.46)`,
    m > 1 ? (d.D ? `seasonally differenced once (seasonal strength ${d.strength.toFixed(2)}, above 0.64)` : `not seasonally differenced (seasonal strength ${d.strength.toFixed(2)}, under 0.64)`) : "",
  ].filter(Boolean).join("; ");
  const terms = [sp.p ? `${sp.p} autoregressive` : "", sp.q ? `${sp.q} moving-average` : "", sp.P ? `${sp.P} seasonal autoregressive` : "", sp.Q ? `${sp.Q} seasonal moving-average` : ""].filter(Boolean);
  const coefRows = r.coefs.map((c) => {
    const z = c.se !== null && c.se > 0 ? c.value / c.se : NaN;
    return `<tr><td class="ts-mono">${c.name}</td><td class="ts-mono">${c.value.toFixed(4)}</td><td class="ts-mono">${c.se !== null ? c.se.toFixed(4) : "–"}</td><td class="ts-mono">${Number.isFinite(z) ? z.toFixed(1) : "–"}</td><td>${arimaReading(c, r, s)}</td></tr>`;
  }).join("");
  const rc = r.resid;
  const resid = rc
    ? `<p>Ljung–Box on the model's errors (${rc.lag} lags, ${rc.n} errors): Q = ${rc.q.toFixed(1)}, p = ${rc.p < 0.001 ? "< 0.001" : rc.p.toFixed(3)}. ${rc.p >= 0.05 ? `<span class="ts-ok">The errors look like noise: no pattern the model left behind.</span>` : `<span class="ts-warn">The errors still show a pattern (p under 0.05): the model has missed something.</span>`}</p>`
    : "";
  const bt = r.backtest;
  const pickKey = M.auto[metric].pick;
  const boardRatio = (k: ModelKey): number => ratioOf(s, k);
  const backtest = bt
    ? `<p>Scored on the board's ${bt.folds} backtest fold${bt.folds === 1 ? "" : "s"}, the order held and the coefficients refitted on each fold's history: error <b>${bt.ratio.toFixed(2)}×</b> that of repeating the last cycle (the board's ${MODEL_INFO[pickKey].name}: ${Number.isFinite(boardRatio(pickKey)) ? boardRatio(pickKey).toFixed(2) + "×" : "–"}; the Combination: ${Number.isFinite(boardRatio("comb")) ? boardRatio("comb").toFixed(2) + "×" : "–"}).${bt.lockRatio !== null ? ` On the lockbox fold, which nothing was chosen on: ${bt.lockRatio.toFixed(2)}×.` : ""}</p>`
    : `<p class="ts-note">Too little history for a backtest, so there is no score for this model beyond how well it fits.</p>`;
  const P = M.T;
  const fcRows = r.forecast.F.map((f, h) => `<tr><td>${periodLabel(s.A.g, T[P + h] ?? NaN)}</td><td>${full(f)}</td><td>${full(r.forecast.lo80[h]!)} to ${full(r.forecast.hi80[h]!)}</td><td>${full(r.forecast.lo95[h]!)} to ${full(r.forecast.hi95[h]!)}</td></tr>`).join("");
  const voteHtml = r.vote
    ? `<h4>How the differencing was chosen <small>DV-ARIMA</small></h4>
    <p>The unit-root test (KPSS) chose <b>${r.differences.d ? `d = ${r.differences.d}` : "no plain difference"}${m > 1 ? `, D = ${r.differences.D}` : ""}</b>, and plain <code>auto.arima</code> would have settled on <b>${escapeHtml(r.plainLabel)}</b>. A test is only a guess about whether the series wanders, so the search was run again at the neighbouring choices, and each was scored on forecasts of the last stretch of your history (three starting points, orders held, coefficients refitted). The forecast below is the weighted average of every model from every choice; the share is each choice's weight, from its error.</p>
    <table class="ts-board ts-arima-table"><thead><tr><th>Differencing</th><th>Forecast error</th><th>Share of the forecast</th></tr></thead><tbody>${(() => {
      const lo = Math.min(...r.vote.map((v) => v.err));
      return r.vote.map((v) => `<tr><td class="ts-mono">${v.label}</td><td>${(v.err / lo).toFixed(2)}× the best${v.err === lo ? " (lowest)" : ""}</td><td>${Math.round(v.weight * 100)}%${v.unitRoot ? " <small>the unit-root test's choice</small>" : ""}</td></tr>`).join("");
    })()}</tbody></table>
    <p class="ts-note">The parameters below are those of the single most-weighted model, ${escapeHtml(r.label)}.</p>`
    : "";
  const tried = r.tried.slice(0, 12).map((t) => `<tr><td class="ts-mono">${escapeHtml(t.label.replace(/^ARIMA/, ""))}</td><td class="ts-mono">${t.ok && Number.isFinite(t.aicc) ? t.aicc.toFixed(2) : "no fit"}</td></tr>`).join("");
  return `
    ${r.adjusted ? `<p class="ts-note"><b>The season was taken out first.</b> This series repeats every ${r.adjusted.periods.map((p) => nf.format(p)).join(" and ")} periods, longer than ARIMA handles directly, so, as the textbook advises [ref:fpp3] (12.1) and R's <code>stlf</code> does, that season was removed with STL, ARIMA was fitted to what was left (the last ${nf.format(r.adjusted.used)} readings), and the seasonal pattern was added back to the forecast and its ranges.</p>` : ""}
    <h4>${escapeHtml(r.label)} <small>${r.searched === "stepwise" ? "stepwise search" : "every order tried"}: ${r.tried.length} model${r.tried.length === 1 ? "" : "s"} in ${r.seconds < 10 ? r.seconds.toFixed(1) : Math.round(r.seconds)} s</small></h4>
    ${voteHtml}
    <p>${diffWords && !r.vote ? `The series is ${diffWords}. ` : ""}${terms.length ? `The model adds ${terms.join(", ")} term${sp.p + sp.q + sp.P + sp.Q === 1 ? "" : "s"}` : "The model has no autoregressive or moving-average terms"}${sp.constant ? `, with a ${sp.d + sp.D === 0 ? "constant mean" : "drift"}` : ""}.${r.lambda !== null ? ` Fitted on the Box-Cox transformed series (λ = ${r.lambda.toFixed(2)}) and mapped back.` : ""}</p>
    <h5>Parameters</h5>
    <table class="ts-board ts-arima-table"><thead><tr><th>Term</th><th>Estimate</th><th>Std. error</th><th>z</th><th>What it says about this series</th></tr></thead><tbody>${coefRows || `<tr><td colspan="5">None: a random walk${sp.constant ? " with drift" : ""}.</td></tr>`}</tbody></table>
    <dl class="ts-modelcard ts-arima-fit">
      <dt>Error variance σ²</dt><dd class="ts-mono">${r.sigma2.toPrecision(5)}</dd>
      <dt>Log-likelihood</dt><dd class="ts-mono">${r.loglik.toFixed(2)}</dd>
      <dt>AIC · AICc · BIC</dt><dd class="ts-mono">${r.aic.toFixed(2)} · ${r.aicc.toFixed(2)} · ${r.bic.toFixed(2)}</dd>
      <dt>Observations · parameters</dt><dd class="ts-mono">${r.nUsed} · ${r.k} (the variance included)</dd>
      ${r.converged ? "" : `<dt>Note</dt><dd><span class="ts-warn">The optimiser stopped before it fully converged; treat the estimates as approximate.</span></dd>`}
    </dl>
    ${resid}
    ${backtest}
    <details class="ts-arima-help" open><summary>What every number here means</summary>
      <dl>
        <dt>${escapeHtml(r.label.replace(/ with .*$/, ""))}</dt><dd>The shape of the model: <b>p</b> = ${sp.p} autoregressive terms (this period depends on recent values), <b>d</b> = ${sp.d} ordinary difference${sp.d === 1 ? "" : "s"}, <b>q</b> = ${sp.q} moving-average terms (it depends on recent forecast errors)${m > 1 ? `; in the second bracket the same three letters for the season: <b>P</b> = ${sp.P}, <b>D</b> = ${sp.D}, <b>Q</b> = ${sp.Q}, and <b>[${m}]</b> is the season's length in ${s.A.g.nouns}` : ""}. Differencing replaces the series by its changes (or, by the season, its change from the same time last season), so the model describes how the changes behave.</dd>
        <dt>Estimate</dt><dd>The best-fitting weight for each term. The model says: today's ${diffd ? "change" : "departure from the average"} = (weights × recent ${diffd ? "changes" : "departures"}) + (weights × recent errors) + a new random error.</dd>
        <dt>Std. error and z</dt><dd>How precisely the data pin the weight down. <b>z</b> is the estimate over its standard error: above about 2 in size the term is clearly not zero; below 2 it could be (the search still keeps it if it lowers the AICc).</dd>
        <dt>Error variance σ²</dt><dd>The size of the model's typical one-step surprise, squared: its square root, ${Math.sqrt(r.sigma2).toPrecision(3)}, is the usual miss in the units of the ${diffd ? "differenced" : ""} series${r.lambda !== null ? " (transformed)" : ""}. Smaller is a tighter fit, but it is only comparable between models that difference the same way.</dd>
        <dt>Log-likelihood</dt><dd>How probable the model finds the data: higher is better.</dd>
        <dt>AIC, AICc, BIC</dt><dd>The log-likelihood with a price for each parameter, so a model cannot win just by having more. <b>Lower is better.</b> AICc adds a correction for short series and is what the search uses; BIC charges more per parameter. Gaps under about 2 are ties. Only compare them across models fitted to the same differenced series.</dd>
        <dt>Observations · parameters</dt><dd>${r.nUsed} points were scored: differencing uses up ${sp.d + sp.D * m} at the start. The parameter count includes the error variance.</dd>
        <dt>Ljung–Box</dt><dd>Asks whether the model's errors still contain a pattern. A p-value above 0.05 means they look like noise (good); below, the model has left something on the table.</dd>
        <dt>The ranges</dt><dd>Computed from the model's own formulas, so they assume it is right. They are narrower than the board's, which come from its backtest errors; take them as the best case.</dd>
      </dl>
    </details>
    <h5>Forecast <small>${M.H} ${s.A.g.nouns}, analytic ranges</small></h5>
    <div class="ts-boardwrap"><table class="ts-board"><thead><tr><th>Period</th><th>Forecast</th><th>80% range</th><th>95% range</th></tr></thead><tbody>${fcRows}</tbody></table></div>
    <details class="ts-arima-tried"><summary>Models tried, best first</summary><table class="ts-board"><thead><tr><th>Model</th><th>AICc</th></tr></thead><tbody>${tried}</tbody></table></details>
    <p class="ts-note">Method: Hyndman and Khandakar 2008 [auto.arima]; the likelihood is exact, by Kalman filter; ranges from the model's own formulas. Not part of Auto: it is here to be read and compared, and joins the board once run.</p>
    ${r.averaged.length > 1 ? `<p class="ts-note"><b>The forecast averages ${r.averaged.length} models.</b> The search tried many orders and several were nearly as good as the winner, so the forecast below is their average, weighted by how well each fitted (Akaike weights: ${r.averaged.slice(0, 4).map((a) => `${escapeHtml(a.label)} ${Math.round(a.weight * 100)}%`).join(", ")}${r.averaged.length > 4 ? ", …" : ""}). On 250 series the archive was not tuned on, this beat the single lowest-AICc model by about 2%. The ranges include the models' disagreement. The parameters above are the top model's.</p>` : ""}
    <div class="ts-boardbar"><button type="button" class="ts-ghost" data-ref="arimaCsv">Download parameters and forecast (CSV)</button></div>`;
}
