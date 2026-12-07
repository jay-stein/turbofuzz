/** Time Series: the page's static markup. The page fills each data-ref and wires the events. */

import type { TsMode } from "../data/timeseries/aggregate.js";
import { METRIC_KEYS } from "../data/timeseries/models.js";
import { METRIC_INFO } from "./timeseries-metrics.js";

export const MODES: TsMode[] = ["explore", "decompose", "forecast", "patterns"];
const MODE_LABEL: Record<TsMode, string> = { explore: "Explore", decompose: "Decompose", forecast: "Forecast", patterns: "Patterns" };

export const TEMPLATE = `
<div class="ts-empty" data-ref="empty" hidden></div>
<div class="ts-body" data-ref="body" hidden>
  <div class="ts-modebar">
  <div class="ts-top-actions">
    <div class="ts-modes" role="tablist" aria-label="Analysis">${MODES.map((m, k) => `<button role="tab" type="button" data-mode="${m}" aria-selected="${k === 0}" tabindex="${k === 0 ? 0 : -1}">${MODE_LABEL[m]}</button>`).join("")}</div>
    <div class="ts-top-right"><div class="ts-bgpill" data-ref="bgCard" role="status" aria-live="polite" hidden></div><button class="ts-export-btn" type="button" data-ref="exportBtn" aria-haspopup="menu" title="Download the forecast, the series, the model scorecard or the backtest as CSV">Export ▾</button></div>
  </div>
  </div>
  <header class="ts-top">
    <section class="ts-sentence" aria-label="Series">
      <h2 data-ref="sentence"></h2>
      <p class="ts-sub" data-ref="subline"></p>
      <p class="ts-why" data-ref="why"></p>
    </section>
  </header>
  <div class="ts-mixed" data-ref="mixed" role="status" hidden></div>
  <div class="ts-sentinel" data-ref="sentinel" role="status" hidden></div>
  <dl class="ts-strip" data-ref="strip"></dl>
  <div class="ts-work">
    <div class="ts-stage">
      <section class="ts-card ts-answer-card" data-ref="answerCard" aria-label="Choose a model" hidden>
        <div class="ts-decide-head">
          <div class="ts-ctl ts-ctl-key ts-judge"><span class="ts-step" aria-hidden="true">1</span><label for="ts-metric">Judge by</label><select id="ts-metric" class="ts-select ts-select-key" data-ref="metricSel" title="The error measure that ranks the models and picks the auto-selected model. Choose the one that matches what the forecast is for.">${METRIC_KEYS.map((k) => `<option value="${k}">${METRIC_INFO[k].label}: ${METRIC_INFO[k].tag}${k === "mase" ? " (default)" : ""}</option>`).join("")}</select><button type="button" class="ts-help-btn" data-ref="metricHelp" aria-expanded="false" title="Which measure to judge by, and what this one means on this series">Which one?</button></div>
          <div class="ts-decide-model" data-ref="choice"></div>
        </div>
        <div class="ts-metric-exp" data-ref="metricExp" aria-live="polite" hidden></div>
        <div class="ts-answer" data-ref="answer"></div>
        <div data-ref="answerLine"></div>
      </section>
      <section class="ts-card ts-card-main" aria-label="Series chart">
        <div class="ts-pcard" data-ref="pcard" id="ts-pcard" role="tooltip" hidden></div>
        <div class="ts-busy" data-ref="busy" role="status" hidden><span class="ts-spinner" aria-hidden="true"></span><span>Calculating…</span></div>
        <div class="ts-toolbar" role="toolbar" aria-label="Mode settings">
          <div class="ts-tb" data-for="explore">
            <div class="ts-ctl"><label>Rolling window</label><input type="range" data-ref="smoothW" min="2" max="52" step="1" aria-label="Rolling window (slider)"><input type="number" class="ts-num" data-ref="smoothWNum" min="2" step="1" aria-label="Rolling window"><span class="ts-numunit" data-ref="smoothWUnit"></span></div>
            <div class="ts-seg" role="group" aria-label="Rolling statistic" data-ref="statSeg"><button type="button" data-stat="mean">Mean</button><button type="button" data-stat="median">Median</button><button type="button" data-stat="min">Min</button><button type="button" data-stat="max">Max</button></div>
            <label class="ts-check"><input type="checkbox" data-ref="smoothCentred"> Centred</label>
            <label class="ts-check"><input type="checkbox" data-ref="lastYear"> <span data-ref="lastYearText">Same period last year</span></label>
            <label class="ts-check" data-ref="shiftWrap"><input type="checkbox" data-ref="showShift"> Trend shift</label>
            <div class="ts-ctl"><label class="ts-check" title="Plot y(t) − y(t − lag): the change from the same point a lag earlier. A seasonal lag takes the season out (fpp3 9.1)."><input type="checkbox" data-ref="diffOn"> Difference</label><span class="ts-stepnum"><input type="number" class="ts-num" data-ref="diffLag" min="1" step="1" aria-label="Difference lag"><span class="ts-numunit" data-ref="diffUnit"></span></span><div class="ts-seg" data-ref="diffPresets" role="group" aria-label="Difference lag presets"></div></div>
            <span class="ts-note ts-diffnote" data-ref="diffNote"></span>
          </div>
          <div class="ts-tb" data-for="decompose" hidden>
            <div class="ts-ctl"><span>Season</span><div class="ts-seg" data-ref="periodSeg" role="group" aria-label="Seasonal period"></div></div>
            <div class="ts-ctl"><label>Flag unusual</label><input type="range" data-ref="sens" min="2.5" max="6" step="0.25" aria-label="How unusual a period must be to flag"><output data-ref="sensOut"></output></div>
            <button class="ts-ghost" type="button" data-ref="decGrain" hidden></button>
          </div>
          <div class="ts-tb" data-for="forecast" hidden>
            <div class="ts-ctl"><span>Forecast ahead</span><div class="ts-stepper"><button type="button" data-ref="hMinus" aria-label="Forecast less far ahead">&minus;</button><span class="ts-stepnum"><input type="number" class="ts-num" data-ref="hNum" min="1" step="1" aria-label="How far ahead to forecast"><span class="ts-numunit" data-ref="hUnit"></span></span><button type="button" data-ref="hPlus" aria-label="Forecast further ahead">+</button></div></div>
            <div class="ts-ctl ts-ctl-key"><label for="ts-model">Model</label><select id="ts-model" class="ts-select ts-select-key" data-ref="modelSel" title="The model the chart forecasts with. Auto picks it from the backtests."></select></div>
            <button type="button" class="ts-more-btn" data-ref="moreBtn" aria-expanded="false" title="Quick spans, bands, drivers and the training window"><svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M3 5.5h8M15 5.5h2M3 14.5h2M9 14.5h8"/><circle cx="13" cy="5.5" r="2"/><circle cx="7" cy="14.5" r="2"/></svg><span>More settings</span><svg class="ts-more-chev" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg></button>
            <div class="ts-more" data-ref="moreBox" hidden>
            <div class="ts-ctl"><span>Quick spans</span><div class="ts-seg" data-ref="hPresets" role="group" aria-label="How far ahead"></div><span class="ts-note" data-ref="hMax"></span></div>
            <div class="ts-ctl" title="How sure the shaded range is meant to be. The inner band holds the real value that share of the time; the outer band is optional (clear it to hide it). Both come from the spread of this model's own backtest errors."><span>Bands</span><span class="ts-bands"><input type="number" class="ts-num ts-band-in" data-ref="bandInner" min="50" max="99.9" step="1" aria-label="Inner band, percent"><span class="ts-numunit">%</span><span class="ts-band-and">and</span><input type="number" class="ts-num ts-band-in" data-ref="bandOuter" min="50" max="99.9" step="1" placeholder="off" aria-label="Outer band, percent (empty for none)"><span class="ts-numunit">%</span></span></div>
            <div class="ts-ctl"><span>Drivers</span><div class="ts-drivers" data-ref="drivers"></div></div>
            <span class="ts-note" data-ref="trainNote"></span>
            <button class="ts-ghost" type="button" data-ref="splitReset">Forecast from latest</button>
            </div>
          </div>
          <div class="ts-tb" data-for="patterns" hidden>
            <span class="ts-note">Built from every complete hour and day in the data, whatever the grain above.</span>
          </div>
        </div>
        <div class="ts-card-head">
          <div class="ts-legend" data-ref="legend"></div>
          <div class="ts-head-actions">
            <span class="ts-zoomhint">Scroll to zoom · drag to pan · Shift-drag a range to zoom in · double-click to reset</span>
            <button class="ts-ghost" type="button" data-ref="tableBtn" aria-expanded="false" title="The numbers behind the chart, one row per period in view: actuals, filled periods and the forecast">Show data table</button>
          </div>
        </div>
        <button type="button" class="ts-link ts-herofold" data-ref="heroFold" hidden aria-expanded="false"></button>
        <div class="ts-hero" data-ref="hero">
          <canvas data-ref="heroCanvas" aria-hidden="true"></canvas>
          <canvas data-ref="heroOverlay" tabindex="0" role="img" aria-label="Series chart"></canvas>
          <div class="ts-readout" data-ref="readout" hidden aria-live="polite"></div>
        </div>
        <div class="ts-navrow">
          <div class="ts-nav"><canvas data-ref="navCanvas" role="img" aria-label="Overview. Drag the window to pan, drag its edges to zoom."></canvas></div>
          <div class="ts-zoom" role="group" aria-label="Zoom"><button type="button" data-ref="zoomOut" aria-label="Zoom out" title="Zoom out">&minus;</button><button type="button" data-ref="zoomIn" aria-label="Zoom in" title="Zoom in">+</button></div>
          <div class="ts-presets" data-ref="presets" role="group" aria-label="Range"></div>
        </div>
        <div class="ts-tablewrap" data-ref="tableWrap" hidden></div>
      </section>
      <section class="ts-card ts-panel" data-panel="explore">
        <div class="ts-panel-head"><h3>Pipeline</h3><p>Each step feeds the next. Click a step to change it or switch it off.</p></div>
        <ol class="ts-pipeline" data-ref="pipeline"></ol>
      </section>
      <section class="ts-card ts-panel" data-panel="decompose" hidden>
        <div class="ts-panel-head"><h3>Trend, season and the rest</h3><p>Same time axis as the chart above.</p></div>
        <div class="ts-meters" data-ref="meters"></div>
        <div class="ts-decomp" data-ref="decomp"><canvas data-ref="decCanvas" aria-hidden="true"></canvas><canvas data-ref="decOverlay" aria-hidden="true"></canvas></div>
        <div class="ts-patgrid ts-seasonfigs" data-ref="seasonFigs"></div>
      </section>
      <section class="ts-card ts-panel" data-panel="forecast" hidden>
        <h3 class="ts-hood-title">Under the hood <span>the full evidence: open any card</span></h3>
        <button class="ts-fold" type="button" data-fold="model" aria-expanded="false"><span class="ts-fold-chev" aria-hidden="true"></span><b>This model's details</b><span class="ts-note">Its fitted values (parameters), the season it uses, and how Auto chose</span></button>
        <div class="ts-fold-body" data-ref="foldModel" hidden>
        <dl class="ts-modelcard" data-ref="modelCard"></dl>
        </div>
        <button class="ts-fold" type="button" data-fold="compare" aria-expanded="false"><span class="ts-fold-chev" aria-hidden="true"></span><b>All models, ranked</b><span class="ts-note">Backtest and unseen-data error for every model, lowest first: click a row to see its forecast, hover for its fitted values</span></button>
        <div class="ts-fold-body" data-ref="foldCompare" hidden>
        <div class="ts-boardwrap"><table class="ts-board ts-board-compact" data-ref="boardCompact" aria-label="Models, compared"></table></div>
        </div>
        <button class="ts-fold" type="button" data-fold="hood" aria-expanded="false"><span class="ts-fold-chev" aria-hidden="true"></span><b>How it was checked</b><span class="ts-note">The three checks, backtest folds, the unseen stretch, every measure, significance tests, transforms and Trend flexibility</span></button>
        <div class="ts-fold-body" data-ref="foldHood" hidden>
        <div class="ts-hero-badge" data-ref="heroBadge" hidden></div>
        <div class="ts-hood-controls">
          <div class="ts-ctl"><span title="A power transformation makes swings that grow with the level steadier before the smoothing and regression models learn. Off by default: on five monthly benchmark sets it did not help.">Transform</span><div class="ts-seg" data-ref="trSeg" role="group" aria-label="Transformation"><button type="button" data-tr="none" title="Models learn from the series as it is">None</button><button type="button" data-tr="auto" title="Box-Cox, with the power chosen by Guerrero's method on the history before the first fold">Box-Cox (auto)</button><button type="button" data-tr="log" title="The natural log: swings that grow in proportion to the level become steady">Log</button></div></div>
          <div class="ts-ctl"><span>Validate</span><div class="ts-seg" data-ref="cvSeg" role="group" aria-label="Validation window"><button type="button" data-cv="expanding" title="Each backtest trains on everything before it">Expanding window</button><button type="button" data-cv="rolling" title="Each backtest trains on a fixed-length window that slides forward">Rolling window</button></div></div>
        </div>
        <div class="ts-boardbar">
          <button class="ts-ghost ts-guide-btn" type="button" data-ref="guideBtn">Which model, and why?</button>
          <button class="ts-ghost" type="button" data-ref="docsBtn" title="Equations, fitting, forecasts, bands, differences from the textbook, and sources for every model">How the models work</button>
          <button class="ts-ghost ts-deep-btn" type="button" data-ref="deepBtn" title="Significance tests, error by steps ahead, band calibration on every fold and residual diagnostics. It runs by itself for the model on the chart; this runs it again.">Deep check</button>
        </div>
        <div class="ts-deep" data-ref="deepBox" hidden></div>
        <div class="ts-hood-detail" data-ref="heroDetail"></div>
        <span class="ts-note" data-ref="boardNote"></span>
        <div class="ts-boardwrap"><table class="ts-board" data-ref="board"></table></div>
        <div data-ref="flexPark" hidden><div class="ts-flexbox" data-ref="flexBox">
          <div class="ts-ctl"><label>Trend flexibility</label><input type="range" data-ref="flex" min="1" max="10" step="1" aria-label="Trend flexibility"><output data-ref="flexOut"></output><span class="ts-note">this model only, and the Blend that uses it; no other model changes</span><button class="ts-ghost" type="button" data-ref="flexCheck" title="Backtest every setting from 1 to 10 on the same folds: a validation curve">Check every setting</button></div>
          <p class="ts-flexnote" data-ref="flexNote"></p>
          <div class="ts-flexcurve" data-ref="flexCurve" hidden></div>
        </div></div>
        </div>
        <button class="ts-fold" type="button" data-fold="compute" aria-expanded="false"><span class="ts-fold-chev" aria-hidden="true"></span><svg class="ts-fold-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5.5A3 3 0 0 0 6.3 4.3 3.5 3.5 0 0 0 4 8a3.5 3.5 0 0 0 .8 2.3A3.6 3.6 0 0 0 4 12.5a3.5 3.5 0 0 0 2 3.2A3.2 3.2 0 0 0 9 19.5a3 3 0 0 0 3-2.2V5.5Z"/><path d="M12 5.5a3 3 0 0 1 5.7-1.2A3.5 3.5 0 0 1 20 8a3.5 3.5 0 0 1-.8 2.3 3.6 3.6 0 0 1 .8 2.2 3.5 3.5 0 0 1-2 3.2 3.2 3.2 0 0 1-3 3.8 3 3 0 0 1-3-2.2V5.5Z"/><path d="M8 9.5a2 2 0 0 1 2-1M16 9.5a2 2 0 0 0-2-1M8 14a2.2 2.2 0 0 0 2.2 1.2M16 14a2.2 2.2 0 0 1-2.2 1.2"/></svg><b>Background searches</b><span class="ts-note" data-ref="computeNote">AutoARIMA, then DV-ARIMA and the Deep check, run by themselves; each joins the ranking when it finishes</span></button>
        <div class="ts-fold-body" data-ref="foldCompute" hidden>
        <div class="ts-arima">
          <div class="ts-arima-bar">
            <button class="ts-ghost ts-deep-btn" type="button" data-ref="arimaBtn" title="Searches seasonal ARIMA models for this series by the textbook's method (R's auto.arima) and reports the one it settles on, with its parameters. It starts by itself whenever the series changes; this runs it again. No time limit.">AutoARIMA…</button>
            <button class="ts-ghost ts-deep-btn" type="button" data-ref="arimaVoteBtn" title="DV-ARIMA: the same search, but the differencing is chosen by a vote on forecasts of your own history, not only by the unit-root test, and the forecast averages the choices. About 2 to 3% better on archive series, not on every series, and 3 to 5 times slower. It runs by itself in the background after AutoARIMA. Not used with Search every order.">DV-ARIMA…</button>
            <label class="ts-check" title="AutoARIMA normally searches step by step: it starts from a few standard models and only tries the neighbours of the best one so far. This tests every combination instead (up to ARIMA(5,d,5)(2,D,2)). It is much slower and usually lands on the same model, so tick it only if the quick result looks wrong."><input type="checkbox" data-ref="arimaAll"> Search every order (slower, rarely changes the answer)</label>
            <span class="ts-note">AutoARIMA searches for the best-fitting ARIMA model and starts by itself; DV-ARIMA chooses the differencing by a forecast vote instead and follows it in the background. Each is ranked with the other models when it finishes. "Search every order" checks all combinations instead of stepping outward from the best: slower, and it usually finds the same model.</span>
          </div>
          <div class="ts-arima-run" data-ref="arimaRun" hidden role="status" aria-live="polite"><span class="ts-donut" aria-hidden="true"></span><div class="ts-arima-prog" data-ref="arimaProg"></div><button class="ts-ghost" type="button" data-ref="arimaCancel">Stop</button></div>
          <div class="ts-arima-out" data-ref="arimaOut" hidden></div>
        </div>
        </div>
        <button class="ts-fold" type="button" data-fold="notes" aria-expanded="false"><span class="ts-fold-chev" aria-hidden="true"></span><b>Notes on this series</b><span class="ts-note">Trend, season, unusual periods and data quality: the findings the other tabs show beside the chart</span></button>
        <div class="ts-fold-body" data-ref="foldNotes" hidden></div>
      </section>
      <section class="ts-card ts-panel" data-panel="patterns" hidden>
        <div class="ts-panel-head"><h3>Typical patterns</h3><p>What a usual day, week and year look like. Hover any bar, cell or point for its value.</p></div>
        <dl class="ts-patfacts" data-ref="patFacts"></dl>
        <div class="ts-patgrid" data-ref="patGrid"></div>
      </section>
    </div>
    <aside class="ts-rail" aria-label="Findings">
      <h3>Findings</h3>
      <div class="ts-insights" data-ref="insights"></div>
    </aside>
  </div>
</div>
<div class="ts-popover" data-ref="popover" role="menu" hidden></div>`;
