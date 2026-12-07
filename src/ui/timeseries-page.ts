/**
 * Time Series page: one series from the loaded table (date column, measure, optional
 * group), explored, decomposed, forecast and profiled. The engine runs in the worker
 * (src/data/timeseries); this module draws its snapshots and turns clicks and drags
 * into new choices. Ported from prototypes/time-series/time-series-workbench.html.
 */

import { bucketStart, cadenceText, DAY, GRAIN_ORDER, GRAINS, type GrainId } from "../data/timeseries/base.js";
import type { SeriesShape } from "../data/timeseries/shape.js";
import type { TsViewSource } from "../data/timeseries/view-source.js";
import type { TsAgg, TsConfig, TsGaps, TsMode } from "../data/timeseries/aggregate.js";
import type { TsSnapshot } from "../data/timeseries/engine.js";
import type { DeepCheck } from "../data/timeseries/models.js";
import { compact, dfDate, dfDM, dfMonShort, dfTime, fmtNum, full, nf, nounFor, periodLabel, shortPeriod, signed } from "../data/timeseries/format.js";
import { BENCHMARK_KEYS, CORE_KEYS, flexDetail, grade, MODEL_INFO, MODEL_KEYS, type Future, type MetricKey, type ModelKey, type ModelRun } from "../data/timeseries/models.js";
import { METRIC_INFO, metricText, openModelGuide } from "./timeseries-metrics.js";
import { emptyState, EMPTY_ICONS, type EmptyAction } from "./empty-state.js";
import { dateLikeTextColumns, listNames, measureColumnNames } from "./tab-availability.js";
import { backtestRows, forecastRows, scorecardRows } from "./timeseries-export.js";
import { arimaCard, paramCard, type ParamCard } from "./timeseries-params.js";
import { arimaHtml } from "./timeseries-arima-view.js";
import { deepHtml } from "./timeseries-deep-view.js";
import { MODES, TEMPLATE } from "./timeseries-template.js";
import { fillBoard } from "./timeseries-flexrow.js";
import { answerCardHtml, missLine, sizeAnswerBars, summarise } from "./timeseries-answer.js";
import { applyDataCss } from "./dom.js";
import { bestSimple, bgPillHtml, isArSlot, metricExpHtml, metricGuideHtml, percentErrorCaution, pickSideHtml, pickSvg, modelOptionsHtml, searchNoteHtml, simplerNote, whyLineHtml, type ArSlot, type BgJob, type Cand, type SearchState } from "./timeseries-pick.js";

import { cite, openModelDetails } from "./timeseries-model-docs.js";
import { PLAIN, trustVerdict, type Verdict } from "../data/timeseries/verdict.js";
import type { ArimaJob, ArimaProgress, ArimaResult } from "../data/timeseries/arima-run.js";
import { startArima, type ArimaRun } from "./timeseries-arima.js";
import { openMenu } from "./menu.js";
import type { ColumnSuggestion } from "../data/suggestions.js";
import type { ColumnMeta, TimeSeriesExampleMessage, TimeSeriesMessage } from "../worker/protocol.js";
import { openSeriesExample } from "./ts-example-rows.js";
import { downloadCsv } from "./chart-export.js";
import { buildInsights, chg, escapeHtml, trendRate, measureWord, modelRows, periodName, ratioOf, seasonName, selectedModel, trendShift, type TsAction, type TsFinding, type TsTone } from "./timeseries-findings.js";
import { rankFormats } from "../parse/date-format.js";
import { onSettingsChange, readSettings, updateSettings } from "./settings.js";
import { HOLIDAY_REGIONS, suggestRegion } from "../data/timeseries/holidays.js";
import { HOLIDAY_COL, WORKDAY_COL } from "../data/timeseries/aggregate.js";
import { bandAtLevel, parseLevel } from "../data/timeseries/bands.js";
import { niceTicks, patternsHtml } from "./timeseries-patterns.js";
import { seasonFigures } from "./timeseries-season.js";

export interface TimeSeriesPageOptions {
  /** source "" reads the Table's rows; a Pivot View id reads that view's periods. */
  request: (input: { dateColumn: number; groupColumn: number; config: TsConfig | null; mode: TsMode; source: string; backtest?: boolean; flexCurve?: boolean; deep?: ModelKey }) => Promise<TimeSeriesMessage | null>;
  /** Pivot Views the page can read: complete, grouped by a time grain, with a measure. */
  viewSources: () => TsViewSource[];
  /** Filter the table to one period of the date column (UTC ms, inclusive) and show it. */
  onShowRows: (dateColumn: number, min: number, max: number) => void;
  onAction: (message: string) => void;
  /** Open the command bar with this already typed, for a fix the page suggests (“combine dates”). */
  onCommand: (text: string) => void;
  /** Read a text column of periods ("2024-03", "Mar-24", "2024 Q1") as dates, with the given `fmt:` order. */
  onUseAsDate: (column: number, order: string) => void;
  /** Apply one of a column's cleaning suggestions (treat a code as missing). */
  onApplySuggestion: (column: number, suggestion: ColumnSuggestion) => void;
  /** A sample of one column's values, for spotting a text column of periods. */
  sampleValues: (column: number) => Promise<string[]>;
  datasetName: () => string;
  /** Example rows behind the series just read (the Table's rows only), for the several-series notice. */
  exampleRows?: (input: { group: number; keyColumn: number; measure?: string; filterColumn?: number }) => Promise<TimeSeriesExampleMessage | null>;
}
export interface TimeSeriesPageHandle {
  /** The table, its columns or its filters changed: read the series again. */
  setData(metas: readonly ColumnMeta[], resultCount: number): void;
  /** The page became visible: size the canvases, catch up on changes and draw. */
  shown(): void;
  /** The page is out of sight: stop drawing and fetching until shown again. */
  hide(): void;
  /** Open on a given date column, split and series, e.g. from a Chart line card. */
  open(preset: TsPreset): void;
  /** Pivot Views were added, edited or removed: a series read from one follows it. */
  viewsChanged(): void;
}
/** What another view knows about a series; anything it leaves out keeps the defaults. */
export interface TsPreset {
  dateColumn: number;
  groupColumn?: number;
  /** Column name to measure; null counts rows. Undefined keeps the default. */
  measure?: string | null;
  agg?: TsAgg;
  grain?: GrainId;
}

/** The models that are yardsticks, not recommendations. */
const BENCHMARKS: readonly ModelKey[] = BENCHMARK_KEYS;
interface UiState { mode: TsMode; showSmooth: boolean; lastYear: boolean; showShift: boolean; inner: number; outer: number; model: ModelKey | "auto"; metric: MetricKey; diff: boolean; diffLag: number }

const BANDS_KEY = "turbofuzz.timeseries.bands";
/** The band levels the person chose last time, else 80% with 95% beyond it. */
function storedBands(): { inner: number; outer: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(BANDS_KEY) ?? "null") as { inner?: unknown; outer?: unknown } | null;
    const inner = typeof raw?.inner === "number" ? parseLevel(String(raw.inner)) : null;
    const outer = typeof raw?.outer === "number" ? parseLevel(String(raw.outer)) : null;
    if (inner !== null) return { inner, outer: outer !== null && outer > inner ? outer : 0 };
  } catch {
    // Nothing stored, or storage blocked: the defaults.
  }
  return { inner: 80, outer: 95 };
}
function saveBands(inner: number, outer: number): void {
  try {
    localStorage.setItem(BANDS_KEY, JSON.stringify({ inner, outer }));
  } catch {
    // Kept for this visit only.
  }
}
/** A level as shown: 80, 95, 99.5 (no trailing zero). */
const levelText = (level: number): string => String(Math.round(level * 10) / 10);
type TokenKey = "grain" | "agg" | "measure" | "group" | "gaps" | "partial" | "date" | "groupBy" | "source" | "holidays";
interface Colors { bg: string; panel: string; panel2: string; border: string; text: string; dim: string; accent: string; forecast: string; season2: string; raw: string; danger: string; warn: string; grid: string }
interface Proj { T: number; H: number; f: Future; key: ModelKey }
interface DecRow { name: string; get: (i: number) => number; color: string; kind: "line" | "bars"; zero?: boolean; yy?: (v: number) => number }
type DragKind = "pan" | "box" | "split" | "horizon";

const GROUP_LIMIT = 1000;
const AGG_OPTS: [TsAgg, string][] = [["sum", "sum"], ["mean", "mean"], ["twmean", "time-weighted mean"], ["median", "median"], ["min", "min"], ["max", "max"], ["first", "first"], ["last", "last"], ["count", "count of rows"]];
const GAP_OPTS: [TsGaps, string, string][] = [
  ["smart", "filled smartly", "recommended: the usual pattern for short gaps, the nearby typical value for long ones"],
  ["local", "filled with the nearby typical value", "the median of the same time in the nearest cycles either side; follows the local level, best for long gaps"],
  ["lastcycle", "copied from the cycle before", "the same time one cycle earlier, e.g. the same hour last week"],
  ["seasonal", "filled with the usual pattern", "the typical shape on a line between the levels either side; best for gaps of a few periods"],
  ["interp", "interpolated", "a straight line between the periods either side"],
  ["last", "carried forward", "the last known value repeats; for levels that hold, such as prices or settings"],
  ["zero", "filled with zero", "an empty period counts as 0, as for sales"],
  ["leave", "left empty", "a break in the line; models still bridge it with the smart fill"],
];

export function createTimeSeriesPage(host: HTMLElement, options: TimeSeriesPageOptions): TimeSeriesPageHandle {
  // The series chart is shown in full on Patterns too; the fold link on that tab is there for anyone who wants the room back.
  host.classList.add("ts-page", "ts-chart-open");
  host.innerHTML = TEMPLATE;
  applyDataCss(host); // markup below writes data-css, never a style attribute (the deployed CSP blocks those)
  const ref = <T extends HTMLElement = HTMLElement>(name: string): T => {
    const el = host.querySelector<T>(`[data-ref="${name}"]`);
    if (!el) throw new Error(`time series page: missing ${name}`);
    return el;
  };
  const heroEl = ref("hero"), heroCanvas = ref<HTMLCanvasElement>("heroCanvas"), heroOverlay = ref<HTMLCanvasElement>("heroOverlay");
  const readoutEl = ref("readout"), navCanvas = ref<HTMLCanvasElement>("navCanvas"), decCanvas = ref<HTMLCanvasElement>("decCanvas"), decOverlay = ref<HTMLCanvasElement>("decOverlay");
  const POP = ref("popover");
  const heroBuf = document.createElement("canvas");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // ---------------------------------------------------------------- state
  let metas: readonly ColumnMeta[] = [];
  let dateColumn = -1, groupColumn = -1;
  // "" reads the Table; otherwise the id of the Pivot View whose periods are the series.
  let source = "";
  const viewSource = (): TsViewSource | undefined => (source === "" ? undefined : options.viewSources().find((v) => v.id === source));
  let cfg: TsConfig | null = null;
  let snap: TsSnapshot | null = null;
  let shape: SeriesShape | null = null;
  // Mixed-series warnings the person kept as they are (date|split|group), for this session.
  const keptMixed = new Set<string>();
  const ui: UiState = { mode: "explore", showSmooth: true, lastYear: false, showShift: true, ...storedBands(), model: "auto", metric: "mase", diff: false, diffLag: 0 };
  let INS: TsFinding[] = [];
  let view: [number, number] | null = null;
  let hoverIdx = -1, ghostModel: ModelKey | null = null, ghostArima: false | ArSlot = false;
  /** Which ARIMA run's forecast is on the chart (set by clicking its row, dot or card), or false for a page model. */
  let arimaShown: false | ArSlot = false;
  let pulse: { indices: number[]; rule: number | null; start: number } | null = null;
  let reveal = 1, revealStart = 0;
  let fade: { canvas: HTMLCanvasElement; start: number } | null = null;
  let viewAnim: { from: [number, number]; to: [number, number]; start: number; dur: number } | null = null;
  let allT: Float64Array | null = null;
  let tableOpen = false;
  let visible = false;
  // The table changed while the page was hidden: fetch when it is shown again.
  let stale = false;
  let inFlight = false, again = false, seq = 0;
  let afterFetch: (() => void) | null = null;

  // ---------------------------------------------------------------- data from the worker
  function dateColumns(): number[] { return metas.flatMap((m, i) => ((m.type === "date" || m.type === "datetime") && m.role !== "provenance" ? [i] : [])); }
  function groupColumns(): number[] {
    return metas.flatMap((m, i) => (m.role !== "provenance" && (m.type === "category" || m.type === "string" || m.type === "boolean") && m.stats.distinct >= 2 && m.stats.distinct <= GROUP_LIMIT ? [i] : []));
  }
  // The worker answers in well under half a second; if a request takes longer than this the
  // page says it is calculating (a pill with a spinning donut) instead of looking stuck.
  // Shorter waits show nothing, so quick changes do not flicker.
  const BUSY_AFTER_MS = 150;
  let busyTimer = 0;
  function setBusy(on: boolean): void {
    window.clearTimeout(busyTimer);
    if (on) busyTimer = window.setTimeout(() => { ref("busy").hidden = false; }, BUSY_AFTER_MS);
    else ref("busy").hidden = true;
  }
  function fetchSeries(): void {
    if (dateColumn < 0 && source === "") return;
    if (inFlight) { again = true; return; }
    inFlight = true;
    if (ref("busy").hidden) setBusy(true);
    const mine = ++seq;
    const sentDate = dateColumn, sentGroup = groupColumn, sentSource = source;
    options.request({ dateColumn, groupColumn, config: cfg, mode: ui.mode, source }).then((msg) => {
      inFlight = false;
      if (mine !== seq || sentDate !== dateColumn || sentGroup !== groupColumn || sentSource !== source) { if (again || mine !== seq) { again = false; fetchSeries(); } if (!inFlight) setBusy(false); return; }
      if (!msg || !msg.snapshot) {
        snap = null;
        showEmpty(msg?.error ?? "This column has too few readable dates to make a series.");
      } else {
        const first = snap === null || cfg === null;
        snap = msg.snapshot;
        nameYardstick(msg.snapshot);
        shape = msg.shape ?? null;
        cfg = msg.snapshot.cfg;
        // The holiday region chosen before comes back with each new series, once it can be applied.
        const wanted = storedHolidays();
        if (source === "" && wanted !== (cfg.holidays ?? "")) { cfg = { ...cfg, holidays: wanted }; again = true; }
        allT = null;
        INS = makeInsights();
        ensureArima();
        ref("empty").hidden = true;
        ref("body").hidden = false;
        if (first || !view) { layout(); view = clampView(ui.mode === "forecast" ? forecastView() : fullView()); }
        else view = clampView(view);
        const done = afterFetch;
        afterFetch = null;
        done?.();
        invalidate("ui", "stat", "nav", "panel", "ov");
      }
      if (again) { again = false; fetchSeries(); }
      if (!inFlight) setBusy(false);
    }).catch(() => { inFlight = false; if (again) { again = false; fetchSeries(); } if (!inFlight) setBusy(false); });
  }
  function showEmpty(html: string): void {
    ref("body").hidden = true;
    const empty = ref("empty");
    empty.hidden = false;
    empty.innerHTML = html;
  }
  /**
   * No date column: a card that says so in a headline, ticks off what the table has against what the page
   * needs, and offers the fixes this table allows (a text column of periods or dates, Year/Month/Day parts).
   */
  function showNoDates(period: { column: number; order: string; format: string; example: string } | null): void {
    ref("body").hidden = true;
    const empty = ref("empty");
    empty.hidden = false;
    const measures = measureColumnNames(metas);
    const dateText = dateLikeTextColumns(metas);
    const names = metas.map((m) => m.name.trim().toLowerCase());
    const hasParts = names.some((n) => /^(year|yr)s?$/.test(n)) && names.some((n) => /^(month|mon|mm)s?$/.test(n));
    const actions: EmptyAction[] = [];
    if (period !== null) {
      const name = metas[period.column]!.name;
      actions.push({
        label: `Use ${name} as dates`,
        title: `Reads values like ${period.example} as the first day of each period (${period.format})`,
        primary: true,
        run: () => options.onUseAsDate(period.column, period.order),
      });
    }
    for (const name of dateText.slice(0, 2)) {
      actions.push({ label: `Read ${name} as dates`, primary: actions.length === 0, run: () => options.onCommand(`date [${name}]`) });
    }
    if (hasParts) actions.push({ label: "Combine Year, Month, Day into a date", primary: actions.length === 0, run: () => options.onCommand("combine dates") });
    actions.push({ label: "Change a column's type…", title: "Pick a column and make it a Date", run: () => options.onCommand("type ") });
    const textDates = period !== null ? [metas[period.column]!.name, ...dateText] : dateText;
    empty.replaceChildren(
      emptyState({
        icon: EMPTY_ICONS.timeseries,
        title: "No dates in this table",
        lead: "Time Series follows a number over time (trend, seasons and a forecast), so it needs a column of dates.",
        needs: [
          {
            ok: false,
            label: "A date or date-time column",
            detail: textDates.length > 0
              ? `${listNames([...new Set(textDates)])} ${new Set(textDates).size === 1 ? "looks" : "look"} like dates but ${new Set(textDates).size === 1 ? "is" : "are"} read as text`
              : `none among the ${metas.length} columns`,
          },
          {
            ok: measures.length > 0,
            label: "A number to follow",
            detail: measures.length > 0 ? listNames(measures) : "none: rows per period are counted instead",
          },
        ],
        actions,
      }),
    );
  }
  /** A text column whose values are almost all months, quarters or years in one explicit format (the first such column). */
  async function periodColumn(): Promise<{ column: number; order: string; format: string; example: string } | null> {
    for (let i = 0; i < metas.length; i++) {
      const m = metas[i]!;
      if (m.type !== "string" && m.type !== "category") continue;
      const values = (await options.sampleValues(i).catch(() => [])).filter((v) => v.trim() !== "");
      if (values.length < 6) continue;
      const best = rankFormats(values)[0];
      if (!best || best.preset.time || best.hits < Math.min(200, values.length) * 0.9 || !/[MQ]/.test(best.preset.format)) continue;
      return { column: i, order: `fmt:${best.preset.format}`, format: best.preset.format, example: best.preset.example };
    }
    return null;
  }
  function setData(next: readonly ColumnMeta[], _resultCount: number): void {
    const prevName = dateColumn >= 0 ? metas[dateColumn]?.name : null;
    metas = next;
    const dates = dateColumns();
    if (source !== "" && viewSource() === undefined) { source = ""; groupColumn = -1; cfg = null; view = null; }
    if (source !== "") {
      if (visible) fetchSeries();
      else stale = true;
      return;
    }
    if (!dates.length) {
      dateColumn = -1;
      snap = null;
      showNoDates(null);
      const asked = metas;
      void periodColumn().then((period) => {
        if (!period || metas !== asked || dateColumn >= 0) return;
        showNoDates(period);
      });
      return;
    }
    const sameName = prevName === null ? -1 : dates.find((i) => metas[i].name === prevName) ?? -1;
    if (sameName < 0) { dateColumn = dates[0]; cfg = null; view = null; }
    else dateColumn = sameName;
    if (groupColumn >= 0 && !groupColumns().includes(groupColumn)) { groupColumn = -1; if (cfg) cfg = { ...cfg, group: -1 }; }
    if (visible) fetchSeries();
    else stale = true;
  }

  // ---------------------------------------------------------------- derived
  const A = () => (snap as TsSnapshot).A;
  const g = () => A().g;
  function proj(): Proj | null {
    if (!snap || ui.mode !== "forecast" || "error" in snap.models || !snap.futures) return null;
    const key = selectedModel(snap, ui);
    return key ? { T: snap.models.T, H: snap.models.H, f: snap.futures[key], key } : null;
  }
  const models = (): ModelRun | null => (snap && !("error" in snap.models) ? snap.models : null);

  // ---------------------------------------------------------------- time positions
  function lastIndex(): number {
    const M = models();
    if (ui.mode === "forecast" && M) return Math.max(A().n - 1, M.T + M.H - 1);
    return A().n - 1;
  }
  function times(): Float64Array {
    const M = models(), a = A();
    const last = Math.max(a.n - 1, M ? M.T + M.H - 1 : 0);
    if (!allT || allT.length !== last + 1) {
      allT = new Float64Array(last + 1);
      for (let i = 0; i <= last; i++) allT[i] = i < a.n ? a.t[i] : bucketStart((snap as TsSnapshot).table, a.g, i);
    }
    return allT;
  }
  function domain(): [number, number] { const T = times(); return [T[0], T[lastIndex()]]; }
  function nearestIndex(ms: number): number {
    const T = times(), last = lastIndex();
    let lo = 0, hi = last;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (T[mid] < ms) lo = mid + 1; else hi = mid; }
    if (lo > 0 && Math.abs(T[lo - 1] - ms) < Math.abs(T[lo] - ms)) lo--;
    return lo;
  }
  function minSpan(): number { const a = A(); return (a.t[Math.min(a.n - 1, 8)] - a.t[0]) || DAY * 7; }
  function clampView(v: [number, number]): [number, number] {
    const [d0, d1] = domain();
    const pad = (d1 - d0) * 0.015;
    const lo = d0 - pad, hi = d1 + pad;
    let span = Math.max(v[1] - v[0], minSpan());
    span = Math.min(span, hi - lo);
    let a = v[0];
    if (a < lo) a = lo;
    if (a + span > hi) a = hi - span;
    return [a, a + span];
  }
  function fullView(): [number, number] { const [d0, d1] = domain(); const pad = (d1 - d0) * 0.015; return [d0 - pad, d1 + pad]; }
  function forecastView(): [number, number] {
    const M = models();
    if (!M) return fullView();
    const T = times();
    // About five horizons of history before the split: a forecast is a visible part of the picture, not a sliver at its edge.
    const back = Math.round(Math.max(M.H * 2.5, Math.min(g().ctx * 1.5, M.H * 5)));
    return [T[Math.max(0, M.T - back)], T[M.T + M.H - 1] + (T[1] - T[0]) * 2];
  }

  // ---------------------------------------------------------------- colours
  let C: Colors = { bg: "#fff", panel: "#fff", panel2: "#eee", border: "#ccc", text: "#000", dim: "#666", accent: "#25e", forecast: "#73e", season2: "#08b", raw: "#789", danger: "#b22", warn: "#b50", grid: "#eee" };
  let FONT = "system-ui";
  const probe = document.createElement("span");
  probe.style.display = "none";
  host.append(probe);
  /** A token as rgb(), with var() chains resolved, so the canvas can fade it. */
  function token(name: string): string { probe.style.color = `var(${name})`; return getComputedStyle(probe).color || "#000"; }
  function readColors(): void {
    C = {
      bg: token("--bg"), panel: token("--panel"), panel2: token("--panel-2"), border: token("--border"), text: token("--text"), dim: token("--ts-dim"),
      accent: token("--accent"), forecast: token("--ts-forecast"), season2: token("--ts-season2"), raw: token("--ts-raw"), danger: token("--danger"), warn: token("--ts-warn"), grid: token("--ts-grid"),
    };
    FONT = getComputedStyle(host).fontFamily;
  }
  function rgba(color: string, a: number): string {
    const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(color);
    if (m) return `rgba(${m[1]},${m[2]},${m[3]},${a})`;
    const h = color.replace("#", "");
    const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  /** Most raw markers drawn at once; past this they would only smear, so the chart says to zoom. */
  const RAW_MARKER_CAP = 500;
  /**
   * The rows behind the line as small round markers, a lighter fill inside the outline.
   * Hidden (with a note) while more than RAW_MARKER_CAP sit in the view.
   */
  function drawRawRows(ctx: CanvasRenderingContext2D, raw: { t: Float64Array; v: Float64Array }, fromMs: number, toMs: number, X: (ms: number) => number, Y: (v: number) => number, color: string): void {
    let lo = 0, hi = raw.t.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (raw.t[mid] < fromMs) lo = mid + 1; else hi = mid; }
    const first = lo;
    hi = raw.t.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (raw.t[mid] <= toMs) lo = mid + 1; else hi = mid; }
    const count = lo - first;
    if (count === 0) return;
    if (count > RAW_MARKER_CAP) {
      ctx.save();
      ctx.font = font(11); ctx.fillStyle = C.dim; ctx.textAlign = "left";
      ctx.fillText(`${nf.format(count)} raw rows in view: zoom in to see each one`, geo.L + 8, geo.T + 14);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.fillStyle = rgba(color, 0.3); ctx.strokeStyle = rgba(color, 0.9); ctx.lineWidth = 1;
    for (let k = first; k < lo; k++) {
      ctx.beginPath(); ctx.arc(X(raw.t[k]), Y(raw.v[k]), 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
  const font = (px: number, weight = 400): string => `${weight} ${px}px ${FONT}`;
  const toneColor = (t: TsTone): string => ({ accent: C.accent, forecast: C.forecast, danger: C.danger, warn: C.warn, dim: C.dim })[t];

  // ---------------------------------------------------------------- geometry
  let geo = { w: 0, h: 0, L: 56, R: 130, T: 26, B: 44, pw: 0, ph: 0, dpr: 1, wide: true };
  let yScale = { min: 0, max: 1 };
  function sizeCanvas(cv: HTMLCanvasElement, w: number, h: number, dpr: number): void {
    const W = Math.max(1, Math.round(w * dpr)), Hh = Math.max(1, Math.round(h * dpr));
    if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; }
  }
  function layout(): void {
    const r = heroEl.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const wide = r.width >= 620;
    geo = { w: r.width, h: r.height, L: wide ? 58 : 44, R: wide ? 132 : 12, T: 30, B: 44, pw: 0, ph: 0, dpr, wide };
    geo.pw = Math.max(10, geo.w - geo.L - geo.R);
    geo.ph = Math.max(10, geo.h - geo.T - geo.B);
    for (const cv of [heroCanvas, heroOverlay, heroBuf]) sizeCanvas(cv, r.width, r.height, dpr);
    const n = (navCanvas.parentElement as HTMLElement).getBoundingClientRect();
    sizeCanvas(navCanvas, n.width, n.height, dpr);
    const d = (decCanvas.parentElement as HTMLElement).getBoundingClientRect();
    if (d.width > 0) { sizeCanvas(decCanvas, d.width, d.height, dpr); sizeCanvas(decOverlay, d.width, d.height, dpr); }
  }
  const V = (): [number, number] => view ?? [0, 1];
  const X = (ms: number): number => geo.L + ((ms - V()[0]) / (V()[1] - V()[0])) * geo.pw;
  const Y = (v: number): number => geo.T + geo.ph - ((v - yScale.min) / (yScale.max - yScale.min || 1)) * geo.ph;
  const invX = (px: number): number => V()[0] + ((px - geo.L) / geo.pw) * (V()[1] - V()[0]);

  function timeTicks(v0: number, v1: number, width: number): { ticks: { ms: number; label: string }[]; majors: { ms: number; label: string }[]; ctx: string } {
    const start = (snap as TsSnapshot).table.start;
    const spanDays = (v1 - v0) / DAY;
    const max = Math.max(3, Math.floor(width / 64));
    const units: [number, "h" | "d" | "m" | "y", number][] = [[1, "h", 1 / 24], [2, "h", 2 / 24], [3, "h", 3 / 24], [6, "h", 6 / 24], [12, "h", 12 / 24], [1, "d", 1], [2, "d", 2], [7, "d", 7], [14, "d", 14], [1, "m", 30.4], [2, "m", 61], [3, "m", 91], [6, "m", 182], [1, "y", 365], [2, "y", 730], [5, "y", 1826], [10, "y", 3652], [25, "y", 9131], [50, "y", 18262], [100, "y", 36525]];
    let u = units[units.length - 1];
    for (const cand of units) if (spanDays / cand[2] <= max) { u = cand; break; }
    const ticks: { ms: number; label: string }[] = [], majors: { ms: number; label: string }[] = [];
    const d0 = new Date(v0);
    if (u[1] === "h") {
      const st = u[0] * 3_600_000;
      for (let ms = Math.ceil(v0 / st) * st; ms <= v1; ms += st) if (ms % DAY) ticks.push({ ms, label: dfTime.format(new Date(ms)) });
      for (let ms = Math.ceil(v0 / DAY) * DAY; ms <= v1; ms += DAY) majors.push({ ms, label: dfDM.format(new Date(ms)) });
      return { ticks, majors, ctx: dfDM.format(new Date(Math.max(v0, start))) };
    }
    if (u[1] === "d") {
      for (let ms = Math.ceil((v0 - start) / (DAY * u[0])) * DAY * u[0] + start; ms <= v1; ms += DAY * u[0]) ticks.push({ ms, label: String(new Date(ms).getUTCDate()) });
      for (let mm = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1); mm <= v1; mm = Date.UTC(new Date(mm).getUTCFullYear(), new Date(mm).getUTCMonth() + 1, 1)) majors.push({ ms: mm, label: dfMonShort.format(new Date(mm)) });
      return { ticks, majors, ctx: dfMonShort.format(new Date(Math.max(v0, start))) };
    }
    if (u[1] === "m") {
      const mo = Math.ceil((d0.getUTCMonth() + 1) / u[0]) * u[0];
      for (let ms = Date.UTC(d0.getUTCFullYear(), mo, 1); ms <= v1; ) {
        const dt = new Date(ms);
        ticks.push({ ms, label: dt.toLocaleString("en-GB", { month: "short", timeZone: "UTC" }) });
        ms = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + u[0], 1);
      }
      for (let yy = d0.getUTCFullYear() + 1; Date.UTC(yy, 0, 1) <= v1; yy++) majors.push({ ms: Date.UTC(yy, 0, 1), label: String(yy) });
      return { ticks, majors, ctx: String(new Date(Math.max(v0, start)).getUTCFullYear()) };
    }
    const k = u[0];
    for (let yy = Math.ceil((d0.getUTCFullYear() + 1) / k) * k; Date.UTC(yy, 0, 1) <= v1; yy += k) ticks.push({ ms: Date.UTC(yy, 0, 1), label: String(yy) });
    return { ticks, majors: [], ctx: "" };
  }

  // ---------------------------------------------------------------- hero (static layer)
  function visibleRange(): [number, number] {
    const T = times(), last = lastIndex(), v = V();
    let a = 0, b = last;
    while (a < last && T[a + 1] < v[0]) a++;
    while (b > 0 && T[b - 1] > v[1]) b--;
    return [a, b];
  }
  function linePath(ctx: CanvasRenderingContext2D, i0: number, i1: number, get: (i: number) => number): void {
    const T = times();
    let open = false;
    ctx.beginPath();
    for (let i = i0; i <= i1; i++) {
      const v = get(i);
      if (!(v === v)) { open = false; continue; }
      const x = X(T[i]), y = Y(v);
      if (open) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      open = true;
    }
  }
  function pill(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, bg: string, fg: string, align: "center" | "left" | "right", border?: string): void {
    ctx.font = font(11, 600);
    const w = ctx.measureText(text).width + 14, h = 18;
    let left = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    left = Math.max(2, Math.min(geo.w - w - 2, left));
    ctx.beginPath(); ctx.roundRect(left, y - h / 2, w, h, 9);
    ctx.fillStyle = bg; ctx.fill();
    if (border) { ctx.strokeStyle = border; ctx.lineWidth = 1.25; ctx.stroke(); }
    ctx.fillStyle = fg; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(text, left + 7, y + 0.5);
    ctx.textBaseline = "alphabetic";
  }
  function renderHero(): void {
    const ctx = heroBuf.getContext("2d");
    if (!ctx || !snap) return;
    ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);
    ctx.clearRect(0, 0, geo.w, geo.h);
    const s = snap, a = s.A, SM = s.smooth, D = s.dec, T = times(), M = models();
    const [i0, i1] = visibleRange();
    const N = a.modelN, n = a.n, mode = ui.mode;
    const P = proj();
    const split = P ? P.T : -1;
    let lo = Infinity, hi = -Infinity;
    const take = (v: number): void => { if (v === v) { if (v < lo) lo = v; if (v > hi) hi = v; } };
    const dl = diffLag();
    for (let i = i0; i <= Math.min(i1, n - 1); i++) {
      if (P && i >= split && i >= N) continue;
      take(heroVal(i));
      if (mode === "explore" && !dl && ui.showSmooth && i < N) take(SM[i]);
      if (mode === "explore" && !dl && ui.lastYear && i - a.g.ly >= 0) take(a.y[i - a.g.ly]);
      if (mode === "decompose" && D.dec && i < N) take(D.dec.trend[i]);
    }
    if (P) for (let h = 0; h < P.H; h++) {
      const i = split + h;
      if (i < i0 || i > i1) continue;
      take(P.f.F[h]);
      const widest = bandsOf(P.f, a.nonNeg)[ui.outer > 0 ? "outer" : "inner"];
      take(widest.hi[h]);
      take(widest.lo[h]);
    }
    if (lo === Infinity) { lo = 0; hi = 1; }
    if (dl) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (lo >= 0 && lo < 0.45 * hi) lo = 0;
    const pad = (hi - lo) * 0.08 || 1;
    yScale = { min: lo === 0 ? 0 : lo - pad, max: hi + pad };

    ctx.font = font(11);
    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    for (const v of niceTicks(yScale.min, yScale.max, geo.ph > 240 ? 5 : 4)) {
      const y = Math.round(Y(v)) + 0.5;
      ctx.strokeStyle = v === 0 ? C.border : C.grid; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(geo.L, y); ctx.lineTo(geo.L + geo.pw, y); ctx.stroke();
      ctx.fillStyle = C.dim; ctx.fillText(compact(v), geo.L - 8, y);
    }
    const tt = timeTicks(V()[0], V()[1], geo.pw);
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    const axisY = geo.T + geo.ph;
    ctx.strokeStyle = C.border;
    ctx.beginPath(); ctx.moveTo(geo.L, axisY + 0.5); ctx.lineTo(geo.L + geo.pw, axisY + 0.5); ctx.stroke();
    ctx.fillStyle = C.dim;
    for (const tk of tt.ticks) {
      const x = X(tk.ms);
      if (x < geo.L - 1 || x > geo.L + geo.pw + 1) continue;
      ctx.fillRect(Math.round(x), axisY, 1, 4);
      ctx.fillText(tk.label, x, axisY + 16);
    }
    ctx.font = font(11, 600); ctx.fillStyle = C.text;
    let ctxShown = false;
    for (const mj of tt.majors) {
      const x = X(mj.ms);
      if (x < geo.L || x > geo.L + geo.pw) continue;
      ctx.strokeStyle = C.border;
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, axisY); ctx.lineTo(Math.round(x) + 0.5, axisY + 34); ctx.stroke();
      ctx.textAlign = "left"; ctx.fillText(mj.label, x + 4, axisY + 33);
      if (x - geo.L < 70) ctxShown = true;
    }
    if (tt.ctx && !ctxShown) { ctx.textAlign = "left"; ctx.fillText(tt.ctx, geo.L, axisY + 33); }
    ctx.font = font(11);

    ctx.save();
    ctx.beginPath(); ctx.rect(geo.L, geo.T - 6, geo.pw, geo.ph + 6); ctx.clip();
    if (P) {
      const xs = X(T[split - 1]);
      ctx.fillStyle = rgba(C.forecast, 0.05);
      ctx.fillRect(xs, geo.T - 6, geo.L + geo.pw - xs, geo.ph + 6);
    }
    if (a.partial[n - 1]) {
      const xa = X(T[n - 1]), xb = X(bucketStart(s.table, a.g, n));
      ctx.save();
      ctx.beginPath(); ctx.rect(xa, geo.T, xb - xa, geo.ph); ctx.clip();
      ctx.strokeStyle = rgba(C.raw, 0.25);
      for (let x = xa - geo.ph; x < xb; x += 6) { ctx.beginPath(); ctx.moveTo(x, geo.T + geo.ph); ctx.lineTo(x + geo.ph, geo.T); ctx.stroke(); }
      ctx.restore();
    }
    const shift = (mode === "explore" && !dl) || mode === "decompose" ? trendShift(s, ui) : null;
    if (shift) {
      const x = Math.round(X(T[shift.k])) + 0.5;
      ctx.strokeStyle = rgba(C.warn, 0.7); ctx.setLineDash([3, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, geo.T - 4); ctx.lineTo(x, geo.T + geo.ph); ctx.stroke(); ctx.setLineDash([]);
    }
    const rawEnd = Math.min(n - 1, N - 1);
    const histEnd = P ? split - 1 : N - 1;
    const raw = (i: number): number => heroVal(i);
    const emphasis = mode !== "explore" || !!dl || !ui.showSmooth || (a.g.unit !== "day" && a.g.unit !== "min");
    if (dl) {
      const z = Math.round(Y(0)) + 0.5;
      ctx.strokeStyle = rgba(C.text, 0.5); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(geo.L, z); ctx.lineTo(geo.L + geo.pw, z); ctx.stroke();
    }
    if (mode === "explore" && !dl && ui.lastYear) {
      ctx.strokeStyle = rgba(C.dim, 0.75); ctx.setLineDash([4, 3]); ctx.lineWidth = 1.25;
      linePath(ctx, Math.max(i0, a.g.ly), Math.min(i1, n - 1), (i) => a.y[i - a.g.ly]);
      ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    // The estimated shift: a straight trend on each side of the break, over the data.
    if (shift) {
      ctx.strokeStyle = C.warn; ctx.lineWidth = 2.5; ctx.setLineDash([7, 4]);
      for (const sg of shift.segs) { ctx.beginPath(); ctx.moveTo(X(T[sg.i0]), Y(sg.at(sg.i0))); ctx.lineTo(X(T[sg.i1]), Y(sg.at(sg.i1))); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = emphasis ? C.text : rgba(C.raw, 0.75);
    ctx.globalAlpha = mode === "explore" && !dl && ui.showSmooth && emphasis ? 0.5 : emphasis ? 0.85 : 1;
    ctx.lineWidth = emphasis ? 1.5 : 1;
    linePath(ctx, i0, Math.min(i1, histEnd), raw);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (a.raw && !dl) drawRawRows(ctx, a.raw, T[i0], bucketStart(s.table, a.g, Math.min(i1, histEnd) + 1), X, Y, emphasis ? C.text : C.raw);
    if (a.partial[n - 1] && N === n - 1 && !P && !dl) {
      ctx.setLineDash([2, 3]); ctx.strokeStyle = C.dim; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(T[n - 2]), Y(a.y[n - 2])); ctx.lineTo(X(T[n - 1]), Y(a.y[n - 1])); ctx.stroke(); ctx.setLineDash([]);
    }
    if (P && split < rawEnd + 1) {
      ctx.strokeStyle = rgba(C.text, 0.45); ctx.lineWidth = 1.25;
      linePath(ctx, Math.max(i0, split - 1), Math.min(i1, rawEnd), raw);
      ctx.stroke();
    }
    if (mode === "explore" && !dl && ui.showSmooth) {
      ctx.strokeStyle = C.accent; ctx.lineWidth = 2.5;
      linePath(ctx, i0, Math.min(i1, N - 1), (i) => SM[i]);
      ctx.stroke();
    }
    const dec = D.dec;
    if (mode === "decompose" && dec) {
      ctx.strokeStyle = C.accent; ctx.lineWidth = 2.5;
      linePath(ctx, i0, Math.min(i1, N - 1), (i) => dec.trend[i]);
      ctx.stroke();
    }
    if (P && s.futures) {
      const xs0 = X(T[split - 1]), y0 = a.yModel[split - 1];
      const xEnd = X(T[split + P.H - 1]);
      const clipX = xs0 + (xEnd - xs0) * reveal;
      ctx.save();
      ctx.beginPath(); ctx.rect(geo.L, geo.T - 6, clipX - geo.L, geo.ph + 6); ctx.clip();
      const FC = shownForecast(P).f;
      const band = (blo: ArrayLike<number>, bhi: ArrayLike<number>, alpha: number): void => {
        const grad = ctx.createLinearGradient(xs0, 0, xEnd, 0);
        grad.addColorStop(0, rgba(C.forecast, alpha));
        grad.addColorStop(1, rgba(C.forecast, alpha * 0.45));
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.moveTo(xs0, Y(y0));
        for (let h = 0; h < P.H; h++) ctx.lineTo(X(T[split + h]), Y(bhi[h]));
        for (let h = P.H - 1; h >= 0; h--) ctx.lineTo(X(T[split + h]), Y(blo[h]));
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba(C.forecast, 0.45); ctx.lineWidth = 0.75;
        for (const arr of [bhi, blo]) { ctx.beginPath(); ctx.moveTo(xs0, Y(y0)); for (let h = 0; h < P.H; h++) ctx.lineTo(X(T[split + h]), Y(arr[h])); ctx.stroke(); }
      };
      const shownBands = bandsOf(FC, a.nonNeg);
      if (ui.outer > 0) band(shownBands.outer.lo, shownBands.outer.hi, 0.13);
      band(shownBands.inner.lo, shownBands.inner.hi, 0.26);
      if (FC !== P.f) {
        // The model Auto would show, kept faint behind the ARIMA run on screen.
        ctx.strokeStyle = C.dim; ctx.setLineDash([2, 3]); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(xs0, Y(y0)); for (let h = 0; h < P.H; h++) ctx.lineTo(X(T[split + h]), Y(P.f.F[h])); ctx.stroke(); ctx.setLineDash([]);
      }
      if (ghostModel && ghostModel !== P.key) {
        const gf = s.futures[ghostModel];
        ctx.strokeStyle = C.dim; ctx.setLineDash([2, 3]); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(xs0, Y(y0)); for (let h = 0; h < P.H; h++) ctx.lineTo(X(T[split + h]), Y(gf.F[h])); ctx.stroke(); ctx.setLineDash([]);
      }
      if (ghostArima) {
        const ar = arimaLive(ghostArima);
        if (ar && ar.forecast.F.length >= P.H) {
          ctx.strokeStyle = C.dim; ctx.setLineDash([2, 3]); ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(xs0, Y(y0)); for (let h = 0; h < P.H; h++) ctx.lineTo(X(T[split + h]), Y(ar.forecast.F[h]!)); ctx.stroke(); ctx.setLineDash([]);
        }
      }
      ctx.strokeStyle = C.forecast; ctx.lineWidth = 2.25; ctx.setLineDash([7, 4]);
      ctx.beginPath(); ctx.moveTo(xs0, Y(y0)); for (let h = 0; h < P.H; h++) ctx.lineTo(X(T[split + h]), Y(FC.F[h])); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
      if (split < N) {
        for (let h = 0; h < P.H && split + h < N; h++) {
          const v = a.y[split + h];
          if (!(v === v)) continue;
          const out = v < shownBands.inner.lo[h] || v > shownBands.inner.hi[h];
          ctx.beginPath(); ctx.arc(X(T[split + h]), Y(v), out ? 3.6 : 2.4, 0, Math.PI * 2);
          if (out) { ctx.strokeStyle = C.danger; ctx.lineWidth = 1.5; ctx.stroke(); }
          else { ctx.fillStyle = rgba(C.text, 0.6); ctx.fill(); }
        }
      }
    }
    if (i1 - i0 + 1 <= 90) {
      ctx.fillStyle = emphasis ? C.text : C.raw;
      for (let i = i0; i <= Math.min(i1, histEnd); i++) if (a.y[i] === a.y[i] && !a.filled[i]) { ctx.beginPath(); ctx.arc(X(T[i]), Y(a.y[i]), 2.2, 0, Math.PI * 2); ctx.fill(); }
    }
    for (let i = i0; i <= Math.min(i1, n - 1); i++) {
      if (!(a.filled[i] || (a.partial[i] && i === n - 1))) continue;
      if (!(a.y[i] === a.y[i])) continue;
      ctx.beginPath(); ctx.arc(X(T[i]), Y(a.y[i]), 3.4, 0, Math.PI * 2);
      ctx.fillStyle = C.panel; ctx.fill(); ctx.strokeStyle = C.dim; ctx.lineWidth = 1.5; ctx.stroke();
    }
    if ((mode === "explore" || mode === "decompose") && dec) {
      ctx.strokeStyle = C.danger; ctx.lineWidth = 1.75;
      for (const i of D.anomalies) {
        if (i < i0 || i > i1) continue;
        ctx.beginPath(); ctx.arc(X(T[i]), Y(a.y[i]), 6.5, 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.restore();

    if (P && M) {
      const xs = X(T[P.T - 1]);
      if (xs >= geo.L && xs <= geo.L + geo.pw) {
        ctx.strokeStyle = C.forecast; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(Math.round(xs) + 0.5, geo.T - 8); ctx.lineTo(Math.round(xs) + 0.5, geo.T + geo.ph); ctx.stroke();
        const label = M.T < a.modelN ? "Backtest from " + shortPeriod(a.g, T[split]) : "Forecast";
        pill(ctx, xs, geo.T - 18, label + "  ⇆", C.forecast, C.panel, "center");
      }
      const xe = X(T[split + P.H - 1]);
      if (xe >= geo.L - 2 && xe <= geo.L + geo.pw + 2) pill(ctx, xe, geo.T + geo.ph - 14, `${P.H} ${P.H === 1 ? a.g.noun : a.g.nouns.split(" ").pop()}  ⇆`, C.panel, C.forecast, "center", C.forecast);
    }
    if (shift) {
      const xs = X(T[shift.k]);
      if (xs >= geo.L && xs <= geo.L + geo.pw) pill(ctx, xs, geo.T - 18, `Trend shift ${shortPeriod(a.g, T[shift.k])}: ${shift.text}`, C.warn, C.panel, xs > geo.L + geo.pw * 0.7 ? "right" : "left");
    }
    if (geo.wide) {
      const labels: { y: number; color: string; text: string; val: string }[] = [];
      const lastIn = (get: (i: number) => number, end: number): { i: number; v: number } | null => { for (let i = Math.min(i1, end); i >= i0; i--) { const v = get(i); if (v === v) return { i, v }; } return null; };
      const word = s.cfg.agg === "count" ? "rows" : s.cfg.measure ?? "";
      const r = lastIn(raw, histEnd);
      if (r) labels.push({ y: Y(r.v), color: emphasis ? C.text : C.dim, text: word.length > 18 ? word.slice(0, 17) + "…" : word, val: compact(r.v) });
      if (mode === "explore" && ui.showSmooth) { const sm = lastIn((i) => SM[i], N - 1); if (sm) labels.push({ y: Y(sm.v), color: C.accent, text: `${s.cfg.smoothW}-${a.g.noun.split(" ").pop()} ${s.cfg.smoothStat}`, val: compact(sm.v) }); }
      if (mode === "decompose" && dec) { const tr = lastIn((i) => dec.trend[i], N - 1); if (tr) labels.push({ y: Y(tr.v), color: C.accent, text: "Trend", val: compact(tr.v) }); }
      if (P) {
        const h = Math.min(P.H - 1, Math.max(0, i1 - split));
        if (split + h >= i0) { const fv = shownForecast(P).f.F[h]; labels.push({ y: Y(fv), color: C.forecast, text: "Forecast " + shortPeriod(a.g, T[split + h]), val: compact(fv) }); }
      }
      labels.sort((p, q) => p.y - q.y);
      for (let k = 1; k < labels.length; k++) if (labels[k].y - labels[k - 1].y < 30) labels[k].y = labels[k - 1].y + 30;
      const x = geo.L + geo.pw + 10;
      for (const lb of labels) {
        ctx.textAlign = "left"; ctx.fillStyle = lb.color;
        ctx.font = font(11); ctx.fillText(lb.text, x, lb.y - 3);
        ctx.font = font(13, 600); ctx.fillText(lb.val, x, lb.y + 12);
      }
    }
  }
  function compose(now: number): void {
    const ctx = heroCanvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, heroCanvas.width, heroCanvas.height);
    if (fade) {
      const t = Math.min(1, (now - fade.start) / 200);
      ctx.globalAlpha = t; ctx.drawImage(heroBuf, 0, 0);
      ctx.globalAlpha = 1 - t; ctx.drawImage(fade.canvas, 0, 0);
      ctx.globalAlpha = 1;
      if (t >= 1) fade = null;
    } else ctx.drawImage(heroBuf, 0, 0);
  }
  function startFade(): void {
    if (reduceMotion.matches || !heroCanvas.width) return;
    const c = document.createElement("canvas");
    c.width = heroCanvas.width; c.height = heroCanvas.height;
    c.getContext("2d")?.drawImage(heroCanvas, 0, 0);
    fade = { canvas: c, start: performance.now() };
  }

  // ---------------------------------------------------------------- hero overlay and readout
  function renderOverlay(now: number): void {
    const ctx = heroOverlay.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);
    ctx.clearRect(0, 0, geo.w, geo.h);
    if (!snap) return;
    const a = snap.A, T = times();
    if (drag && drag.kind === "box" && drag.x1 != null) {
      const left = Math.min(drag.x0, drag.x1), w = Math.abs(drag.x1 - drag.x0);
      ctx.fillStyle = rgba(C.accent, 0.12); ctx.fillRect(left, geo.T, w, geo.ph);
      ctx.strokeStyle = rgba(C.accent, 0.6); ctx.lineWidth = 1; ctx.strokeRect(Math.round(left) + 0.5, geo.T + 0.5, Math.round(w), geo.ph - 1);
    }
    if (pulse) {
      const t = Math.max(0, (now - pulse.start) / 1600);
      if (t >= 1) pulse = null;
      else {
        const ph = (t * 2) % 1;
        ctx.strokeStyle = rgba(C.danger, 1 - ph); ctx.lineWidth = 2;
        for (const i of pulse.indices) {
          const x = X(T[i]); if (x < geo.L || x > geo.L + geo.pw) continue;
          ctx.beginPath(); ctx.arc(x, Y(a.y[i]), 8 + 10 * ph, 0, Math.PI * 2); ctx.stroke();
        }
        if (pulse.rule != null) { const x = X(T[pulse.rule]); ctx.fillStyle = rgba(C.accent, 0.18 * (1 - t)); ctx.fillRect(x - 10, geo.T, 20, geo.ph); }
      }
    }
    if (ui.mode === "decompose") renderDecOverlay();
    if (hoverIdx < 0) { readoutEl.hidden = true; return; }
    const i = hoverIdx, x = X(T[i]);
    if (x < geo.L - 1 || x > geo.L + geo.pw + 1) { readoutEl.hidden = true; return; }
    ctx.strokeStyle = rgba(C.text, 0.35); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, geo.T - 4); ctx.lineTo(Math.round(x) + 0.5, geo.T + geo.ph); ctx.stroke();
    const dot = (v: number, color: string): void => { if (!(v === v)) return; ctx.beginPath(); ctx.arc(x, Y(v), 4.5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = C.panel; ctx.lineWidth = 2; ctx.stroke(); };
    const P = proj();
    const h = P ? i - P.T : -1;
    if (i < a.n) dot(heroVal(i), C.text);
    if (ui.mode === "explore" && ui.showSmooth && i < a.modelN) dot(snap.smooth[i], C.accent);
    if (ui.mode === "decompose" && snap.dec.dec && i < a.modelN) dot(snap.dec.dec.trend[i], C.accent);
    if (P && h >= 0 && h < P.H) dot(P.f.F[h], C.forecast);
    renderReadout(i, x);
  }
  function renderReadout(i: number, x: number): void {
    const s = snap as TsSnapshot, a = s.A, gr = a.g, T = times(), cfgNow = s.cfg;
    const rows: [string | null, string, string][] = [];
    const P = proj();
    const h = P ? i - P.T : -1;
    const inP = !!P && h >= 0 && h < P.H;
    let note = "";
    if (i < a.n) {
      const v = a.y[i];
      rows.push([C.text, measureWord(s), full(v)]);
      const dl = diffLag();
      if (dl) rows.push([C.accent, `Change vs ${dl} ${nounFor(gr, dl)} earlier`, i - dl >= 0 ? signed(heroVal(i)) : "–"]);
      if (ui.mode === "explore" && ui.showSmooth && i < a.modelN) rows.push([C.accent, `${cfgNow.smoothW}-${gr.noun.split(" ").pop()} ${cfgNow.smoothStat}`, full(s.smooth[i])]);
      const cp1 = i > 0 ? chg(s, v, a.y[i - 1]) : null, cpy = i - gr.ly >= 0 ? chg(s, v, a.y[i - gr.ly]) : null;
      if (!inP && cp1) rows.push([null, "vs previous", cp1.text]);
      if (!inP && cpy) rows.push([null, `vs ${gr.lyAgo}`, cpy.text]);
      const dec = s.dec.dec;
      if (ui.mode === "decompose" && dec && i < a.modelN) {
        rows.push([C.accent, "Trend", full(dec.trend[i])]);
        rows.push([null, "Seasonal", signed(dec.seasonal[i])]);
        rows.push([null, "Remainder", signed(dec.rem[i])]);
      }
      const fill = GAP_OPTS.find((o) => o[0] === cfgNow.gaps)?.[1] ?? "filled";
      if (a.filled[i]) note = `No rows in this ${gr.noun}; ${fill}.`;
      else if (!(a.y[i] === a.y[i])) note = `No rows in this ${gr.noun}.`;
      else if (a.partial[i]) note = `Partial ${gr.noun}: the data covers about ${Math.round(a.partShare[i] * 100)}% of it.`;
      else if (a.coverage[i] < 0.9) note = `${a.missing[i]} of ${Math.round(a.expected[i])} expected slots have no rows.`;
      if ((ui.mode === "explore" || ui.mode === "decompose") && dec && s.dec.anomalies.includes(i)) note = (note ? note + " " : "") + `<span class="ts-flag">Unusual: ${chg(s, a.y[i], dec.trend[i] + dec.seasonal[i])?.text ?? "–"} vs expected.</span>`;
    }
    if (inP && P) {
      rows.push([C.forecast, "Forecast", full(P.f.F[h])]);
      const tb = bandsOf(P.f, a.nonNeg);
      rows.push([null, `${levelText(ui.inner)}% range`, `${compact(tb.inner.lo[h])} to ${compact(tb.inner.hi[h])}`]);
      if (ui.outer > 0) rows.push([null, `${levelText(ui.outer)}% range`, `${compact(tb.outer.lo[h])} to ${compact(tb.outer.hi[h])}`]);
      if (i < a.modelN && a.y[i] === a.y[i]) note = `Held out: actual ${full(a.y[i])}, ${a.y[i] >= tb.inner.lo[h] && a.y[i] <= tb.inner.hi[h] ? "inside" : "outside"} the ${levelText(ui.inner)}% band.`;
    }
    const rowsHtml = rows.map(([c, k, v]) => `<div class="ts-row"><span>${c ? `<i class="ts-sw" data-css="background:${c}"></i>` : ""}${k}</span><span>${v}</span></div>`).join("");
    const click = i < a.n ? `<div class="ts-rnote">Click to show these ${nf.format(a.rows[i])} rows in the Table.</div>` : "";
    readoutEl.innerHTML = `<h4>${periodLabel(gr, T[i])}</h4>${rowsHtml}${note ? `<div class="ts-rnote">${note}</div>` : ""}${click}`;
    readoutEl.hidden = false;
    const rw = readoutEl.offsetWidth;
    let left = x + 14;
    if (left + rw > geo.w - 4) left = x - rw - 14;
    readoutEl.style.transform = `translate(${Math.round(Math.max(4, left))}px, ${Math.round(geo.T)}px)`;
  }

  // ---------------------------------------------------------------- navigator
  function renderNav(): void {
    const r = (navCanvas.parentElement as HTMLElement).getBoundingClientRect();
    const w = r.width, h = r.height;
    const ctx = navCanvas.getContext("2d");
    if (!ctx || !snap) return;
    ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const a = snap.A, T = times();
    const [d0, d1] = fullView();
    const nx = (ms: number): number => ((ms - d0) / (d1 - d0)) * w;
    let hi = -Infinity;
    for (let i = 0; i < a.n; i++) { const v = a.y[i]; if (v === v) hi = Math.max(hi, v); }
    const P = proj();
    if (P) for (let k = 0; k < P.H; k++) hi = Math.max(hi, P.f.F[k]);
    const ny = (v: number): number => h - 3 - (v / (hi || 1)) * (h - 8);
    ctx.fillStyle = C.panel2;
    ctx.beginPath(); ctx.roundRect(0, 0, w, h, 6); ctx.fill();
    ctx.beginPath(); ctx.moveTo(nx(T[0]), h);
    for (let i = 0; i < a.n; i++) if (a.y[i] === a.y[i]) ctx.lineTo(nx(T[i]), ny(a.y[i]));
    ctx.lineTo(nx(T[a.n - 1]), h); ctx.closePath();
    ctx.fillStyle = rgba(C.accent, 0.22); ctx.fill();
    if (P) {
      ctx.strokeStyle = C.forecast; ctx.setLineDash([3, 2]);
      ctx.beginPath(); ctx.moveTo(nx(T[P.T - 1]), ny(a.yModel[P.T - 1]));
      for (let k = 0; k < P.H; k++) ctx.lineTo(nx(T[P.T + k]), ny(P.f.F[k]));
      ctx.stroke(); ctx.setLineDash([]);
    }
    const v = V(), left = Math.max(0, nx(v[0])), right = Math.min(w, nx(v[1]));
    ctx.fillStyle = rgba(C.bg, 0.6);
    ctx.fillRect(0, 0, left, h); ctx.fillRect(right, 0, w - right, h);
    ctx.strokeStyle = C.accent; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(left + 0.75, 0.75, Math.max(4, right - left - 1.5), h - 1.5, 5); ctx.stroke();
    ctx.fillStyle = C.accent;
    for (const x of [left, right]) { ctx.beginPath(); ctx.roundRect(x - 2.5, h / 2 - 9, 5, 18, 2.5); ctx.fill(); }
  }

  // ---------------------------------------------------------------- decomposition rows
  let decRows: DecRow[] | null = null;
  function renderDec(): void {
    if (ui.mode !== "decompose" || !snap) return;
    const r = (decCanvas.parentElement as HTMLElement).getBoundingClientRect();
    if (!r.width) return;
    const ctx = decCanvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    const s = snap, d = s.dec.dec, a = s.A;
    if (!d) { ctx.fillStyle = C.dim; ctx.font = font(13); ctx.fillText(`Needs at least two full seasons of ${a.g.nouns} to separate trend from season.`, 16, 30); return; }
    const T = times(), N = a.modelN;
    const [i0, i1] = visibleRange();
    const parts = d.parts;
    const rowsDef: DecRow[] = [
      { name: "Trend", get: (i) => d.trend[i], color: C.accent, kind: "line" },
      ...(parts
        ? [{ name: "Daily cycle", get: (i: number) => parts.daily[i % parts.pd], color: C.forecast, kind: "line" as const, zero: true },
           { name: "Day of week, on top of the daily cycle", get: (i: number) => parts.weekly[i % (7 * parts.pd)], color: C.season2, kind: "line" as const, zero: true }]
        : [{ name: `Seasonal · ${seasonName(a.g, d)}`, get: (i: number) => d.seasonal[i], color: C.forecast, kind: "line" as const, zero: true }]),
      { name: "Remainder", get: (i) => d.rem[i], color: C.raw, kind: "bars", zero: true },
    ];
    const nr = rowsDef.length, gap = 10, top = 4, rh = (r.height - top - gap * (nr - 1) - 4) / nr;
    const z = s.dec.z;
    rowsDef.forEach((row, k) => {
      const y0 = top + k * (rh + gap);
      let lo = Infinity, hi = -Infinity;
      for (let i = i0; i <= Math.min(i1, N - 1); i++) { const v = row.get(i); if (v < lo) lo = v; if (v > hi) hi = v; }
      if (row.kind === "bars") { const lim = s.cfg.sens * s.dec.mad; lo = Math.min(lo, -lim); hi = Math.max(hi, lim); }
      if (row.zero) { const m = Math.max(Math.abs(lo), Math.abs(hi)) || 1; lo = -m; hi = m; }
      const padv = (hi - lo) * 0.1 || 1; lo -= padv; hi += padv;
      const yy = (v: number): number => y0 + rh - ((v - lo) / (hi - lo)) * rh;
      ctx.fillStyle = C.panel2; ctx.fillRect(geo.L, y0, geo.pw, rh);
      ctx.fillStyle = C.dim; ctx.font = font(11, 600); ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.fillText(row.name, geo.L + 8, y0 + 6);
      ctx.font = font(11); ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.fillText(compact(hi - padv), geo.L - 8, yy(hi - padv)); ctx.fillText(compact(lo + padv), geo.L - 8, yy(lo + padv));
      ctx.save(); ctx.beginPath(); ctx.rect(geo.L, y0, geo.pw, rh); ctx.clip();
      if (row.zero) { ctx.strokeStyle = C.border; ctx.beginPath(); ctx.moveTo(geo.L, Math.round(yy(0)) + 0.5); ctx.lineTo(geo.L + geo.pw, Math.round(yy(0)) + 0.5); ctx.stroke(); }
      if (row.kind === "bars") {
        const lim = s.cfg.sens * s.dec.mad;
        ctx.fillStyle = rgba(C.danger, 0.06);
        ctx.fillRect(geo.L, y0, geo.pw, yy(lim) - y0);
        ctx.fillRect(geo.L, yy(-lim), geo.pw, y0 + rh - yy(-lim));
        const bw = Math.max(1, Math.min(6, (geo.pw / (i1 - i0 + 1)) * 0.7));
        for (let i = i0; i <= Math.min(i1, N - 1); i++) {
          const v = row.get(i), x = X(T[i]);
          ctx.fillStyle = z && Math.abs(z[i]) >= s.cfg.sens ? C.danger : rgba(C.raw, 0.8);
          const p = yy(0), q = yy(v);
          ctx.fillRect(x - bw / 2, Math.min(p, q), bw, Math.max(1, Math.abs(q - p)));
        }
      } else {
        ctx.strokeStyle = row.color; ctx.lineWidth = 2;
        let open = false; ctx.beginPath();
        for (let i = i0; i <= Math.min(i1, N - 1); i++) { const x = X(T[i]), y = yy(row.get(i)); if (open) ctx.lineTo(x, y); else ctx.moveTo(x, y); open = true; }
        ctx.stroke();
      }
      ctx.restore();
      row.yy = yy;
    });
    decRows = rowsDef;
    ctx.textBaseline = "alphabetic";
  }
  function renderDecOverlay(): void {
    const r = (decOverlay.parentElement as HTMLElement).getBoundingClientRect();
    const ctx = decOverlay.getContext("2d");
    if (!r.width || !ctx || !snap) return;
    ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    if (hoverIdx < 0 || !decRows || hoverIdx >= snap.A.modelN) return;
    const x = X(times()[hoverIdx]);
    if (x < geo.L || x > geo.L + geo.pw) return;
    ctx.strokeStyle = rgba(C.text, 0.35);
    ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, r.height); ctx.stroke();
    for (const row of decRows) {
      if (!row.yy) continue;
      ctx.beginPath(); ctx.arc(x, row.yy(row.get(hoverIdx)), 4, 0, Math.PI * 2);
      ctx.fillStyle = row.kind === "bars" ? C.text : row.color; ctx.fill();
      ctx.strokeStyle = C.panel; ctx.lineWidth = 2; ctx.stroke();
    }
  }

  // ---------------------------------------------------------------- tokens and panels
  function tokenOpts(key: TokenKey): [string, string, string?][] {
    const s = snap as TsSnapshot, info = s.table;
    switch (key) {
      // A Pivot View's periods are read at its own grain, never aggregated a second time.
      case "grain": return source !== "" ? [[s.cfg.grain, GRAINS[s.cfg.grain].adj, "the Pivot View's grain"]] : GRAIN_ORDER.map((id) => [id, GRAINS[id].adj]);
      case "agg": return source !== "" ? AGG_OPTS.filter((o) => o[0] === "sum" || o[0] === "mean") : AGG_OPTS;
      case "measure": return info.columns.map((c) => [c.name, c.name, c.timeLike ? "counts time" : c.flag ? "0/1" : ""]);
      case "group": return [["-1", "all"], ...info.groups.map((r, k): [string, string] => [String(k), r])];
      case "gaps": return gapOpts(s);
      case "partial": return [["exclude", "left out", `${s.A.g.noun} left out of models`], ["include", "kept", "treated as complete"]];
      case "date": return dateColumns().map((i) => [String(i), metas[i].name]);
      case "groupBy": {
        const vs = viewSource();
        if (vs) return [["-1", "nothing"], ...vs.splits.map((d): [string, string] => [String(d.index), d.name])];
        return [["-1", "nothing"], ...groupColumns().map((i): [string, string, string] => [String(i), metas[i].name, `${metas[i].stats.distinct} values`])];
      }
      case "source": return [["", "Table", "the rows the Table's filters leave"], ...options.viewSources().map((v): [string, string, string] => [v.id, `Pivot View: ${v.name}`, `by ${v.timeName}`])];
      case "holidays": {
        // Nothing is chosen for the person; the browser's locale only marks the likeliest region.
        const guess = suggestRegion(navigator.language ?? "", Intl.DateTimeFormat().resolvedOptions().timeZone ?? "");
        return [["", "not set", "no holiday calendar"], ...HOLIDAY_REGIONS.map((r): [string, string, string] => [r.code, r.label, r.code === guess ? "your browser suggests this" : ""])];
      }
    }
  }
  // The holiday region and the first day of the week live in Settings, shared with the rest of the app.
  function storedHolidays(): string { return readSettings().holidays; }
  function saveHolidays(code: string): void { updateSettings({ holidays: code }); }
  let lastWeekStart = readSettings().weekStart;
  onSettingsChange((s) => {
    if (cfg && (cfg.holidays ?? "") !== s.holidays && source === "") change({ holidays: s.holidays });
    if (s.weekStart !== lastWeekStart) { lastWeekStart = s.weekStart; if (cfg) fetchSeries(); }
  });
  function tokValue(key: TokenKey): string {
    const c = cfg as TsConfig;
    switch (key) {
      case "grain": return c.grain;
      case "agg": return c.agg;
      case "measure": return c.measure ?? "";
      case "group": return String(c.group);
      case "gaps": return c.gaps;
      case "partial": return c.partial;
      case "date": return String(dateColumn);
      case "groupBy": return String(groupColumn);
      case "source": return source;
      case "holidays": return c.holidays ?? "";
    }
  }
  function tokText(key: TokenKey): string { const o = tokenOpts(key).find((x) => x[0] === tokValue(key)); return escapeHtml(o ? o[1] : ""); }
  const tok = (key: TokenKey): string => `<button type="button" class="ts-tok" data-tok="${key}" aria-haspopup="menu">${tokText(key)}</button>`;

  function renderUI(): void {
    if (!snap) return;
    const s = snap, a = s.A, gr = a.g, info = s.table, c = s.cfg;
    host.dataset.mode = ui.mode;
    const count = c.agg === "count";
    ref("sentence").innerHTML = `${tok("grain")} ${tok("agg")}${count ? "" : ` of ${tok("measure")}`}${info.groups.length > 1 ? ` for ${escapeHtml(info.groupCol ?? "")} ${tok("group")}` : ""}`;
    const vs = viewSource();
    const showSource = vs !== undefined || options.viewSources().length > 0;
    ref("subline").innerHTML = `${showSource ? `Source ${tok("source")} · ` : ""}${vs ? `Periods of <b>${escapeHtml(vs.timeName)}</b>` : `Dates from ${tok("date")}`} · split by ${tok("groupBy")} · ${nf.format(info.rows)} rows · ${dfDate.format(new Date(info.firstMs))} to ${dfDate.format(new Date(info.lastMs))} · gaps ${tok("gaps")} · partial last ${gr.noun} ${tok("partial")}${gr.unit === "min" || gr.unit === "day" || gr.unit === "week" ? ` · holidays ${tok("holidays")}` : ""}`;
    const mixed = renderMixed();
    renderSentinel();
    const across = !mixed && c.group < 0 && info.groups.length > 1 && !count && c.agg === "sum" ? ` That adds all ${info.groups.length} ${escapeHtml(info.groupCol ?? "")} values together; pick one if they measure the same thing.` : "";
    ref("why").innerHTML = vs
      ? `Each ${gr.noun} is ${escapeHtml(c.measure ?? "the value")} as the Pivot View <b>${escapeHtml(vs.name)}</b> worked it out; its periods are read as they are, not aggregated again. Edit the view and this series follows.${across}`
      : `Each ${gr.noun} is ${count ? "the number of rows that fall in it" : c.agg === "twmean" ? "the mean of the readings in it, each counted for as long as it held (until the next reading, at most three usual spacings)" : `the ${c.agg} of the rows that fall in it`}.${across} Click any highlighted word to change it. Uses the rows the Table's filters leave.`;
    heroOverlay.setAttribute("aria-label", `${ref("sentence").textContent ?? ""}. Left and right arrows step through periods, Enter shows the rows.`);

    const N = a.modelN, d = s.dec.dec;
    let li = N - 1;
    while (li > 0 && !(a.y[li] === a.y[li])) li--;
    // Only with more than a year behind it: exactly one year back is the first period, often a holiday or a part-recorded one.
    const v = a.y[li], prev = a.y[li - 1], ly = li - gr.ly >= 1 ? a.y[li - gr.ly] : NaN;
    const chip = (x: { v: number; text: string } | null): string => (x ? `<span class="ts-pill ${x.v > 0 ? "up" : x.v < 0 ? "down" : "flat"}">${x.text}</span>` : "");
    const cells: [string, string][] = [
      ...frequencyCell(),
      ["Periods", `${nf.format(a.n)} <small>${gr.nouns}${a.partial[a.n - 1] ? ", last partial" : ""}</small>`],
      // On a seasonal series the change on the period before is mostly the season, so it is shown with the season taken out.
      (() => {
        const seasonal = d && d.m > 1 && li >= 1 && prev === prev && li < N;
        const adj = seasonal ? chg(s, v - d.seasonal[li]!, prev - d.seasonal[li - 1]!) : null;
        return [`Latest full ${gr.noun}`, seasonal && adj ? `${compact(v)} ${chip(adj)} <small title="Change on the ${gr.noun} before is ${chg(s, v, prev)?.text ?? "–"} as it stands; the chip has the season taken out">seasonally adjusted</small>` : `${compact(v)} ${chip(chg(s, v, prev))}`] as [string, string];
      })(),
      [`vs ${gr.lyAgo}`, Number.isFinite(ly) ? `${chip(chg(s, v, ly))} <small>${compact(ly)}</small>` : "<small>not enough history</small>"],
    ];
    // One trend rate, with its window named; the same number the Trend finding quotes.
    const tr = d ? trendRate(s, d.trend) : null;
    if (tr) cells.push(["Trend", `${tr.text} <small>over ${tr.window}</small>`]);
    if (d) cells.push(["Season", `${seasonName(gr, d).replace(/^./, (ch) => ch.toUpperCase())} <small>strength ${d.fs.toFixed(2)}</small>`]);
    const key = selectedModel(s, ui);
    if (key) {
      const M0 = models(), sf = M0 && s.futures ? shownModel(s, M0) : null, gd = grade(ratioOf(s, key), key);
      cells.push(["Forecast", sf ? `<span${sf.mono ? ' class="ts-mono"' : ""}>${escapeHtml(sf.name)}</span> <span class="ts-pill ts-verdict ${sf.v.cls}">${sf.v.label}</span> <small>${escapeHtml(sf.v.why)}</small>` : `${MODEL_INFO[key].name} <span class="ts-pill ${gd.cls}">${gd.text}</span>`]);
    }
    ref("strip").innerHTML = cells.map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join("");

    const dlg = diffLag();
    // The line is drawn in the text colour, or in grey when a rolling mean sits over a daily or finer series (see the draw's `emphasis`).
    const rawGrey = ui.mode === "explore" && !dlg && ui.showSmooth && (a.g.unit === "day" || a.g.unit === "min");
    // The swatch takes the line's own colour; the words stay in the text colour so they remain readable.
    // The swatch matches the stroke: grey over a daily rolling mean, otherwise the text colour at the half strength the draw fades it to.
    const faded = ui.mode === "explore" && !dlg && ui.showSmooth && !rawGrey;
    const lg = [`<span data-css="color:${C.text}"><i${rawGrey ? ` data-css="border-top-color:${C.raw}"` : faded ? ` data-css="opacity:0.5"` : ""}></i>${dlg ? `${measureWord(s)} − ${measureWord(s)} ${dlg} ${nounFor(gr, dlg)} earlier` : measureWord(s)}</span>`];
    if (ui.mode === "explore" && !dlg && ui.showSmooth) lg.push(`<span data-css="color:${C.accent}"><i></i>Rolling ${c.smoothStat} - ${c.smoothW} ${c.smoothW === 1 ? gr.noun : gr.nouns.split(" ").pop()}${c.smoothCentred ? ", centred" : ""}</span>`);
    if (a.raw && !dlg) lg.push(`<span data-css="color:${C.dim}"><svg width="9" height="9" viewBox="0 0 9 9" aria-hidden="true"><circle cx="4.5" cy="4.5" r="3.5" fill="${C.raw}" fill-opacity="0.3" stroke="${C.raw}"/></svg>Raw rows</span>`);
    if (ui.mode === "explore" && !dlg && ui.lastYear) lg.push(`<span data-css="color:${C.dim}"><i class="dash"></i>${gr.lyShort}</span>`);
    if (ui.mode === "decompose") lg.push(`<span data-css="color:${C.accent}"><i></i>Trend</span>`);
    if ((ui.mode === "explore" || ui.mode === "decompose") && trendShift(s, ui)) lg.push(`<span data-css="color:${C.warn}"><i class="dash"></i>Trend shift (estimated)</span>`);
    if ((ui.mode === "explore" || ui.mode === "decompose") && s.dec.anomalies.length) lg.push(`<span data-css="color:${C.danger}">◯ Unusual</span>`);
    const fk = selectedModel(s, ui);
    const arShown = ui.mode === "forecast" && arimaShown ? arimaLive(arimaShown) : null;
    if (ui.mode === "forecast" && s.futures) lg.push(arShown
      ? `<span data-css="color:${C.forecast}"><i class="dash"></i>Forecast: <b class="ts-mono">${escapeHtml(arShown.label)}</b> <small>${arimaPicked() ? "picked by you" : "Auto · lowest error once the ARIMA search finished"}</small></span>`
      : `<span data-css="color:${C.forecast}"><i class="dash"></i>Forecast: <b>${fk ? MODEL_INFO[fk].name : ""}</b> <small>${ui.model === "auto" ? autoLabel() : "picked"}</small></span>`);
    renderHeroBadge(s, fk);
    renderAnswerCard(s);
    if (ui.mode === "forecast" && s.futures) lg.push(`<span data-css="color:${C.forecast}"><span data-css="color:${C.forecast}"><i class="band"></i>${ui.outer > 0 ? `${levelText(ui.inner)}% and ${levelText(ui.outer)}%` : `${levelText(ui.inner)}%`} range</span>`);
    if (a.filled.some((x) => x)) lg.push(`<span data-css="color:${C.dim}">○ Filled</span>`);
    ref("legend").innerHTML = lg.join("");
    // On Forecast the findings sit in Notes on this series, under the hood, without the forecast card the answer card replaces.
    const insBox = ref("insights"), insHome = ui.mode === "forecast" ? ref("foldNotes") : host.querySelector<HTMLElement>(".ts-rail")!;
    if (insBox.parentElement !== insHome) insHome.append(insBox);
    insBox.innerHTML = INS.map((it, k) => ui.mode === "forecast" && it.kind.startsWith("Forecast") ? "" : `
      <article class="ts-insight" data-k="${k}">
        <div class="ts-kick"><i data-css="background:${toneColor(it.tone)}"></i>${escapeHtml(it.kind)}</div>
        <p>${it.html}</p>
        ${it.meter != null ? `<div class="ts-mini" title="${it.meterLabel ?? ""} ${it.meter.toFixed(2)}"><i data-css="width:${(it.meter * 100).toFixed(0)}%;background:${toneColor(it.tone)}"></i></div>` : ""}
        ${it.acts.length ? `<div class="ts-acts">${it.acts.map((x, j) => `<button type="button" data-ins="${k}:${j}">${escapeHtml(x.label)}</button>`).join("")}</div>` : ""}
      </article>`).join("");
    // Each finding shows two lines; the rest opens with "More", so the rail is a list you can read in one look.
    insBox.querySelectorAll<HTMLElement>(".ts-insight").forEach((art) => {
      const p = art.querySelector<HTMLElement>("p"), kind = INS[Number(art.dataset.k)]?.kind;
      if (!p || !kind) return;
      const open = insOpen.has(kind);
      p.classList.toggle("ts-clamp", !open);
      if (open || p.scrollHeight > p.clientHeight + 1) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "ts-link ts-more"; b.dataset.more = kind; b.setAttribute("aria-expanded", String(open));
        b.textContent = open ? "Less ▴" : "More ▾";
        p.after(b);
      }
    });
    renderModePanel();
    if (tableOpen) renderTable();
  }
  /** Findings opened to their full text (by kind), kept while the page is open. */
  const insOpen = new Set<string>();
  /**
   * The banner for a line made of several series: the rows at one moment are one per
   * store, car park or sensor, and the page would otherwise add or average them silently.
   * Returns whether it is showing.
   */
  /**
   * An error code in the measure (-999, 9999) is not a reading: left in, it drags the line, the trend and the forecast range to
   * values the quantity could never take. The column's own cleaning suggestion is offered here, where the damage shows.
   */
  function renderSentinel(): void {
    const box = ref("sentinel");
    const name = cfg?.measure ?? null;
    const col = name === null ? -1 : metas.findIndex((m) => m.name === name);
    const hit = col < 0 || cfg?.agg === "count" ? undefined : metas[col]!.suggestions.find((x): x is Extract<ColumnSuggestion, { kind: "sentinel" }> => x.kind === "sentinel" && Number.isFinite(Number(x.value)));
    if (!hit) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `<div class="ts-mixed-icon" aria-hidden="true">!</div><div class="ts-mixed-body"><b class="ts-mixed-title">An error code in ${escapeHtml(name ?? "the measure")}</b><p><b>${escapeHtml(hit.value)}</b> appears ${nf.format(hit.count)} times. It looks like an error code, not a reading, and it pulls the line, the trend and the forecast range toward values the measure cannot take.${hit.hint ? " " + escapeHtml(hit.hint) : ""}</p><div class="ts-mixed-acts"><button type="button" class="primary" data-sentinel="${col}">Treat ${escapeHtml(hit.value)} as missing</button></div></div>`;
    box.dataset.value = hit.value;
    box.dataset.sentinelCol = String(col);
  }
  /** Mixed-series notices opened to full size on a tab other than Explore (they start as a slim line there). */
  const mixedOpen = new Set<string>();
  function renderMixed(): boolean {
    const box = ref("mixed");
    const s = snap, c = cfg;
    const keepKey = `${dateColumn}|${groupColumn}|${c?.group ?? -1}`;
    const repeats = !!shape && (shape.typical >= 2 || shape.repeatShare >= 0.5);
    // Event rows (trips, orders) rarely share a timestamp, but a period can still add up hundreds of them from many places. Rows on a
    // regular cadence (one a day, shown by the week) are one series viewed coarsely, not several in one line.
    const crowded = !!shape && s !== null && c !== null && c.group < 0 && shape.suggest.length > 0 && s.A.n > 0 && shape.rows / s.A.n >= 3;
    if (!s || !c || !shape || !(repeats || crowded) || c.agg === "count" || keptMixed.has(keepKey)) {
      box.hidden = true;
      return false;
    }
    const key = shape.keys[0];
    const sug = shape.suggest[0];
    const date = escapeHtml(s.table.dateCol);
    const usual = Math.max(2, shape.typical);
    const perPeriod = Math.round(shape.rows / Math.max(1, s.A.n));
    const where = !repeats
      ? `Each ${escapeHtml(s.A.g.noun)} holds about <b>${nf.format(perPeriod)} rows</b>${sug ? `, from <b>${nf.format(sug.distinct)} different ${escapeHtml(sug.name)}</b> values` : ""}`
      : shape.repeatShare >= 0.9
        ? `Each moment in <b>${date}</b> holds <b>${nf.format(usual)} rows</b>`
        : `<b>${Math.round(shape.repeatShare * 100)}%</b> of moments in <b>${date}</b> hold more than one row (usually ${nf.format(usual)})`;
    const verb = c.agg === "sum" ? "adds" : c.agg === "mean" || c.agg === "twmean" ? "averages" : c.agg === "median" ? "takes the median of" : "combines";
    const series = key ? `${nf.format(key.distinct)} ${escapeHtml(key.name)} series` : sug && !repeats ? `${nf.format(sug.distinct)} ${escapeHtml(sug.name)} series` : `${nf.format(usual)} different series`;
    const name = key ? escapeHtml(key.name) : "";
    const lead = `${where}${key ? `, one per <b>${name}</b>` : ""}${shape.most > usual ? ` (up to ${nf.format(shape.most)})` : ""}. This line ${verb} ${series} together, and trend, seasons and forecasts need one series.`;
    const tail = key ? "" : sug ? ` Pick one <b>${escapeHtml(sug.name)}</b> to see a single series:` : " No single column tells these rows apart, so filter the Table to one series first.";
    const acts: string[] = [];
    if (key) acts.push(`<button type="button" class="primary" data-mixed="one" data-col="${key.column}">One ${name} at a time</button>`);
    else if (sug) {
      const short = (t: string): string => (t.length > 28 ? `${t.slice(0, 27)}…` : t);
      for (const v of sug.values.slice(0, 3)) acts.push(`<button type="button" class="primary" data-mixed="pick" data-col="${sug.column}" data-label="${escapeHtml(v.label)}" title="${nf.format(v.rows)} rows">${escapeHtml(short(v.label))} <small>${nf.format(v.rows)}</small></button>`);
      acts.push(`<button type="button" data-mixed="more" data-col="${sug.column}">All ${nf.format(sug.distinct)}…</button>`);
    }
    const others = shape.suggest.slice(1).map((o) => `<button type="button" class="link" data-mixed="more" data-col="${o.column}">${escapeHtml(o.name)} (${nf.format(o.distinct)})</button>`).join(" ");
    const alt = !key && sug && others ? `<p class="ts-mixed-alt">Or pick by ${others}</p>` : "";
    if (c.agg === "sum") acts.push(`<button type="button" data-mixed="mean">Average them instead</button>`);
    acts.push(`<button type="button" data-mixed="keep">Keep the ${escapeHtml(c.agg === "twmean" ? "time-weighted mean" : c.agg)}</button>`);
    // The full notice is shown where the series is read (Explore); on the other tabs it is a slim line that opens it.
    const slim = ui.mode !== "explore" && !mixedOpen.has(keepKey);
    // The rows themselves, in a window: easier to believe than the counts. Only for the Table's rows (a Pivot View has periods, not rows).
    // An eye and "Data peek", as on the Chart page, so it reads as the same look at the rows.
    const rowsLink = options.exampleRows !== undefined && source === ""
      ? ` <button type="button" class="small charts-peek-toggle ts-peek-btn" data-mixed="rows" title="Peek at up to 100 of the rows behind this line"><svg class="chart-peek-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg><span>Data peek</span></button>`
      : "";
    box.classList.toggle("ts-mixed-slim", slim);
    box.innerHTML = slim
      ? `<div class="ts-mixed-icon" aria-hidden="true">!</div><div class="ts-mixed-body"><b class="ts-mixed-title">Several series in one line</b> <button type="button" class="ts-link" data-mixed="expand">Choose one…</button>${rowsLink}</div>`
      : `<div class="ts-mixed-icon" aria-hidden="true">!</div><div class="ts-mixed-body"><b class="ts-mixed-title">Several series in one line</b><p>${lead}${rowsLink}${tail}</p><div class="ts-mixed-acts">${acts.join("")}</div>${alt}</div>`;
    box.dataset.keyCol = String(key?.column ?? sug?.column ?? -1);
    box.dataset.keyKind = key ? "key" : "pick";
    box.dataset.keep = keepKey;
    box.hidden = false;
    return true;
  }
  /** "Every 30 minutes, regular" or "Irregular, usually every 12 minutes", from the moments' spacing. */
  function frequencyCell(): [string, string][] {
    const sp = shape?.spacing;
    if (!sp) return [];
    // "Irregular, usually every 2 hours" is noise on a daily view: it only matters when the view is as fine as the data.
    if (sp.kind === "irregular" && snap && snap.A.g.days >= 2 * (sp.typicalMs / DAY)) return [];
    const every = cadenceText(sp.typicalMs / DAY);
    const lo = cadenceText(sp.p10Ms / DAY), hi = cadenceText(sp.p90Ms / DAY);
    // "26 to 34 minutes", not "26 minutes to 34 minutes".
    const unit = hi.split(" ").pop() ?? "";
    const range = lo === hi ? hi : lo.endsWith(` ${unit}`) && /^\d/.test(lo) ? `${lo.slice(0, -unit.length - 1)} to ${hi}` : `${lo} to ${hi}`;
    const title = `${Math.round(sp.onBeat * 100)}% of gaps are one ${every}; ${Math.round(sp.onGrid * 100)}% are a whole number of them. Most gaps run ${range}.`;
    const value = sp.kind === "irregular"
      ? `Irregular <small>usually every ${every}, most ${range}</small>`
      : `Every ${every} <small>${sp.kind === "regular" ? "regular" : "regular, some missing"}</small>`;
    return [[`<span title="${escapeHtml(title)}">Frequency</span>`, value]];
  }
  const numUnit = (k: number): string => (snap ? nounFor(snap.A.g, k).split(" ").pop() ?? "" : "");
  function setNum(name: string, v: number, max: number): void {
    const el = ref<HTMLInputElement>(name);
    el.max = String(max);
    if (document.activeElement !== el) el.value = String(v);
  }
  function maxSmooth(): number { const a = A(); return Math.max(a.g.smoothMax, Math.floor(a.modelN / 2)); }
  function renderModePanel(): void {
    const s = snap as TsSnapshot, a = s.A, gr = a.g, c = s.cfg, info = s.table;
    for (const p of host.querySelectorAll<HTMLElement>("[data-panel]")) p.hidden = p.dataset.panel !== ui.mode;
    // On Patterns the series chart folds to a strip so the patterns start under the tab bar; one click opens it.
    const fold = ref("heroFold"), open = host.classList.contains("ts-chart-open");
    fold.hidden = ui.mode !== "patterns";
    fold.textContent = open ? "Fold the series chart ▴" : "Show the full series chart ▾";
    fold.setAttribute("aria-expanded", String(open));
    for (const b of host.querySelectorAll<HTMLButtonElement>(".ts-modes [data-mode]")) { const on = b.dataset.mode === ui.mode; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; }
    for (const tb of host.querySelectorAll<HTMLElement>(".ts-tb")) tb.hidden = tb.dataset.for !== ui.mode;
    if (ui.mode !== "forecast") ref("metricExp").hidden = true;
    // Range presets follow the grain: days to months below a day, months to years above.
    const pr = ref("presets");
    if (pr.dataset.grain !== gr.id) {
      pr.dataset.grain = gr.id;
      pr.innerHTML = [...gr.presets, ["All", 0] as const].map(([label, days]) => `<button type="button" data-span="${days}" aria-pressed="${days === 0}">${label}</button>`).join("");
    }
    if (ui.mode === "explore") {
      const w = ref<HTMLInputElement>("smoothW");
      w.max = String(gr.smoothMax); w.value = String(c.smoothW);
      setNum("smoothWNum", c.smoothW, maxSmooth());
      ref("smoothWUnit").textContent = numUnit(c.smoothW);
      ref<HTMLInputElement>("smoothCentred").checked = c.smoothCentred;
      ref<HTMLInputElement>("lastYear").checked = ui.lastYear;
      ref<HTMLInputElement>("showShift").checked = ui.showShift;
      syncDiff();
      ref("shiftWrap").hidden = !(s.dec.cp && s.dec.cp.gain > 0.5);
      ref("lastYearText").textContent = gr.lyText;
      for (const b of ref("statSeg").querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.stat === c.smoothStat));
      const filled = a.filled.reduce((sum, x) => sum + x, 0);
      const steps = [
        { id: "resample", name: "Resample", val: `${gr.adj} ${tokText("agg")}`, on: true },
        { id: "fill", name: "Fill", val: filled ? `${filled} ${nounFor(gr, filled)} ${tokText("gaps")}` : "No missing periods", on: true },
        { id: "smooth", name: "Smooth", val: `${c.smoothW}-${gr.noun.split(" ").pop()} ${c.smoothStat}`, on: ui.showSmooth },
        { id: "compare", name: "Compare", val: gr.lyText, on: ui.lastYear },
        { id: "diff", name: "Difference", val: diffLag() ? `lag ${lagLabel(diffLag())}` : "off", on: !!diffLag() },
      ];
      const ol = ref("pipeline");
      if (ol.children.length !== steps.length) ol.innerHTML = steps.map((st) => `<li><button type="button" class="ts-step" data-step="${st.id}"><span class="ts-step-name">${st.name}</span><span class="ts-step-val"></span><canvas></canvas></button></li>`).join("");
      steps.forEach((st, k) => {
        const btn = ol.children[k].querySelector("button") as HTMLButtonElement;
        btn.setAttribute("aria-pressed", String(st.on));
        (btn.querySelector(".ts-step-val") as HTMLElement).innerHTML = st.val;
        drawSpark(btn.querySelector("canvas") as HTMLCanvasElement, st.id);
      });
    }
    if (ui.mode === "decompose") {
      const sf = ref("seasonFigs");
      sf.innerHTML = seasonFigures(s, Math.max(260, (sf.clientWidth || 720) / (sf.clientWidth > 760 ? 2 : 1) - 26));
      const d = s.dec.dec;
      const cap1 = (t: string): string => t.replace(/^./, (ch) => ch.toUpperCase());
      // Seasons the series is too short for stay visible, greyed, with what they would need.
      const short = s.dec.tooShort.map(({ m, need }) => {
        const why = `Needs ${nf.format(need)} ${gr.nouns}: two full cycles plus two, so the season can be told apart from the trend. This series has ${nf.format(s.A.modelN)}. That minimum is this page's rule; fpp3 (Hyndman and Athanasopoulos) sets none.`;
        return `<button type="button" disabled title="${escapeHtml(why)}">${cap1(periodName(gr, m))} <small>needs ${nf.format(need)}</small></button>`;
      }).join("");
      const fits = s.dec.options.map((o) => `<button type="button" data-period="${o.m}" aria-pressed="${!!d && o.m === d.m}">${cap1(seasonName(gr, o))} <small>${o.fs.toFixed(2)}</small></button>`).join("");
      ref("periodSeg").innerHTML = (fits || `<span class="ts-note">No seasonal period fits this series.</span>`) + short;
      // Below a day the cycles are the day and the week; the week and year read better from daily totals.
      const decGrain = ref("decGrain");
      const fine = (["hour", "min30", "min15", "min5"] as GrainId[]).find((id) => !info.tooFine[id]);
      if (source === "" && gr.unit === "min" && !info.tooFine.day) {
        decGrain.hidden = false;
        decGrain.dataset.grain = "day";
        decGrain.textContent = "Daily view: weekly and yearly season →";
        decGrain.title = "Combines each day first, so the week and the year show without the swings within a day. Data read more than once a day usually has a daily and a weekly cycle; a yearly one needs two years of days.";
      } else if (source === "" && gr.id === "day" && info.subDay && fine) {
        decGrain.hidden = false;
        decGrain.dataset.grain = fine;
        decGrain.textContent = `Back to ${GRAINS[fine].adj.toLowerCase()}: daily and weekly cycle`;
        decGrain.title = "The data is read more than once a day: at that grain the season splits into the cycle within a day and what each weekday adds.";
      } else decGrain.hidden = true;
      ref("meters").innerHTML = d ? ([["Trend strength", d.ft], [`Seasonal strength (${seasonName(gr, d)})`, d.fs], [`Unusual ${gr.nouns}`, null]] as [string, number | null][]).map(([k, val]) => val == null
        ? `<div class="ts-meter"><span>${k} <b>${s.dec.anomalyCount}</b></span><div class="ts-bar"><i data-css="width:${Math.min(100, s.dec.anomalyCount * 10)}%;background:${C.danger}"></i></div></div>`
        : `<div class="ts-meter"><span>${k} <b>${val.toFixed(2)}</b></span><div class="ts-bar"><i data-css="width:${(val * 100).toFixed(0)}%"></i></div></div>`).join("") : "";
      ref<HTMLInputElement>("sens").value = String(c.sens);
      ref("sensOut").textContent = c.sens <= 3 ? "More" : c.sens >= 5 ? "Fewer" : "Balanced";
    }
    if (ui.mode === "forecast") {
      const H = s.H, hMax = s.maxH;
      setNum("hNum", H, hMax);
      ref("hMax").textContent = `up to ${nf.format(hMax)} ${numUnit(hMax)}${gr.days < 1 && hMax * gr.days >= 2 ? ` (${Math.floor(hMax * gr.days)} days)` : ""}`;
      ref("hMax").title = "The furthest ahead this history can test: each forecast is checked against what happened after earlier dates, which needs more history than the forecast is long.";
      ref("hUnit").textContent = numUnit(H);
      ref("hPresets").innerHTML = [...gr.hPresets.filter(([, n]) => n < hMax), ["Longest", hMax] as const].map(([label, n]) => `<button type="button" data-h="${n}" aria-pressed="${n === H}">${label}</button>`).join("");
      const bi = ref<HTMLInputElement>("bandInner"), bo = ref<HTMLInputElement>("bandOuter");
      if (document.activeElement !== bi) bi.value = levelText(ui.inner);
      if (document.activeElement !== bo) bo.value = ui.outer > 0 ? levelText(ui.outer) : "";
      ref<HTMLInputElement>("flex").value = String(c.flex);
      ref("flexOut").textContent = `${c.flex} · ${c.flex <= 3 ? "Stiff" : c.flex >= 8 ? "Bendy" : "Medium"}`;
      renderFlex();
      renderDrivers();
      const M = models();
      ref("splitReset").hidden = !(M && M.T < a.modelN);
      // The training period: everything before the split line.
      ref("trainNote").textContent = M ? `Learns from ${shortPeriod(gr, a.t[0])} to ${shortPeriod(gr, a.t[M.T - 1])}${M.T < a.modelN ? " (drag the split line to change)" : ""}` : "";
      renderBoard();
      renderDeep();
      ensureDeep();
      renderArima();
      renderBg();
    }
    if (ui.mode === "patterns") renderPatterns();
  }
  function drawSpark(cv: HTMLCanvasElement, id: string): void {
    const r = cv.getBoundingClientRect();
    const ctx = cv.getContext("2d");
    if (!r.width || !ctx || !snap) return;
    sizeCanvas(cv, r.width, r.height, geo.dpr);
    ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    const a = snap.A, SM = snap.smooth, n = a.modelN;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) { const v = a.y[i]; if (v === v) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    const sx = (i: number): number => (i / Math.max(1, n - 1)) * (r.width - 2) + 1, sy = (v: number): number => r.height - 2 - ((v - lo) / (hi - lo || 1)) * (r.height - 4);
    const line = (get: (i: number) => number, color: string, w: number, from = 0): void => {
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath();
      let open = false;
      for (let i = from; i < n; i++) { const v = get(i); if (!(v === v)) { open = false; continue; } if (open) ctx.lineTo(sx(i), sy(v)); else ctx.moveTo(sx(i), sy(v)); open = true; }
      ctx.stroke();
    };
    if (id === "resample") line((i) => a.y[i], C.text, 1);
    if (id === "fill") { line((i) => a.y[i], rgba(C.raw, 0.7), 1); ctx.fillStyle = C.danger; for (let i = 0; i < n; i++) if (a.filled[i] || a.coverage[i] < 0.9) { ctx.beginPath(); ctx.arc(sx(i), sy(a.y[i] === a.y[i] ? a.y[i] : lo), 2.2, 0, Math.PI * 2); ctx.fill(); } }
    if (id === "smooth") { line((i) => a.y[i], rgba(C.raw, 0.5), 1); line((i) => SM[i], C.accent, 1.75); }
    if (id === "diff") {
      const lag = ui.diffLag || defaultLag();
      const d = (i: number): number => (i - lag >= 0 ? a.y[i] - a.y[i - lag] : NaN);
      lo = 0; hi = 0;
      for (let i = lag; i < n; i++) { const v = d(i); if (v === v) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
      ctx.strokeStyle = rgba(C.dim, 0.6); ctx.lineWidth = 0.75; ctx.beginPath(); ctx.moveTo(0, sy(0)); ctx.lineTo(r.width, sy(0)); ctx.stroke();
      line(d, ui.diff ? C.accent : rgba(C.raw, 0.7), 1, lag);
    }
    if (id === "compare") { line((i) => a.y[i], rgba(C.raw, 0.6), 1, a.g.ly); ctx.setLineDash([3, 2]); line((i) => (i - a.g.ly >= 0 ? a.y[i - a.g.ly] : NaN), C.dim, 1, a.g.ly); ctx.setLineDash([]); }
  }
  /** A model's rank among the seven on the lockbox fold, by the chosen measure. */
  /** A model's score on the lockbox fold (bias by its size); Infinity when it has none. */
  function lockValue(M: ModelRun, key: ModelKey, mk: MetricKey): number { const x = M.models[key].lock?.[mk] ?? NaN; return x === x ? (mk === "bias" ? Math.abs(x) : x) : Infinity; }
  /** Place on the lockbox fold among the core models (the four extra yardsticks are not counted). */
  function lockRank(M: ModelRun, key: ModelKey, mk: MetricKey): number {
    return 1 + CORE_KEYS.filter((k) => lockValue(M, k, mk) < lockValue(M, key, mk)).length;
  }

  // ---------------------------------------------------------------- difference (Explore)
  /** The lag in use: 0 when the difference is off or not in Explore. */
  function diffLag(): number { return ui.mode === "explore" && ui.diff && snap ? Math.max(1, Math.min(ui.diffLag || defaultLag(), snap.A.n - 2)) : 0; }
  /** The shortest season that fits, else 1: the lag most worth looking at first. */
  function defaultLag(): number {
    const a = snap?.A;
    if (!a) return 1;
    const fit = a.g.periods.filter((p) => a.modelN >= 2 * p + 2);
    return fit.length ? Math.min(...fit) : 1;
  }
  function lagLabel(lag: number): string {
    const g = snap?.A.g, name = g?.seasons[lag];
    return name ? `${lag} (${name})` : String(lag);
  }
  /** What the chart plots: the value, or its change from `lag` periods earlier. */
  function heroVal(i: number): number {
    const a = (snap as TsSnapshot).A, dl = diffLag();
    if (!dl) return a.y[i];
    return i - dl >= 0 ? a.y[i] - a.y[i - dl] : NaN;
  }
  function syncDiff(): void {
    const s = snap as TsSnapshot, g = s.A.g, lag = ui.diffLag || defaultLag();
    ref<HTMLInputElement>("diffOn").checked = ui.diff;
    setNum("diffLag", lag, Math.max(1, s.A.n - 2));
    ref("diffUnit").textContent = nounFor(g, lag).split(" ").pop() ?? "";
    const presets = [1, ...g.periods.filter((p) => s.A.modelN >= 2 * p + 2), g.ly].filter((v, k, arr) => v >= 1 && arr.indexOf(v) === k).sort((p, q) => p - q);
    ref("diffPresets").innerHTML = presets.map((p) => `<button type="button" data-lag="${p}" aria-pressed="${ui.diff && p === lag}">${p === 1 ? "1 (previous)" : lagLabel(p)}</button>`).join("");
    const note = ref("diffNote");
    const dl = diffLag();
    if (!dl) { note.textContent = ""; return; }
    const a = s.A;
    let sum = 0, sq = 0, k = 0, ss = 0, sk = 0;
    for (let i = dl; i < a.modelN; i++) {
      if (a.filled[i] || a.filled[i - dl]) continue;
      const v = a.y[i] - a.y[i - dl], u = a.y[i];
      if (v === v) { sum += v; sq += v * v; k++; }
      if (u === u) { ss += u; sk++; }
    }
    if (!k) { note.textContent = ""; return; }
    const mean = sum / k, sd = Math.sqrt(Math.max(0, sq / k - mean * mean));
    let vy = 0; const my = ss / (sk || 1);
    for (let i = 0; i < a.modelN; i++) { const u = a.y[i]; if (u === u && !a.filled[i]) vy += (u - my) * (u - my); }
    const sdy = Math.sqrt(vy / (sk || 1));
    note.innerHTML = `Mean change <b>${signed(mean)}</b>, SD <b>${full(sd)}</b> (the series' own SD is ${full(sdy)}; ${sd < sdy ? `differencing removes ${Math.round((1 - (sd * sd) / (sdy * sdy)) * 100)}% of the variance` : "differencing adds variance: this lag is not a cycle of the series"}). Filled periods are left out.`;
  }

  // ---------------------------------------------------------------- forecast badge and trend flexibility
  /** The cycle the seasonal naive repeats, in a word ("year", "week"). */
  /**
   * The simplest forecast copies the period one cycle back, and the page names which cycle that is on this series, in the words
   * a person would say it: "Same day last week", "Same month last year". One name everywhere it appears.
   */
  function nameYardstick(s: TsSnapshot): void {
    const m = "error" in s.models ? 0 : s.models.m, noun = s.A.g.noun, cycle = cycleWord(s);
    const name = m <= 1 ? "Repeat last value" : cycle === "year" ? `Same ${noun} last year` : cycle === "week" ? `Same ${noun} last week` : cycle === "day" ? `Same ${noun} yesterday` : cycle === "month" ? `Same ${noun} last month` : cycle === "quarter" ? `Same ${noun} last quarter` : `Same ${noun} one cycle earlier`;
    (MODEL_INFO.sn as { name: string }).name = name;
  }
  /** The cycle "repeat the last cycle" really copies: the season the models used at this grain, not always a year. */
  const cycleWord = (s: TsSnapshot): string => {
    const m = "error" in s.models ? 0 : s.models.m;
    const name = m > 0 ? s.A.g.seasons[m] : undefined;
    const word = name === "weekly" ? "week" : name === "daily" ? "day" : name === "yearly" ? "year" : name === "monthly" ? "month" : name === "quarterly" ? "quarter" : "";
    if (word) return word;
    if (m > 0) return `${m} ${m === 1 ? s.A.g.noun : s.A.g.nouns}`;
    return s.A.g.lyShort.replace(/^last /i, "").toLowerCase() || "cycle";
  };
  /**
   * The simple method a model is judged against: the best of the simple methods in the backtests, or repeating the last cycle when
   * none of them beat that. An analyst may well choose it, so the page names it, tags it on the board and offers it.
   */
  function yardstickOf(s: TsSnapshot, M: ModelRun, key: ModelKey): { key: ModelKey; name: string; ratio: number } {
    const simples = BENCHMARK_KEYS.filter((k) => k !== "sn" && k !== key && M.shown.includes(k)).map((k) => ({ key: k, name: MODEL_INFO[k].name, ratio: ratioOf(s, k) })).filter((x) => Number.isFinite(x.ratio) && x.ratio < 1);
    return simples.length ? simples.reduce((p, q) => (q.ratio < p.ratio ? q : p)) : { key: "sn", name: MODEL_INFO.sn.name, ratio: 1 };
  }
  /** The one definition of "lowest error": the least backtest error against repeating the last cycle, across every model, AutoARIMA included once it has finished. */
  function lowestError(s: TsSnapshot, M: ModelRun, skip?: ArSlot): { key: ModelKey | ArSlot; name: string; ratio: number } {
    let best: { key: ModelKey | ArSlot; name: string; ratio: number } = { key: "sn", name: MODEL_INFO.sn.name, ratio: Infinity };
    for (const k of M.shown) {
      const r = ratioOf(s, k);
      if (Number.isFinite(r) && r < best.ratio) best = { key: k, name: MODEL_INFO[k].name, ratio: r };
    }
    for (const slot of ["arima", "dv"] as const) {
      if (slot === skip) continue;
      const ar = arimaRow(s, M, slot);
      if (ar && ar.ratio < best.ratio) best = { key: slot, name: ar.label, ratio: ar.ratio };
    }
    return best;
  }
  /** Everything the trust verdict needs about one model, from results the page already holds. */
  function verdictFor(s: TsSnapshot, M: ModelRun, key: ModelKey): Verdict {
    const m = M.models[key], f = s.futures![key];
    const band = f.held ? { hit: f.held.hit, tot: f.held.tot, aim: 0.8 } : m.check ? { hit: m.check.hit, tot: m.check.tot, aim: 0.8 } : null;
    // The lowest-error model (the same one the answer cards and the ranked list mark), and how much less error it had than this one.
    const own = ratioOf(s, key);
    const low = lowestError(s, M);
    const leader = low.key !== key && Number.isFinite(own) && own > 0 && Number.isFinite(low.ratio) ? { name: low.name, gapPct: Math.max(0, ((own - low.ratio) / own) * 100) } : null;
    // The simple method that did best in the backtests (other than repeating the last cycle): the model has to beat that too.
    const yard = yardstickOf(s, M, key);
    const bestSimple = yard.key === "sn" ? null : { name: yard.name, ratio: yard.ratio };
    return trustVerdict({
      baseline: key === "sn", ratio: ratioOf(s, key), lockRank: M.lockbox && m.lock ? lockRank(M, key, ui.metric) : null, models: CORE_KEYS.length,
      intermittent: M.intermittent, leader, bestSimple,
      beatenBy: M.lockbox && m.lock && !BENCHMARK_KEYS.includes(key) ? BENCHMARK_KEYS.filter((b) => !CORE_KEYS.includes(b) && lockValue(M, b, ui.metric) < lockValue(M, key, ui.metric)).map((b) => MODEL_INFO[b].name) : [],
      foldsWon: m.folds.won, foldsOf: m.folds.of, band, rough: M.rough, periods: s.A.modelN, cycle: cycleWord(s),
    });
  }
  /** The findings, with the forecast card worded by the same verdict as the badge and the strip. */
  function makeInsights(): TsFinding[] {
    const s = snap as TsSnapshot, list = buildInsights(s, ui), M = models(), key = M && s.futures ? selectedModel(s, ui) : null;
    if (!M || !s.futures || !key) return list;
    const at = list.findIndex((f) => f.tone === "forecast" && f.kind.startsWith("Forecast"));
    if (at < 0) return list;
    const sf = shownModel(s, M);
    if (!sf) return list;
    const v = sf.v, f = sf;
    let avg = 0, lo = 0, hi = 0;
    for (let k = 0; k < M.H; k++) { avg += f.F[k]!; lo += f.lo80[k]!; hi += f.hi80[k]!; }
    const tone: TsTone = v.level === "holds" ? "forecast" : v.level === "middling" ? "warn" : "dim";
    list[at] = {
      ...list[at]!, tone, kind: `Forecast · ${v.label}`,
      html: `<b${sf.mono ? ' class="ts-mono"' : ""}>${escapeHtml(sf.name)}</b>: ${escapeHtml(v.sentence)} Next ${M.H} ${nounFor(s.A.g, M.H)}: <b>${compact(avg / M.H)}</b> on average, most likely between ${compact(lo / M.H)} and ${compact(hi / M.H)}.`,
    };
    return list;
  }
  /** The strip under the toolbar that explains the chosen error measure on this series: opened with the ? by Judge by. */
  let metricOpen = false;
  function renderMetricExp(s: TsSnapshot, M: ModelRun, sel: ModelKey | null): void {
    const box = ref("metricExp");
    if (sel) box.innerHTML = metricGuideHtml(ui.metric, s.A.yModel.subarray(0, s.A.modelN)) + metricExpHtml(s, M, sel, ui.metric, cycleWord(s));
    box.hidden = ui.mode !== "forecast" || !sel || !metricOpen;
    ref("metricHelp").setAttribute("aria-expanded", String(!box.hidden));
  }
  /** Whether the verdict's three checks are unfolded; kept across re-renders. */
  let badgeMore = true;
  const CHECK_SHORT = ["Beats a simple method", "Best available", "Band trusted"];
  function renderHeroBadge(s: TsSnapshot, key: ModelKey | null): void {
    const badge = ref("heroBadge"), M = models();
    if (ui.mode !== "forecast" || !M || !s.futures || !key) { badge.hidden = true; return; }
    const arRow = arimaShown ? arimaRow(s, M, arimaShown) : null;
    if (arRow) {
      badge.dataset.level = arRow.verdict.level;
      badge.innerHTML = `<div class="ts-badge-top"><span class="ts-badge-label">Forecast</span><b class="ts-mono">${escapeHtml(arRow.label)}</b><span class="ts-autotag">${arRow.dv ? "DV-ARIMA" : "AutoARIMA"}</span>${arimaChip()}<span class="ts-pill ts-verdict ${arRow.verdict.cls}">${arRow.verdict.label}</span><small>${arimaWho()} · error ${arRow.ratio.toFixed(2)}× repeating the last ${cycleWord(s)}</small><button type="button" class="ts-link" data-arima-params="1" data-arima-open="1" title="The fitted terms, their meaning and the models tried">Parameters</button><button type="button" class="ts-link" data-ans-show="${key}" title="Back to ${escapeHtml(MODEL_INFO[key].name)}">Show ${escapeHtml(MODEL_INFO[key].name)} instead</button></div>
        <div class="ts-qa"><div class="ts-qa-row"><span class="ts-qa-q">Is it better than the simple method?</span><span class="ts-qa-a"><span class="ts-pill ${arRow.ratio < 1 ? "good" : "poor"}">${arRow.ratio < 1 ? "Yes" : "No"}</span></span><span class="ts-qa-t">${arRow.ratio < 1 ? `${Math.round((1 - arRow.ratio) * 100)}% less error` : `${Math.round((arRow.ratio - 1) * 100)}% more error`} than repeating the last ${cycleWord(s)} in the backtests. ${escapeHtml(arRow.verdict.sentence)}</span></div></div>${missLine(arRow.mae, arRow.wape, s)}`;
      badge.hidden = false;
      return;
    }
    const v = verdictFor(s, M, key);
    badge.dataset.level = v.level;
    badge.innerHTML = `<div class="ts-badge-top"><span class="ts-badge-label">Forecast</span><b>${MODEL_INFO[key].name}</b><span class="ts-pill ts-verdict ${v.cls}">${v.label}</span><small>${ui.model === "auto" ? autoLabel() : "picked by you"}</small>${arimaChip()}<button type="button" class="ts-link" data-info="verdict" title="What Reliable and Use with care mean, and how they were checked">How this is decided</button></div>
      <details class="ts-badge-more"${badgeMore ? " open" : ""}><summary>${v.answers.map((a, i) => `<span class="ts-chk">${escapeHtml(CHECK_SHORT[i] ?? a.q)} <span class="ts-pill ${a.cls}">${escapeHtml(a.a)}</span></span>`).join("")}<span class="ts-chk-more"><span class="ts-chk-open">See the checks</span><span class="ts-chk-close">Hide the checks</span></span></summary>
      <div class="ts-qa">${v.answers.map((a) => `<div class="ts-qa-row"><span class="ts-qa-q">${escapeHtml(a.q)}</span><span class="ts-qa-a"><span class="ts-pill ${a.cls}">${escapeHtml(a.a)}</span></span><span class="ts-qa-t">${escapeHtml(a.text)}</span></div>`).join("")}</div>
      ${(() => {
        if (key === "sn" || v.level === "baseline" || v.level === "untested") return "";
        const y = yardstickOf(s, M, key);
        return `<div class="ts-yard" data-yard="${y.key}">Compared with <b>${escapeHtml(y.name)}</b>, ${y.key === "sn" ? "the simplest yardstick" : "the best simple method in the backtests"}. <button type="button" class="ts-link" data-yard-use="${y.key}" title="Show ${escapeHtml(y.name)} as the forecast. Hover to see it on the chart.">Use it instead</button></div>`;
      })()}
      ${missLine(M.models[key].metrics.mae, M.models[key].metrics.wape, s)}
      ${v.headsUp.map((h) => `<div class="ts-headsup"><b>Also:</b> ${escapeHtml(h)}</div>`).join("")}</details>`;
    badge.hidden = false;
    // The numbers behind the verdict, for analysts, at the top of Under the hood.
    const m = M.models[key], r = ratioOf(s, key), f = s.futures[key];
    const heldMode = M.T < s.A.modelN && f.held?.ratio != null;
    const better = key === "sn" ? "the baseline every other model is measured against" : !Number.isFinite(r) ? "no backtest was possible with this little history, so there is nothing to compare it with" : r < 1 ? `${Math.round((1 - r) * 100)}% less error than repeating the last cycle` : `${Math.round((r - 1) * 100)}% <b>more</b> error than repeating the last cycle`;
    const lucky = key !== "sn" && m.folds.of > 0 && m.folds.won * 2 < m.folds.of;
    const band = f.held ? `${f.held.hit} of ${f.held.tot} held-out actuals inside the 80% band` : m.check ? `${m.check.hit} of ${m.check.tot} inside the 80% band on the latest fold` : "";
    const nearZero = percentErrorCaution(ui.metric, s.A.yModel.slice(0, s.A.modelN));
    ref("heroDetail").innerHTML = `<div class="ts-badge-body"><b>${MODEL_INFO[key].name}</b>: ${better} at the same horizons, ${heldMode ? "on the held-out actuals" : `over ${M.origins.length} backtest folds`} · ${METRIC_INFO[ui.metric].label} ${metricText(ui.metric, m.metrics[ui.metric])}${ui.metric === "mase" ? " (scaled by the in-sample one-cycle naive error, so multi-step forecasts often sit above 1)" : ""}${key !== "sn" ? ` · beat it in ${m.folds.won} of ${m.folds.of} folds` : ""}${band ? ` · ${band}` : ""}${lucky ? ` · <span class="ts-warn">wins under half its folds: may be luck</span>` : ""}${M.rough ? ` · <span class="ts-warn">under 3 folds: rough</span>` : ""}${nearZero ? ` · <span class="ts-warn">${nearZero}</span>` : ""}</div>${lockLine(M, key)}`;
  }
  function openDocs(open: string): void { openModelDetails({ snap, open, metric: ui.metric }); }
  /** What Auto did, in a few words for the legend and the strip. */
  function autoLabel(): string {
    const M = models();
    if (!M) return "Auto";
    const a = M.auto[ui.metric];
    if (M.autoPolicy === "backtest") return `Auto · backtest winner on ${METRIC_INFO[ui.metric].label}`;
    return a.pick === "comb" ? "Auto · the combination (default)" : `Auto · beat the combination on folds, lockbox and significance`;
  }
  /** How the pick did on the lockbox fold, which the choice never saw. */
  function lockLine(M: ModelRun, key: ModelKey): string {
    const m = M.models[key], mk = ui.metric;
    if (!M.lockbox || !m.lock) return "";
    const R = M.origins.length, rank = lockRank(M, key, mk), base = M.models.sn.lock?.[mk] ?? NaN, v = m.lock[mk];
    const beats = key === "sn" ? "" : v === v && base === base ? (Math.abs(v) < Math.abs(base) ? " and beat repeating the last cycle" : `, <span class="ts-warn">but did not beat repeating the last cycle (${metricText(mk, base)})</span>`) : "";
    const vd = snap ? verdictFor(snap, M, key) : null;
    const level = vd ? vd.level : "middling";
    const verdict = level === "holds" ? "Reliable: it beats the simple methods on data it never saw and its range held up" : level === "middling" ? `Use with care: ${vd?.why ?? "its edge over the simple methods is not clear"}` : level === "baseline" ? "The baseline every other model is measured against" : "Can't judge yet: too little history to hold a test back";
    return `<div class="ts-badge-lock"><b>Lockbox check</b>: picked on folds 1–${R - 1}; on fold ${R}, which the choice never saw, it ranked <b>#${rank} of ${CORE_KEYS.length}</b> (${METRIC_INFO[mk].label} ${metricText(mk, v)})${beats}. ${verdict}.</div>`;
  }
  let curve: { key: string; points: { flex: number; mase: number }[] } | null = null;
  let curveBusy = false;
  const curveKey = (s: TsSnapshot): string => JSON.stringify({ ...s.cfg, flex: 0, h: s.H, src: source, d: dateColumn, gb: groupColumn });
  function renderFlex(): void {
    const s = snap as TsSnapshot, M = models(), c = s.cfg;
    const d = flexDetail(M ? M.T : s.A.modelN, c.flex);
    const lam = d.lambda >= 1 ? d.lambda.toFixed(1) : d.lambda >= 0.01 ? d.lambda.toFixed(2) : d.lambda.toExponential(0);
    ref("flexNote").innerHTML = `A piecewise-linear trend with <b>${d.hinges} hinges</b> (possible changepoints) spread over the first 85% of the history, as in Prophet. Each hinge's change in slope carries a ridge (L2) penalty of <b>λ = ${lam}</b> × its own scale (λ runs from 12 at 1 to 0.003 at 10). `
      + `<b>Stiff</b>: close to one straight line. High bias, low variance; it misses real turns but extrapolates calmly. <b>Bendy</b>: the trend can turn at every hinge. Low bias, high variance; it follows recent wiggles and extrapolates the last slope, which is how this model overfits. `
      + `Judge it by the backtest, never by how well the line hugs the history: <b>Check every setting</b> draws the validation curve.`;
    const box = ref("flexCurve");
    if (!curve || curve.key !== curveKey(s) || !curve.points.length) { box.hidden = true; ref("flexCheck").textContent = curveBusy ? "Checking…" : "Check every setting"; return; }
    ref("flexCheck").textContent = "Check again";
    const pts = curve.points, best = pts.reduce((p, q) => (q.mase < p.mase ? q : p));
    const pick = pts.find((p) => p.mase <= best.mase * 1.05) ?? best; // the stiffest within 5% of the best
    const ref0 = M ? Math.min(...M.shown.filter((k) => k !== "reg" && k !== "ens" && k !== "sn").map((k) => M.models[k].mase)) : NaN;
    const refKey = M ? M.shown.filter((k) => k !== "reg" && k !== "ens" && k !== "sn").find((k) => M.models[k].mase === ref0) : undefined;
    const W = 360, Hh = 120, L = 34, B = 20, top = 8;
    const vals = [...pts.map((p) => p.mase), ...(ref0 === ref0 ? [ref0] : [])];
    const lo = Math.min(...vals) * 0.95, hi = Math.max(...vals) * 1.05 || 1;
    const sx = (f: number): number => L + ((f - 1) / 9) * (W - L - 8), sy = (v: number): number => top + (1 - (v - lo) / (hi - lo || 1)) * (Hh - top - B);
    const path = pts.map((p, k) => `${k ? "L" : "M"}${sx(p.flex).toFixed(1)},${sy(p.mase).toFixed(1)}`).join("");
    const dots = pts.map((p) => `<circle cx="${sx(p.flex).toFixed(1)}" cy="${sy(p.mase).toFixed(1)}" r="${p.flex === c.flex ? 5 : 3}" class="${p.flex === c.flex ? "cur" : p === pick ? "pick" : ""}"><title>Flexibility ${p.flex}: MASE ${p.mase.toFixed(3)}</title></circle>`).join("");
    const refLine = ref0 === ref0 && refKey ? `<line x1="${L}" x2="${W - 8}" y1="${sy(ref0).toFixed(1)}" y2="${sy(ref0).toFixed(1)}" class="ref"/><text x="${W - 10}" y="${(sy(ref0) - 4).toFixed(1)}" text-anchor="end" class="reft">${MODEL_INFO[refKey].name} ${ref0.toFixed(2)}</text>` : "";
    const axis = `<text x="${L - 4}" y="${sy(hi / 1.05) + 4}" text-anchor="end">${(hi / 1.05).toFixed(2)}</text><text x="${L - 4}" y="${sy(lo / 0.95) + 4}" text-anchor="end">${(lo / 0.95).toFixed(2)}</text>`
      + [1, 5, 10].map((f) => `<text x="${sx(f)}" y="${Hh - 4}" text-anchor="${f === 1 ? "start" : f === 10 ? "end" : "middle"}">${f === 1 ? "1 stiff" : f === 10 ? "10 bendy" : "5"}</text>`).join("");
    const rising = pts[9]!.mase > best.mase * 1.05 && best.flex < 10;
    box.innerHTML = `<svg viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" role="img" aria-label="Backtest MASE at each trend flexibility">${refLine}<path d="${path}"/>${dots}${axis}</svg>
      <div class="ts-flexread"><p>Backtest MASE of the trend, seasons and drivers model at each setting, on the board's ${M?.origins.length ?? ""} folds (lower is better). Lowest at <b>${best.flex}</b> (${best.mase.toFixed(3)}); you are on <b>${c.flex}</b> (${pts[c.flex - 1]!.mase.toFixed(3)}).</p>
      <p>${rising ? "The error rises again as the trend gets bendier: past the lowest point the trend is <b>fitting noise</b>. " : best.flex >= 9 ? "The error keeps falling as the trend bends: the series has real turns the stiff trend misses. " : ""}Suggested: <b>${pick.flex}</b>, the stiffest setting within 5% of the lowest. When scores are this close, the simpler trend has less room to have learned noise (a one-standard-error style rule).</p>
      ${pick.flex !== c.flex ? `<button class="ts-ghost" type="button" data-flexpick="${pick.flex}">Use ${pick.flex}</button>` : ""}</div>`;
    box.hidden = false;
  }
  function checkFlex(): void {
    const s = snap;
    if (!s || !cfg || curveBusy) return;
    curveBusy = true;
    ref("flexCheck").textContent = "Checking…";
    const key = curveKey(s);
    void options.request({ dateColumn, groupColumn, config: cfg, mode: "forecast", source, flexCurve: true }).then((msg) => {
      curveBusy = false;
      curve = { key, points: msg?.snapshot?.flexCurve ?? [] };
      invalidate("ui", "panel");
    });
  }
  // ---------------------------------------------------------------- Deep check
  let deep: { key: string; result: DeepCheck | null } | null = null;
  let deepBusy = false;
  const deepKey = (s: TsSnapshot, pick: ModelKey): string => `${curveKey(s)}|${s.cfg.flex}|${pick}`;
  function runDeep(): void {
    const s = snap, pick = s ? selectedModel(s, ui) : null;
    if (!s || !cfg || !pick || deepBusy) return;
    deepBusy = true;
    ref("deepBtn").textContent = "Checking…";
    const key = deepKey(s, pick);
    void options.request({ dateColumn, groupColumn, config: cfg, mode: "forecast", source, deep: pick }).then((msg) => {
      deepBusy = false;
      deep = { key, result: msg?.snapshot?.deep ?? null };
      invalidate("ui", "panel");
    });
  }
  /**
   * The Deep check runs by itself for the model on the chart: it reuses the fitted models, so it costs a few to a few
   * tens of milliseconds. It waits until the pick has settled (a dragged slider or a run of clicks starts it once).
   */
  let deepTimer = 0;
  function ensureDeep(): void {
    const s = snap, p = s && !("error" in s.models) ? selectedModel(s, ui) : null;
    if (!s || !p || deepBusy || (deep && deep.key === deepKey(s, p))) return;
    window.clearTimeout(deepTimer);
    const key = deepKey(s, p);
    deepTimer = window.setTimeout(() => {
      const now = snap, np = now && !("error" in now.models) ? selectedModel(now, ui) : null;
      if (now && np && deepKey(now, np) === key && !deepBusy && ui.mode === "forecast") runDeep();
    }, 600);
  }
  // ---------------------------------------------------------------- AutoARIMA (starts by itself; DV-ARIMA follows it)
  let arima: { key: string; result: ArimaResult | null; running: ArimaRun | null; progress: ArimaProgress | null; started: number; vote: boolean; auto: boolean } | null = null;
  /** Finished standard searches by series and settings, so going back to an earlier grain or split does not search again. */
  const arimaCache = new Map<string, ArimaResult>();
  const ARIMA_CACHE_LIMIT = 24;
  /** The series whose search the user stopped, so it is not started again behind their back. */
  let arimaStopped = "";
  /** One line saying the forecast changed over because AutoARIMA finished, shown until the next change. */
  let arimaNote = "";
  let arimaTimer = 0;
  const arimaKey = (s: TsSnapshot): string => curveKey(s);
  type ArimaOk = Extract<ArimaResult, { ok: true }>;
  /** The finished run in that slot, when it still belongs to the series on screen. */
  function arimaLive(slot: ArSlot = "arima"): ArimaOk | null {
    const s = snap, a = slot === "dv" ? dv : arima;
    if (!s || !a || a.running || !a.result || !a.result.ok || a.key !== arimaKey(s)) return null;
    return a.result;
  }
  // ---------------------------------------------------------------- DV-ARIMA, in the background
  /**
   * DV-ARIMA runs by itself once AutoARIMA has finished for the series on screen (one after the other, so they never
   * compete for cores), and joins the ranking as its own row: AutoARIMA's textbook result is always kept beside it.
   */
  let dv: { key: string; result: ArimaResult | null; running: ArimaRun | null; progress: ArimaProgress | null; started: number } | null = null;
  const dvCache = new Map<string, ArimaResult>();
  let dvStopped = "";
  let dvTimer = 0;
  function ensureDv(): void {
    const s = snap;
    if (!s || "error" in s.models) return;
    const key = arimaKey(s);
    if (dv && dv.key === key) return;
    window.clearTimeout(dvTimer);
    if (dv?.running) dv.running.cancel();
    dv = null;
    const cached = dvCache.get(key);
    if (cached) { dv = { key, result: cached, running: null, progress: null, started: 0 }; return; }
    // After AutoARIMA, and never for a series whose search the user stopped.
    if (dvStopped === key || arimaStopped === key || !arima || arima.key !== key || arima.running) return;
    dvTimer = window.setTimeout(() => {
      const now = snap;
      if (!now || "error" in now.models || arimaKey(now) !== key || dv) return;
      const run = startArima(arimaJob(now, true, false), (p) => { if (dv && dv.running === run) { dv.progress = p; renderBg(); } });
      dv = { key, result: null, running: run, progress: null, started: performance.now() };
      renderBg();
      void run.done.then((result) => {
        if (!dv || dv.running !== run) return;
        dv.result = result; dv.running = null;
        if (result.ok || result.reason !== "Stopped.") {
          dvCache.set(key, result);
          if (dvCache.size > ARIMA_CACHE_LIMIT) dvCache.delete(dvCache.keys().next().value as string);
        }
        switchToArima("dv");
        invalidate("ui", "stat", "nav", "ov", "panel");
        bgFinished("dv");
      });
    }, 300);
  }
  // ---------------------------------------------------------------- The background pill
  /**
   * While AutoARIMA or DV-ARIMA searches, a small pill beside Export shows what it is doing from the search's own
   * progress, and when one finishes it says where the result ranked, then goes (see bgPillHtml).
   */
  let bgTick = 0, bgDone: { text: string; until: number } | null = null;
  function bgJobs(): BgJob[] {
    const s = snap, jobs: BgJob[] = [];
    if (!s) return jobs;
    const key = arimaKey(s);
    if (arima?.running && arima.key === key) jobs.push({ slot: "arima", name: arima.vote ? "DV-ARIMA" : "AutoARIMA", p: arima.progress, started: arima.started, waiting: false });
    if (dv?.running && dv.key === key) jobs.push({ slot: "dv", name: "DV-ARIMA", p: dv.progress, started: dv.started, waiting: false });
    else if (arima?.running && arima.auto && arima.key === key && dvStopped !== key && !dvCache.has(key)) jobs.push({ slot: "dv", name: "DV-ARIMA", p: null, started: arima.started, waiting: true });
    return jobs;
  }
  function renderBg(): void {
    const box = ref("bgCard"), jobs = bgJobs(), now = performance.now();
    const done = bgDone && bgDone.until > now ? bgDone.text : null;
    // Ticks each second while anything runs or a finished line is showing, so the seconds and the card stay true.
    if ((jobs.length || done) && !bgTick) bgTick = window.setInterval(renderBg, 1000);
    if (!jobs.length && !done && bgTick) { window.clearInterval(bgTick); bgTick = 0; }
    const html = ui.mode === "forecast" && visible ? bgPillHtml(jobs, now, done) : null;
    box.hidden = html === null;
    // Rebuilt each second: the sweep keeps its phase so it glides instead of restarting.
    if (html !== null) { box.innerHTML = html; for (const el of box.querySelectorAll<SVGElement>(".ts-bg-lens")) el.style.animationDelay = `-${(now % 4800) / 1000}s`; }
    renderSearchNote();
  }
  /** The Background searches card's title line: where each search that runs by itself has got to. */
  function renderSearchNote(): void {
    const s = snap, p = s && !("error" in s.models) ? selectedModel(s, ui) : null;
    if (!s) return;
    const key = arimaKey(s);
    const run = (a: { key: string; running: unknown; result: ArimaResult | null } | null, slot: ArSlot): SearchState => (arimaLive(slot) ? "done" : a?.key === key && a.running ? "running" : a?.key === key && a.result && !a.result.ok ? "failed" : "waiting");
    const deepState: SearchState = p && deep?.key === deepKey(s, p) && deep.result ? "done" : deepBusy ? "running" : "waiting";
    ref("computeNote").innerHTML = searchNoteHtml([["AutoARIMA", run(arima, "arima")], ["DV-ARIMA", run(dv, "dv")], ["Deep check", deepState]]);
  }
  /** When a background search finishes: one line on where it ranked, shown for a few seconds. */
  function bgFinished(slot: ArSlot): void {
    const s = snap, M = models();
    if (!s || !M) return;
    const res = slot === "dv" ? dv?.result : arima?.result;
    const name = slot === "dv" ? "DV-ARIMA" : "AutoARIMA";
    if (!res) return;
    let text = `${name} could not be fitted${!res.ok ? `: ${res.reason}` : ""}`;
    if (res.ok) {
      const list = candidates(s, M), i = list.findIndex((c) => c.id === slot);
      text = i >= 0 ? `${name} finished: ${list[i]!.ratio.toFixed(2)}× the benchmark's error, ${i === 0 ? "the lowest of all" : `#${i + 1} of ${list.length}`}.` : `${name} finished.`;
    }
    bgDone = { text, until: performance.now() + 6000 };
    renderBg();
  }
  function stopDv(): void {
    if (!dv?.running) return;
    dvStopped = dv.key;
    dv.running.cancel();
    dv = null;
    renderBg();
    invalidate("ui", "panel");
  }
  type Fc = { F: ArrayLike<number>; lo80: ArrayLike<number>; hi80: ArrayLike<number>; lo95: ArrayLike<number>; hi95: ArrayLike<number> };
  /** The forecast the chart shows: the ARIMA run when it was picked, else the selected model's. */
  function shownForecast(P: Proj): { f: Fc; arima: boolean } {
    const ar = arimaShown ? arimaLive(arimaShown) : null;
    return ar && ar.forecast.F.length >= P.H ? { f: ar.forecast, arima: true } : { f: P.f, arima: false };
  }
  type ArimaRow = { dv: boolean; label: string; ratio: number; mae: number; wape: number; mase: number; lockMase: number | null; rank: number | null; verdict: Verdict; won: number; of: number };
  /** What the leaderboards show for the AutoARIMA run: the same numbers as any other model, from its own backtest on the same folds. */
  function arimaRow(s: TsSnapshot, M: ModelRun, slot: ArSlot = "arima"): ArimaRow | null {
    const r = arimaLive(slot);
    if (!r || !r.backtest || !Number.isFinite(r.backtest.ratio)) return null;
    const bt = r.backtest;
    const lock = bt.lockMase;
    const rank = M.lockbox && lock !== null ? 1 + CORE_KEYS.filter((k) => (M.models[k].lock?.mase ?? Infinity) < lock).length : null;
    const verdict = trustVerdict({ baseline: false, ratio: bt.ratio, lockRank: rank, models: CORE_KEYS.length, foldsWon: bt.foldsWon, foldsOf: bt.foldsOf, band: null, rough: M.rough, periods: s.A.modelN, cycle: cycleWord(s) });
    return { dv: r.vote !== null, label: r.label, ratio: bt.ratio, mae: bt.mae, wape: bt.wape, mase: bt.mase, lockMase: lock, rank, verdict, won: bt.foldsWon, of: bt.foldsOf };
  }
  /** Puts the ARIMA run's forecast on the chart, like picking any other model. */
  function showArima(slot: ArSlot = "arima", scroll = true): void {
    if (!arimaLive(slot)) return;
    // A click on the run Auto already shows changes nothing; any other is your pick.
    arimaByHand = arimaByHand || slot !== arimaShown || ui.model !== "auto"; arimaShown = slot;
    if (snap) INS = makeInsights();
    invalidate("ui", "stat", "nav", "ov", "panel");
    if (scroll) ref("hero").scrollIntoView({ block: "center", behavior: "smooth" });
  }
  function arimaProgressText(): string {
    if (!arima) return "";
    const p = arima.progress, secs = Math.round((performance.now() - arima.started) / 1000);
    if (!p) return `Starting… ${secs} s`;
    return `<b>${escapeHtml(p.stage)}</b>${p.tried ? ` · ${p.tried} model${p.tried === 1 ? "" : "s"} tried` : ""}${p.best ? ` · best so far <span class="ts-mono">${escapeHtml(p.best)}</span> (AICc ${Number.isFinite(p.bestAicc) ? p.bestAicc.toFixed(1) : "–"})` : ""}${p.current ? `<br><small>trying <span class="ts-mono">${escapeHtml(p.current)}</span></small>` : ""} · ${secs} s`;
  }
  /** What an ARIMA search needs: the series with filled periods left out, and the board's own folds. */
  function arimaJob(s: TsSnapshot, vote: boolean, exhaustive: boolean): ArimaJob {
    const M = s.models as ModelRun, a = s.A;
    const y = a.yModel.slice(0, a.modelN);
    for (let t = 0; t < y.length; t++) if (a.made[t]) y[t] = NaN;
    return {
      y, T: M.T, H: M.H, m: M.m, seasonMode: M.season.mode, periods: M.season.periods, origins: M.origins, rolling: M.cv === "rolling", trainLen: M.trainLen, lockbox: M.lockbox,
      lambda: M.transform ? M.transform.lambda : null, nonNeg: a.nonNeg, exhaustive, vote,
    };
  }
  function runArima(vote: boolean, auto = false): void {
    const s = snap;
    if (!s || "error" in s.models || arima?.running) return;
    const run = startArima(arimaJob(s, vote, auto ? false : ref<HTMLInputElement>("arimaAll").checked), (p) => { if (arima) { arima.progress = p; ref("arimaProg").innerHTML = arimaProgressText(); renderBg(); } });
    arima = { key: arimaKey(s), result: null, running: run, progress: null, started: performance.now(), vote, auto };
    ref("arimaProg").innerHTML = arimaProgressText();
    invalidate("ui", "panel");
    void run.done.then((result) => {
      if (arima && arima.running === run) {
        arima.result = result;
        arima.running = null;
        if (!vote && auto) {
          arimaCache.set(arima.key, result);
          if (arimaCache.size > ARIMA_CACHE_LIMIT) arimaCache.delete(arimaCache.keys().next().value as string);
        }
        if (auto) switchToArima("arima");
        invalidate("ui", "stat", "nav", "ov", "panel");
        // AutoARIMA is done: DV-ARIMA takes its turn in the background.
        if (auto && result.ok) ensureDv();
        if (result.ok || result.reason !== "Stopped.") bgFinished("arima"); else renderBg();
      }
    });
    // The elapsed seconds keep ticking while the search is quiet.
    const tick = window.setInterval(() => { if (!arima?.running) window.clearInterval(tick); else ref("arimaProg").innerHTML = arimaProgressText(); }, 1000);
  }
  /**
   * AutoARIMA is a core method, so it starts by itself whenever the series changes (load, grain, measure, split, gaps, date range):
   * the fast models show straight away and it joins the ranking when it finishes. A search for a series that is no longer on
   * screen is stopped, so only the latest series is ever being searched; a finished one is kept per series and settings.
   */
  function ensureArima(): void {
    const s = snap;
    if (!s || "error" in s.models) return;
    const key = arimaKey(s);
    // DV-ARIMA follows the series too: a search for one no longer on screen stops, a finished one comes from its cache.
    ensureDv();
    if (arima && arima.key === key) return;
    window.clearTimeout(arimaTimer);
    if (arima?.running) { arima.running.cancel(); arima = null; }
    arimaNote = "";
    const cached = arimaCache.get(key);
    if (cached) { arima = { key, result: cached, running: null, progress: null, started: 0, vote: false, auto: true }; ensureDv(); return; }
    if (arimaStopped === key) return;
    // Dragging a slider changes the series many times a second; wait for it to settle before searching.
    arimaTimer = window.setTimeout(() => { if (snap && arimaKey(snap) === key && !arima?.running) runArima(false, true); }, 400);
  }
  /** When AutoARIMA finishes with the lowest error, the forecast changes over to it and says so, so the chart never jumps unexplained. */
  function switchToArima(slot: ArSlot): void {
    const s = snap, M = models();
    // Only while Auto is in charge: never over a model or an ARIMA run you picked.
    if (!s || !M || !s.futures || ui.model !== "auto" || arimaPicked() || (arimaShown && arimaShown !== (slot === "dv" ? "arima" : "dv"))) return;
    const row = arimaRow(s, M, slot);
    if (!row) return;
    const best = lowestError(s, M, slot);
    if (!(row.ratio < best.ratio)) return;
    const less = Math.round((1 - row.ratio / best.ratio) * 100);
    arimaNote = `${slot === "dv" ? "DV-ARIMA" : "AutoARIMA"} finished and now has the lowest error${less >= 1 ? `, ${less}% below ${best.name}` : ""}.`;
    arimaShown = slot; arimaAuto = slot; arimaByHand = false;
    INS = makeInsights();
  }
  /** What the page shows while AutoARIMA is searching, or when it could not fit. */
  function arimaStatus(): { kind: "running" | "failed" | "note"; text: string } | null {
    const s = snap;
    if (!s) return null;
    if (arima && arima.auto && arima.key === arimaKey(s)) {
      if (arima.running) {
        const p = arima.progress;
        return { kind: "running", text: `AutoARIMA: searching models…${p && p.tried ? ` ${p.tried} tried` : ""}` };
      }
      if (arima.result && !arima.result.ok) return { kind: "failed", text: `AutoARIMA could not be fitted: ${arima.result.reason}` };
    }
    return arimaNote ? { kind: "note", text: arimaNote } : null;
  }
  const arimaChip = (): string => {
    const st = arimaStatus();
    if (!st) return "";
    return `<span class="ts-arima-chip ${st.kind}" role="status" title="${escapeHtml(st.text)}">${st.kind === "running" ? '<span class="ts-donut ts-donut-sm" aria-hidden="true"></span>' : ""}${escapeHtml(st.text)}</span>`;
  };
  const arimaWho = (): string => (arima?.auto === false ? "run by you" : "runs automatically");
  /** The ARIMA run Auto switched the chart to (it had the lowest error when it finished), as opposed to one you picked. */
  let arimaAuto: false | ArSlot = false, arimaByHand = false;
  const arimaPicked = (): boolean => !!arimaShown && (arimaByHand || !(ui.model === "auto" && arimaShown === arimaAuto));
  /** The forecast on the chart, whichever kind: its name, verdict and figures; the strip, findings and legend all say the same. */
  function shownModel(s: TsSnapshot, M: ModelRun): { name: string; mono: boolean; v: Verdict; F: ArrayLike<number>; lo80: ArrayLike<number>; hi80: ArrayLike<number>; picked: boolean } | null {
    const ar = arimaShown ? arimaRow(s, M, arimaShown) : null, res = arimaShown ? arimaLive(arimaShown) : null;
    if (ar && res) return { name: ar.label, mono: true, v: ar.verdict, F: res.forecast.F, lo80: res.forecast.lo80, hi80: res.forecast.hi80, picked: arimaPicked() };
    const key = selectedModel(s, ui), f = key && s.futures ? s.futures[key] : null;
    return key && f ? { name: MODEL_INFO[key].name, mono: false, v: verdictFor(s, M, key), F: f.F, lo80: f.lo80, hi80: f.hi80, picked: ui.model !== "auto" } : null;
  }
  /** The card above the chart: the forecast in words, and whether the model works on data it never saw (timeseries-answer). */
  let statOpen = false;
  function renderAnswerCard(s: TsSnapshot): void {
    const box = ref("answerCard"), M = models(), sf = M && s.futures && ui.mode === "forecast" ? shownModel(s, M) : null;
    const c = sf && M ? shownCand(s, candidates(s, M)) : null, key = selectedModel(s, ui);
    box.hidden = !M || !sf || !c || !key;
    if (!M || !sf || !c || !key) return;
    const H = Math.min(M.H, sf.F.length), T = times(), g = s.A.g, F = sf.F, ar = arimaShown ? arimaRow(s, M, arimaShown) : null;
    const { avg, lo, hi, pk, lw } = summarise(F, sf.lo80, sf.hi80, H), cyc = cycleWord(s);
    const mae = ar ? ar.mae : M.models[key].metrics.mae, wape = ar ? ar.wape : M.models[key].metrics.wape;
    box.innerHTML = answerCardHtml({
      noun: nounFor(g, 1), nouns: nounFor(g, 2), H, avg: compact(avg), lo: compact(lo), hi: compact(hi),
      peak: { v: compact(F[pk]!), when: periodLabel(g, T[M.T + pk]!) }, low: { v: compact(F[lw]!), when: periodLabel(g, T[M.T + lw]!) },
      miss: compact(mae), missPct: Number.isFinite(wape) ? `${(wape * 100).toFixed(wape < 0.1 ? 1 : 0)}%` : "",
      model: sf.name, mono: sf.mono, who: sf.picked ? "picked by you" : ar ? "chosen by Auto: the lowest error once the ARIMA search finished" : "chosen by Auto",
      bench: M.m <= 1 ? "repeat the last value" : /^\d/.test(cyc) ? `repeat the value from ${cyc} before` : `repeat the same ${nounFor(g, 1)} from last ${cyc}`,
      benchName: M.m <= 1 ? "naive" : "seasonal naive", seen: c.ratio, held: c.held, folds: ar ? ar.of : M.models[key].folds.of, measure: METRIC_INFO[ui.metric].label, stat: s.stationarity, statOpen,
    });
    sizeAnswerBars(box);
  }
  /** The ranked table's AutoARIMA row while it searches, or why it has no result. */
  function arimaStatusRow(span: number): string {
    const st = arimaStatus();
    if (!st || st.kind === "note") return "";
    const lead = st.kind === "running" ? '<span class="ts-donut ts-donut-sm" aria-hidden="true"></span> ' : "";
    return `<tr class="ts-arima-pending" data-arima-status="${st.kind}"><td><span class="ts-mname">AutoARIMA</span><button type="button" class="ts-info" data-info="autoarima" aria-label="How AutoARIMA works" title="How AutoARIMA works">ⓘ</button><span class="ts-auto">Automatic</span></td><td colspan="${span}" role="status">${lead}${escapeHtml(st.text.replace(/^AutoARIMA:? ?/, ""))}</td></tr>`;
  }
  function renderArima(): void {
    const s = snap as TsSnapshot, M = models(), btn = ref("arimaBtn"), vbtn = ref("arimaVoteBtn"), run = ref("arimaRun"), out = ref("arimaOut");
    if (!M) { run.hidden = true; out.hidden = true; return; }
    const running = !!arima?.running;
    run.hidden = !running;
    const label = (voted: boolean, name: string): string => (running && arima!.vote === voted ? "Searching…" : arima?.result && arima.vote === voted ? `Run ${name} again` : `${name}…`);
    btn.textContent = label(false, "AutoARIMA");
    // DV-ARIMA runs by itself after AutoARIMA: the button shows that run rather than starting a second one.
    const dvLive = !!arimaLive("dv"), dvBusy = !!dv?.running && dv.key === arimaKey(s);
    vbtn.textContent = dvBusy ? "DV-ARIMA: running in the background…" : dvLive ? "Show DV-ARIMA" : label(true, "DV-ARIMA");
    (btn as HTMLButtonElement).disabled = running;
    (vbtn as HTMLButtonElement).disabled = running || dvBusy;
    if (running) ref("arimaProg").innerHTML = arimaProgressText();
    const res = writeupResult();
    if (!res) { out.hidden = true; return; }
    out.hidden = false;
    out.innerHTML = res.ok ? cite(arimaHtml(res, s, M, ui.metric, times()).replace("[auto.arima]", "[ref:forecastpkg]")) : `<p class="ts-warn">${escapeHtml(res.reason)}</p>`;
    renderCompact();
  }
  /** The ARIMA run the write-up describes: DV-ARIMA while it is on the chart, else AutoARIMA (or the run you started). */
  function writeupResult(): ArimaResult | null {
    const s = snap;
    if (!s) return null;
    if (arimaShown === "dv" && arimaLive("dv")) return dv!.result;
    return arima && !arima.running && arima.key === arimaKey(s) ? arima.result : null;
  }
  function downloadArima(): void {
    const s = snap, M = models(), res = writeupResult();
    if (!s || !M || !res || !res.ok) return;
    const rows: string[][] = [["section", "name", "value", "std_error", "extra"]];
    rows.push(["model", res.label, "", "", `${res.searched}; ${res.tried.length} tried`]);
    for (const c of res.coefs) rows.push(["parameter", c.name, String(c.value), c.se === null ? "" : String(c.se), ""]);
    rows.push(["fit", "sigma2", String(res.sigma2), "", ""], ["fit", "loglik", String(res.loglik), "", ""], ["fit", "aic", String(res.aic), "", ""], ["fit", "aicc", String(res.aicc), "", ""], ["fit", "bic", String(res.bic), "", ""]);
    const T = times();
    res.forecast.F.forEach((f, h) => rows.push(["forecast", new Date(T[M.T + h] ?? NaN).toISOString().slice(0, 10), String(f), "", `lo80 ${res.forecast.lo80[h]}; hi80 ${res.forecast.hi80[h]}; lo95 ${res.forecast.lo95[h]}; hi95 ${res.forecast.hi95[h]}`]));
    if (downloadCsv(`${csvBase(s)}-autoarima.csv`, rows)) options.onAction(`Exported the AutoARIMA parameters and ${res.forecast.F.length}-${s.A.g.noun} forecast`);
  }
  function renderDeep(): void {
    const s = snap as TsSnapshot, M = models(), box = ref("deepBox"), pick = selectedModel(s, ui);
    const btn = ref("deepBtn");
    if (!M || !pick || !deep || deep.key !== deepKey(s, pick) || !deep.result) { box.hidden = true; btn.textContent = deepBusy ? "Checking…" : "Deep check"; return; }
    btn.textContent = "Run deep check again";
    box.innerHTML = deepHtml(s, M, pick, deep.result);
    box.hidden = false;
  }

  /** Technical notes for each gap choice, with this series' own numbers. */
  function gapOpts(s: TsSnapshot): [TsGaps, string, string][] {
    const a = s.A, g = a.g, m = a.modelM, fit = g.periods.filter((p) => a.modelN >= 2 * p + 2);
    const shortM = fit.length ? Math.min(...fit) : m, short = Math.max(2, Math.round(shortM / 4)), K = m >= 100 ? 4 : 7;
    const u = (k: number): string => nounFor(g, k);
    const notes: Record<TsGaps, string> = m > 1 ? {
      smart: `Recommended. Gaps of up to ${short} ${u(short)} (a quarter of the shortest season, ${shortM}) take the usual pattern; longer gaps take the nearby typical value. On real hourly data with stretches hidden, each was the more accurate at its gap lengths.`,
      local: `For each empty t: the median of y at t ± k·${m} (the same phase, season ${m}) over the nearest ${2 * K} known values (k = 1, 2, …). Robust to outliers and follows the local level, so a semester or holiday shift is respected. Assumes no trend across the gap.`,
      lastcycle: `Seasonal naive: y(t) = y(t − ${m}). Copies the cycle before exactly, noise included; one odd cycle becomes two.`,
      seasonal: `A straight line through the deseasonalised level from one edge of the gap to the other, plus the robust phase profile (the median, per phase of ${m}, of each value minus its moving average). It hangs on the two edge readings, so it is best for gaps of a few ${g.nouns}.`,
      interp: "A straight line between the two edge values. It ignores the season, so a gap across a daily peak comes out flat.",
      last: "Last observation carried forward. Right for levels that hold until changed (prices, settings); wrong for anything seasonal.",
      zero: "y(t) = 0. Right when no row means nothing happened (sales, counts). These periods then count as real data in the models.",
      leave: "Shown as a break. The models still need an unbroken series, so they bridge gaps with the smart fill. No model learns from filled periods (ETS, Holt-Winters and Theta carry their state across them; the regression leaves them out) and forecast errors are never scored on them.",
    } : {
      smart: "With no season at this grain: a straight line between the levels either side.",
      local: "No season at this grain, so this is the same as the usual pattern: a straight line between the edges.",
      lastcycle: "No season at this grain, so this carries the last value forward.",
      seasonal: "With no season at this grain: a straight line between the levels either side.",
      interp: "A straight line between the two edge values.",
      last: "Last observation carried forward. Right for levels that hold until changed (prices, settings).",
      zero: "y(t) = 0. Right when no row means nothing happened (sales, counts).",
      leave: "Shown as a break. The models bridge it with the smart fill and never score forecast errors on it.",
    };
    return GAP_OPTS.map(([k, label]) => [k, label, notes[k]]);
  }

  /**
   * The answer to what a forecaster asks: what simple model can I use, what high-performing model can I use, and how much better is it.
   * One ranked list below it, lowest error first, with every ARIMA run you started mixed in.
   */
  function candidates(s: TsSnapshot, M: ModelRun): Cand[] {
    const mk = ui.metric, snLock = lockValue(M, "sn", mk), pick = M.auto[mk].pick;
    const heldOf = (k: ModelKey): number | null => {
      const v = lockValue(M, k, mk);
      return M.lockbox && M.models[k].lock && Number.isFinite(v) && Number.isFinite(snLock) && snLock > 0 ? v / snLock : null;
    };
    // Error on the Judge by measure over repeating the last cycle's, on the same folds; after a dragged split, on the held-out actuals.
    const val = (k: ModelKey): number => { const v = M.models[k].metrics[mk]; return mk === "bias" ? Math.abs(v) : v; };
    const base = val("sn");
    const ratio = (k: ModelKey): number => (s.futures?.[k].held?.ratio != null ? ratioOf(s, k) : base > 0 && Number.isFinite(val(k)) ? val(k) / base : NaN);
    const list: Cand[] = M.shown.filter((k) => Number.isFinite(ratio(k))).map((k) => ({
      id: k, key: k, name: MODEL_INFO[k].name, plain: PLAIN[k] ?? "", ratio: ratio(k), held: heldOf(k), simple: BENCHMARKS.includes(k), arima: false,
      tag: k === pick ? "Auto" : "", verdict: CORE_KEYS.includes(k) ? verdictFor(s, M, k) : null,
    }));
    for (const slot of ["arima", "dv"] as const) {
      const ar = arimaRow(s, M, slot), bt = arimaLive(slot)?.backtest;
      // ARIMA's backtest keeps MASE, MAE and WAPE: on another measure it sits out, and the page says so.
      const r = !ar || !bt ? NaN : mk === "mase" ? ar.ratio : mk === "mae" ? bt.mae / M.models.sn.metrics.mae : mk === "wape" ? bt.wape / M.models.sn.metrics.wape : NaN;
      if (!ar || !Number.isFinite(r)) continue;
      const who = slot === "dv" ? "runs automatically after AutoARIMA" : arimaWho();
      const lock = mk === "mae" ? bt?.lockMae ?? null : mk === "mase" ? bt?.lockMase ?? null : null;
      const sn = mk === "mae" ? M.models.sn.lock?.mae ?? NaN : M.models.sn.lock?.mase ?? NaN;
      list.push({ id: slot, key: null, name: ar.label, plain: ar.dv ? `AutoARIMA with the differencing chosen by a forecast vote, ${who}` : `The textbook's automatic ARIMA search, ${who}`, ratio: r, held: lock !== null && sn > 0 ? lock / sn : null, simple: false, arima: true, tag: ar.dv ? "DV-ARIMA" : "AutoARIMA", verdict: ar.verdict });
    }
    // Lowest error first; on a tie the simpler method leads.
    return list.sort((p, q) => p.ratio - q.ratio || Number(q.simple) - Number(p.simple));
  }
  /** What the scatter last drew, so a resize can redraw it without recomputing. */
  let pick: { s: TsSnapshot; M: ModelRun; list: Cand[] } | null = null;
  /**
   * Pick a forecast: every model as a dot, backtest error (up) against complexity (across), with a whisker to its
   * error on the held-back stretch, so a model that won the backtests and slipped on unseen data shows it at a
   * glance. Beside it, the model on the chart, with the lowest-error and best simple models one click away.
   */
  function renderAnswer(s: TsSnapshot, M: ModelRun, list: Cand[]): void {
    const box = ref("answer");
    // A rebuild (a background search finishing) keeps keyboard focus on the dot it was on.
    const focused = document.activeElement instanceof SVGElement && box.contains(document.activeElement) ? document.activeElement.dataset.pcard : undefined;
    if (focused) pickFocus ??= focused;
    if (list.length === 0) { box.innerHTML = ""; pick = null; return; }
    pick = { s, M, list };
    const cycle = cycleWord(s);
    box.innerHTML = `<div class="ts-pick">
      <div class="ts-pick-plot"><div class="ts-pick-head"><b>Most accurate, or simple and good enough?</b><details class="ts-howto"><summary>How to read this</summary><p>Each dot is a model: lower is less error in the backtests, judged by <b>${METRIC_INFO[ui.metric].label}</b>, as a multiple of the benchmark's (repeating the last ${cycle}, 1.00×). The whisker runs to its error on the held-back stretch${M.lockbox ? ", kept aside and never used to rank or pick" : ""}. The backtests forecast ${M.origins.length} earlier stretches of your own history the model had not seen. Complexity runs from benchmarks to blends by how hard a model is to explain and check, not by how many values it fits. Hover a dot for its fitted values; click it to forecast with it.</p></details></div>
        <div class="ts-pick-fig"><svg class="ts-pick-svg" data-ref="pickSvg" role="group" aria-label="Backtest error of each model against how complex it is"></svg></div>
        <div class="ts-pick-legend"><span><i class="ts-lg-ring"></i>forecasting with</span><span><i class="ts-lg-best">◆</i>lowest backtest error</span><span><i class="ts-lg-simple">★</i>best simple model</span><span><i class="ts-lg-whisk"></i>to held-back error</span><span><i class="ts-lg-whisk warn"></i>worse on held-back</span><span><i class="ts-lg-base"></i>benchmark (repeating the last ${cycle}) = 1.00×</span></div>
      </div>
      <aside class="ts-pick-side" data-ref="pickSide"></aside>
    </div>${arimaLive() && !["mase", "mae", "wape"].includes(ui.metric) ? `<p class="ts-note ts-answer-note">AutoARIMA is scored on MASE, MAE and WAPE only, so it is not on the plot for ${METRIC_INFO[ui.metric].label}.</p>` : ""}`;
    drawPick();
    renderPickSide(s, M, list);
    renderSearchNote();
    const autoAr = !arimaPicked() && arimaShown ? arimaLive(arimaShown) : null;
    ref("modelSel").innerHTML = modelOptionsHtml(list, autoAr ? autoAr.label : MODEL_INFO[M.auto[ui.metric].pick].name, arimaPicked() ? arimaShown || "auto" : ui.model);
    const st = arimaStatus();
    if (st?.kind === "running") box.insertAdjacentHTML("beforeend", `<p class="ts-note ts-answer-note ts-provisional" role="status"><span class="ts-donut ts-donut-sm" aria-hidden="true"></span> Provisional: AutoARIMA is still searching. It joins this ranking when it finishes, and if it has the lowest error the forecast changes over to it with a note.</p>`);
    else if (st?.kind === "note") box.insertAdjacentHTML("beforeend", `<p class="ts-note ts-answer-note" role="status">${escapeHtml(st.text)}</p>`);
  }
  /** The model on the chart in a list: the ARIMA run that is shown, else the selected page model. */
  function shownCand(s: TsSnapshot, list: Cand[]): Cand | null {
    const sel = selectedModel(s, ui) as ModelKey;
    return list.find((c) => (arimaShown ? c.id === arimaShown : c.key === sel)) ?? null;
  }
  function renderPickSide(s: TsSnapshot, M: ModelRun, list: Cand[]): void {
    const side = host.querySelector<HTMLElement>("[data-ref=pickSide]");
    if (!side) return;
    const shown = shownCand(s, list) ?? list[0]!;
    const ar = shown.arima && isArSlot(shown.id) ? arimaRow(s, M, shown.id) : null;
    const lead = !ar ? "" : arimaPicked() ? "Picked by you. " : "Auto switched to it: the ARIMA search finished with the lowest error of all. ";
    const why = ar ? `${lead}${escapeHtml(ar.verdict.sentence)} <button type="button" class="ts-link" data-arima-params="1" data-arima-open="1">Parameters</button>` : whyLineHtml(M, ui.metric, ui.model !== "auto");
    side.innerHTML = pickSideHtml(list, shown, why, ui.model !== "auto" || arimaPicked(), simplerNote(M, ui.metric));
  }
  /** Draws the scatter at the plot's real width; called on render and on resize. */
  function drawPick(): void {
    const svg = host.querySelector<SVGSVGElement>("[data-ref=pickSvg]");
    if (!svg || !pick) return;
    const { s, list } = pick;
    const W = Math.max(280, svg.clientWidth || 600), H = svg.clientHeight || 320;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    // A resize redraw keeps keyboard focus on the dot it was on.
    pickFocus ??= (svg.querySelector(":focus") as SVGElement | null)?.dataset.pcard ?? null;
    svg.innerHTML = pickSvg(list, shownCand(s, list), W, H);
    // A dot picked from the keyboard keeps focus through the redraw that its click causes.
    if (pickFocus) { svg.querySelector<SVGElement>(`g.ts-pt[data-pcard="${pickFocus}"]`)?.focus({ preventScroll: true }); pickFocus = null; }
  }
  let pickFocus: string | null = null;
  /** The hover card for one model: its complexity tier, how many values it fits, and each fitted value in plain words. */
  function showPcard(anchor: HTMLElement): void {
    const s = snap, M = models(), box = ref("pcard");
    if (!s || !M || !anchor.isConnected) return;
    const id = anchor.dataset.pcard ?? "";
    let card: ParamCard, name: string;
    if (isArSlot(id)) { const r = arimaLive(id); if (!r) return; card = arimaCard(r); name = r.label; }
    else if ((MODEL_KEYS as readonly string[]).includes(id)) { const k = id as ModelKey; card = paramCard(k, M.models, { m: M.m, seasonal: M.season.mode !== "none", fmt: compact }); name = MODEL_INFO[k].name; }
    else return;
    const rows = card.rows.map(([lab, val, mean]) => `<div class="ts-pc-row"><span>${escapeHtml(lab)}</span><b class="ts-mono">${escapeHtml(val)}</b>${mean ? `<small>${escapeHtml(mean)}</small>` : ""}</div>`).join("");
    box.innerHTML = `<div class="ts-pc-head"><b>${escapeHtml(name)}</b><span class="ts-pc-tier">${escapeHtml(card.tier)}</span></div>`
      + `<div class="ts-pc-count">Fits ${escapeHtml(card.count)}${anchor.dataset.errs ? `<br>${escapeHtml(anchor.dataset.errs)}` : ""}</div>${rows}`
      + (card.note ? `<p class="ts-pc-note">${escapeHtml(card.note)}</p>` : "")
      + `<p class="ts-pc-foot">Every model's values at once: Export, then Model scorecard</p>`;
    box.hidden = false;
    const r = anchor.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    const top = r.bottom + 6 + h <= window.innerHeight - 8 ? r.bottom + 6 : Math.max(8, r.top - h - 6);
    box.style.left = `${left}px`; box.style.top = `${top}px`;
  }
  /** Compare models: every model in one list, lowest error first. */
  function renderCompact(): void {
    ref("pcard").hidden = true;
    const s = snap as TsSnapshot, table = ref("boardCompact"), M = models();
    if (!M || !s.futures) { table.innerHTML = ""; ref("answer").innerHTML = ""; return; }
    const sel = selectedModel(s, ui) as ModelKey;
    const yardKey = sel === "sn" ? null : yardstickOf(s, M, sel).key;
    const list = candidates(s, M);
    renderAnswer(s, M, list);
    const simple = bestSimple(list), best = list[0];
    // A full bar is 1.5x the error of repeating the last cycle: one wild model must not squash the rest into dots.
    const top = 1.5;
    const dot = { good: "var(--ok)", okay: "var(--qa-warn)", poor: "var(--danger)", base: "var(--text-dim)" } as const;
    const heldCell = (c: Cand): string => {
      if (c.id === "sn") return `<span class="ts-dot" data-css="background:${dot.base}"></span>Baseline`;
      if (c.held === null) return `<span class="ts-dot" data-css="background:${dot.base}"></span>Not tested`;
      const better = c.held < 1;
      // One held-back stretch is noisy. A green dot needs the backtests to agree; when they say it is behind, the result is grey.
      const disagrees = better && Number.isFinite(c.ratio) && c.ratio >= 1;
      const colour = disagrees ? dot.base : better ? dot.good : dot.poor;
      const note = disagrees ? `beat it on this one stretch, but the backtests put it ${c.ratio.toFixed(2)}×: not trusted` : `${better ? "beat" : "behind"} repeating the last ${cycleWord(s)}`;
      return `<span class="ts-dot" data-css="background:${colour}"></span>${c.held.toFixed(2)}× <small>${note}</small>`;
    };
    const rows = list.map((c, i) => {
      const tags = [c === best && c !== simple ? '<span class="ts-besttag" title="The model with the least backtest error of all, AutoARIMA included">Lowest error</span>' : "", c === simple ? '<span class="ts-simpletag" title="The simple method with the least backtest error here">Best simple</span>' : c.key === yardKey ? '<span class="ts-yardtag" title="The simple method the verdict compares the forecast with">Yardstick</span>' : "", c.tag ? `<span class="ts-autotag" title="${c.id === "dv" ? "Runs automatically in the background, after AutoARIMA" : c.arima ? (arimaWho() === "run by you" ? "Run by you" : "Runs automatically") : "What the chart shows by default: a steady all-rounder unless another model clearly wins"}">${c.tag}</span>` : "", c.id === "arima" ? '<button type="button" class="ts-link" data-arima-params="1" title="The fitted terms, their meaning and the models tried">Parameters</button>' : ""].join("");
      const info = c.arima ? "autoarima" : c.key;
      const selected = c.arima ? arimaShown === c.id : !arimaShown && c.key === sel;
      return `<tr ${c.arima ? `data-arima="${c.id}"` : `data-model="${c.key}"`} aria-selected="${selected}">
        <td class="ts-rank">${i + 1}</td>
        <td><span class="ts-mname${c.arima ? " ts-mono" : ""}" tabindex="0" data-pcard="${c.id}" aria-describedby="ts-pcard">${escapeHtml(c.name)}</span>${tags}<button type="button" class="ts-info" data-info="${info}" aria-label="How ${escapeHtml(c.name)} works" title="How it works: equations, fitting, sources">ⓘ</button><div class="ts-plain">${escapeHtml(c.plain)}</div></td>
        <td><span class="ts-errtrack"><span class="ts-errbar" data-css="width:${Math.min(100, Math.max(3, (c.ratio / top) * 100)).toFixed(0)}%;opacity:${c.simple ? 0.45 : 0.85}"></span></span><span class="ts-ratio">${c.ratio.toFixed(2)}×</span></td>
        <td>${heldCell(c)}</td></tr>`;
    }).join("");
    table.innerHTML = `<thead><tr><th>#</th><th>Model <small>click a row to see its forecast</small></th><th title="The model's ${METRIC_INFO[ui.metric].label} divided by that of repeating the last ${cycleWord(s)}: below 1× is better. Follows Judge by.">${METRIC_INFO[ui.metric].label}<br><small>vs repeating the last ${cycleWord(s)}</small></th><th title="One more stretch of history, kept aside and never used to rank or pick; the same measure">On held-back data</th></tr></thead><tbody>${rows}</tbody>`;
  }
  function renderBoard(): void {
    const s = snap as TsSnapshot, board = ref("board"), card = ref("modelCard");
    const M = models();
    const fill = (html: string): void => fillBoard(board, ref("flexBox"), ref("flexPark"), html);
    if (!M || !s.futures) { fill(`<tbody><tr><td class="ts-emptycell">${"error" in s.models ? escapeHtml(s.models.error) : ""}</td></tr></tbody>`); card.innerHTML = ""; ref("boardCompact").innerHTML = ""; ref("metricExp").hidden = true; return; }
    const sel = selectedModel(s, ui) as ModelKey, fut = s.futures;
    renderMetricExp(s, M, sel);
    const fullYard = sel === "sn" ? null : yardstickOf(s, M, sel).key;
    const heldMode = M.T < s.A.modelN && fut.sn.held?.ratio != null;
    const mk = ui.metric, best = M.auto[mk].pick;
    const size = (k: ModelKey): number => { const v = M.models[k].metrics[mk]; return v === v ? (mk === "bias" ? Math.abs(v) : v) : Infinity; };
    const maxV = Math.max(...M.shown.map(size).filter(Number.isFinite), 1e-12);
    const keys = [...M.shown].sort((p, q) => size(p) - size(q));
    const info = METRIC_INFO[mk];
    for (const b of ref("cvSeg").querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.cv === M.cv));
    for (const b of ref("trSeg").querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.tr === s.cfg.transform));
    ref<HTMLSelectElement>("metricSel").value = mk;
    ref("boardNote").innerHTML = `Ranked by <b>${info.label}</b> (${info.short.toLowerCase()}), ${M.cv} window, ${M.origins.length} folds. Change the measure with Judge by, above the chart.`;
    fill(`<thead><tr><th>Model</th><th title="${info.short}: ${mk === "bias" ? "nearer zero is better" : "lower is better"}">${info.label} <small>${mk === "bias" ? "nearer 0 is better" : "lower is better"}</small></th><th>${heldMode ? "Held-out" : "Backtest"} error vs repeat-last-cycle</th><th>Grade</th><th title="Selection folds where it beat repeating the last cycle">Folds beaten</th>${M.lockbox ? `<th title="The last fold, held back: never used to rank or pick, so its score is not flattered by the choice">Unseen fold <small>${info.label}, rank</small></th>` : ""}<th>${heldMode ? "Held-out check" : "Band check"}</th></tr></thead><tbody>` +
      keys.map((k) => {
        const m = M.models[k], r = ratioOf(s, k), gd = grade(r, k), f = fut[k], v = size(k);
        const chk = f.held ? `${f.held.hit} of ${f.held.tot} inside 80%` : m.check ? `${m.check.hit} of ${m.check.tot} inside 80%` : "–";
        return `<tr data-model="${k}" aria-selected="${k === sel}">
          <td><span class="ts-mname">${MODEL_INFO[k].name}</span>${k === fullYard ? '<span class="ts-yardtag" title="The simple method the verdict compares the forecast with">Yardstick</span>' : ""}<button type="button" class="ts-info" data-info="${k}" aria-label="How ${MODEL_INFO[k].name} works" title="How ${MODEL_INFO[k].name} works: equations, fitting, sources">ⓘ</button>${k === best && ui.model === "auto" ? `<span class="ts-auto">Auto</span>` : ""}<span class="ts-mmeth">${MODEL_INFO[k].meth}</span></td>
          <td><span class="ts-errbar" data-css="width:${Number.isFinite(v) ? Math.max(4, (v / maxV) * 90).toFixed(0) : 0}px;opacity:${k === "sn" ? 0.35 : 0.85}"></span>${metricText(mk, m.metrics[mk])}</td>
          <td>${r.toFixed(2)}×${heldMode ? ` <small>backtest ${m.ratio.toFixed(2)}×</small>` : ""}</td>
          <td><span class="ts-pill ${gd.cls}">${gd.text}</span></td>
          <td>${k === "sn" ? "–" : `${m.folds.won} of ${m.folds.of}`}</td>${M.lockbox ? `<td>${m.lock ? `${metricText(mk, m.lock[mk])} <small>#${lockRank(M, k, mk)}</small>` : "–"}</td>` : ""}
          <td>${chk}</td></tr>`;
      }).join("") + (() => {
        // AutoARIMA, and DV-ARIMA once its background run has finished.
        return (["arima", "dv"] as const).map((slot) => {
        const ar = arimaRow(s, M, slot);
        if (!ar) return slot === "arima" ? arimaStatusRow(M.lockbox ? 6 : 5) : "";
        const gd = grade(ar.ratio, "ets");
        return `<tr data-arima="${slot}" title="${slot === "arima" ? "Click for the parameters" : "Click to show it on the chart"}"><td><span class="ts-mname ts-mono">${escapeHtml(ar.label)}</span><button type="button" class="ts-info" data-info="autoarima" aria-label="How AutoARIMA works" title="How AutoARIMA works">ⓘ</button><span class="ts-auto">${slot === "arima" && arimaWho() === "run by you" ? "Run by you" : "Automatic"}</span><span class="ts-mmeth">${ar.dv ? "DV-ARIMA, AutoARIMA with the differencing chosen by a forecast vote" : "AutoARIMA, the textbook's automatic search"}; scored on these folds with its order held</span></td>
          <td>${mk === "mase" ? ar.mase.toFixed(2) : "<small>MASE only</small>"}</td><td>${ar.ratio.toFixed(2)}×</td><td><span class="ts-pill ${gd.cls}">${gd.text}</span></td><td>${ar.won} of ${ar.of}</td>${M.lockbox ? `<td>${ar.lockMase !== null ? `${ar.lockMase.toFixed(2)}${ar.rank !== null ? ` <small>#${ar.rank}</small>` : ""}` : "–"}</td>` : ""}<td>–</td></tr>`;
        }).join("");
      })() + "</tbody>");
    card.innerHTML = modelRows(s, sel, mk).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
    renderCompact();
  }
  function renderDrivers(): void {
    const s = snap as TsSnapshot;
    const label = (d: TsConfig["drivers"][number]): string => (d.rule === "lastyear" ? `as ${s.A.g.lyShort.toLowerCase()}` : d.rule === "pct" ? `${d.pct >= 0 ? "+" : "−"}${Math.abs(d.pct)}%` : "held");
    const chips = s.cfg.drivers.map((d, k) => `<button type="button" class="ts-drv" data-drv="${k}" aria-haspopup="menu"><b>${escapeHtml(d.col)}</b> <span>· ${label(d)}</span> ▾</button>`);
    chips.push(`<button type="button" class="ts-drv add" data-drv="add" aria-haspopup="menu">+ Add column</button>`);
    ref("drivers").innerHTML = chips.join("");
  }
  function renderPatterns(): void {
    const s = snap as TsSnapshot;
    const grid = ref("patGrid");
    if (!s.patterns) { grid.innerHTML = `<p class="ts-patempty">Working out the typical day and week…</p>`; ref("patFacts").innerHTML = ""; return; }
    const { facts, figures } = patternsHtml(s.patterns, measureWord(s), grid.clientWidth || 900, s.table.cadence, s.table.end - s.table.start);
    ref("patFacts").innerHTML = facts;
    grid.innerHTML = figures;
  }
  function renderTable(): void {
    const s = snap as TsSnapshot, a = s.A, wrap = ref("tableWrap");
    const T = times(), [i0, i1] = visibleRange();
    const P = proj();
    // The forecast the chart shows: an ARIMA run has its own 80% and 95% bands, so its columns take the nearer of the two.
    const ar = P ? arimaShown && arimaLive(arimaShown) : null, a95 = ui.inner > 87.5, lvl = ar ? (a95 ? "95" : "80") : levelText(ui.inner);
    const lbl = P ? [`Forecast <small${ar ? ' class="ts-mono"' : ""}>${escapeHtml(ar ? ar.label : MODEL_INFO[P.key].name)}</small>`, `${lvl}% low`, `${lvl}% high`] : [];
    const tableBand = !P ? null : ar ? { lo: a95 ? ar.forecast.lo95 : ar.forecast.lo80, hi: a95 ? ar.forecast.hi95 : ar.forecast.hi80 } : bandsOf(P.f, s.A.nonNeg).inner;
    const tableF = ar ? ar.forecast.F : P?.f.F;
    const dec = s.dec.dec;
    const head = `<tr><th>Period</th><th>Status</th><th>Actual <small>${measureWord(s)}</small></th>${ui.mode === "explore" ? `<th>Rolling ${escapeHtml(s.cfg.smoothStat)}</th>` : ""}${ui.mode === "decompose" ? "<th>Trend</th><th>Seasonal</th><th>Remainder</th>" : ""}${lbl.map((l) => `<th>${l}</th>`).join("")}</tr>`;
    const rows: string[] = [];
    const fillWord = GAP_OPTS.find((o) => o[0] === s.cfg.gaps)?.[1] ?? "filled";
    // At most 400 rows: the latest in view, so the forecast is never cut off.
    const from = Math.max(i0, i1 - 399);
    for (let i = from; i <= i1; i++) {
      const h = P ? i - P.T : -1, inP = !!P && h >= 0 && h < P.H;
      const status = i >= a.n ? ["forecast", "Forecast"] : a.filled[i] ? ["filled", `No rows; ${fillWord}`] : !(a.y[i] === a.y[i]) ? ["empty", "No rows"]
        : inP ? ["heldout", "Actual, held out"] : a.partial[i] ? ["partial", "Actual, partial"] : ["actual", "Actual"];
      let tail = "";
      if (P && tableBand && tableF) tail = inP ? `<td>${full(tableF[h])}</td><td>${full(tableBand.lo[h])}</td><td>${full(tableBand.hi[h])}</td>` : "<td></td><td></td><td></td>";
      rows.push(`<tr class="ts-row-${status[0]}"><td>${periodLabel(a.g, T[i])}</td><td class="ts-status">${status[1]}</td><td>${i < a.n ? full(a.y[i]) : ""}</td>` +
        (ui.mode === "explore" ? `<td>${i < a.modelN ? full(s.smooth[i]) : ""}</td>` : "") +
        (ui.mode === "decompose" ? (dec && i < a.modelN ? `<td>${full(dec.trend[i])}</td><td>${full(dec.seasonal[i])}</td><td>${full(dec.rem[i])}</td>` : "<td></td><td></td><td></td>") : "") + tail + "</tr>");
    }
    const shown = rows.length, inView = i1 - i0 + 1;
    wrap.innerHTML = `<p class="ts-table-note">${nf.format(shown)} ${nounFor(a.g, shown)} in view${inView > shown ? ` (the latest ${nf.format(shown)} of ${nf.format(inView)}; zoom in for earlier ones)` : ""}. Pan or zoom the chart to change them; Export ▾ downloads every period.</p><table><thead>${head}</thead><tbody>${rows.join("")}</tbody></table>`;
  }

  // ---------------------------------------------------------------- frame loop
  const need = { ui: false, stat: false, nav: false, panel: false, ov: false, table: false };
  let raf = 0;
  function invalidate(...keys: (keyof typeof need)[]): void {
    for (const k of keys) need[k] = true;
    if (!raf && visible) raf = requestAnimationFrame(frame);
  }
  function frame(now: number): void {
    raf = 0;
    if (!snap || !visible) return;
    if (viewAnim) {
      const t = Math.min(1, (now - viewAnim.start) / viewAnim.dur);
      const e = 1 - Math.pow(1 - t, 3);
      view = [viewAnim.from[0] + (viewAnim.to[0] - viewAnim.from[0]) * e, viewAnim.from[1] + (viewAnim.to[1] - viewAnim.from[1]) * e];
      if (t >= 1) viewAnim = null;
      need.stat = need.nav = need.panel = need.ov = true;
      if (tableOpen) need.table = true;
    }
    if (reveal < 1) { reveal = reduceMotion.matches ? 1 : Math.min(1, (now - revealStart) / 520); need.stat = true; }
    if (need.ui) { need.ui = false; renderUI(); }
    if (need.stat) { need.stat = false; renderHero(); }
    if (need.nav) { need.nav = false; renderNav(); }
    if (need.panel) { need.panel = false; renderDec(); renderDecOverlay(); }
    if (need.table) { need.table = false; if (tableOpen) renderTable(); }
    compose(now);
    if (need.ov || pulse) { need.ov = false; renderOverlay(now); }
    if (viewAnim || reveal < 1 || fade || pulse) raf = requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- actions
  function change(patch: Partial<TsConfig>, opts: { fade?: boolean } = {}): void {
    if (!cfg) return;
    if (opts.fade !== false) startFade();
    cfg = { ...cfg, ...patch };
    fetchSeries();
  }
  /** The inner and outer bands at the chosen levels, rescaled from the two the models build (see bands.ts); kept per forecast. */
  const bandCache = new WeakMap<object, { key: string; value: { inner: { lo: Float64Array; hi: Float64Array }; outer: { lo: Float64Array; hi: Float64Array } } }>();
  function bandsOf(f: Fc, nonNeg: boolean): { inner: { lo: Float64Array; hi: Float64Array }; outer: { lo: Float64Array; hi: Float64Array } } {
    const key = `${ui.inner}|${ui.outer}|${nonNeg}`;
    const hit = bandCache.get(f);
    if (hit && hit.key === key) return hit.value;
    const inner = bandAtLevel(f, ui.inner, nonNeg);
    const value = { inner, outer: ui.outer > 0 ? bandAtLevel(f, ui.outer, nonNeg) : inner };
    bandCache.set(f, { key, value });
    return value;
  }
  function uiChange(patch: Partial<UiState>): void {
    // Back to Auto keeps an ARIMA run Auto had switched to; any other choice of model replaces it.
    if ("model" in patch) { arimaShown = patch.model === "auto" && arimaAuto && arimaLive(arimaAuto) ? arimaAuto : false; arimaNote = ""; arimaByHand = false; }
    Object.assign(ui, patch);
    if (snap) INS = makeInsights();
    invalidate("ui", "stat", "nav", "ov");
  }
  function flyTo(target: [number, number]): void {
    const to = clampView(target);
    if (reduceMotion.matches || !view) { view = to; invalidate("stat", "nav", "panel", "ov"); return; }
    viewAnim = { from: [view[0], view[1]], to, start: performance.now(), dur: 380 };
    invalidate();
  }
  function focusIndex(i: number): void {
    const a = A(), w = Math.max(10, Math.round(a.g.ctx * 0.5));
    flyTo([a.t[Math.max(0, i - w)], a.t[Math.min(a.n - 1, i + w)]]);
    pulse = { indices: [i], rule: null, start: performance.now() + 200 };
    hoverIdx = i;
  }
  function setMode(mode: TsMode): void {
    if (ui.mode === mode || !snap) return;
    const v = V();
    const wasAtEnd = view && Math.abs(v[1] - fullView()[1]) < (v[1] - v[0]) * 0.05;
    ui.mode = mode;
    allT = null; hoverIdx = -1; ghostModel = null;
    if (mode === "forecast") { reveal = 0; revealStart = performance.now(); }
    INS = makeInsights();
    if (mode === "forecast") view = clampView(forecastView());
    else if (wasAtEnd || !view) view = clampView([fullView()[1] - (v[1] - v[0]), fullView()[1]]);
    else view = clampView(view);
    // Patterns are computed on demand: ask once the tab is opened.
    if (mode === "patterns" && !snap.patterns) fetchSeries();
    invalidate("ui", "stat", "nav", "panel", "ov");
    requestAnimationFrame(() => { layout(); invalidate("stat", "panel", "ui"); });
  }
  function runAction(act: TsAction): void {
    switch (act.kind) {
      case "fullView": flyTo(fullView()); break;
      case "focus": focusIndex(act.i); break;
      case "showChange": {
        const a = A(), ctxW = a.g.ctx;
        flyTo([a.t[Math.max(0, act.k - Math.round(ctxW * 0.75))], a.t[Math.min(a.modelN - 1, act.k + Math.round(ctxW * 0.6))]]);
        pulse = { indices: [], rule: act.k, start: performance.now() };
        break;
      }
      case "mode": setMode(act.mode); break;
      case "forecastView": setMode("forecast"); flyTo(forecastView()); break;
      case "grain": choose("grain", act.grain); break;
      case "agg": choose("agg", act.agg); break;
      case "addDriver": driverAction(`add:${act.col}`); setMode("forecast"); break;
      case "pickGroup": change({ group: act.index }); break;
    }
  }
  /** Split by this column and show the one value: the rows of a single station, store or sensor. */
  function pickSeries(col: number, label: string): void {
    if (!cfg) return;
    const apply = (): void => { const i = snap?.table.groups.indexOf(label) ?? -1; if (i >= 0) change({ group: i }); };
    if (col !== groupColumn) { groupColumn = col; cfg = { ...cfg, group: -1 }; afterFetch = apply; fetchSeries(); } else apply();
  }
  /** Split by this column and open the list of its values, searchable. */
  function openSeriesPicker(col: number): void {
    if (!cfg) return;
    const open = (): void => { window.setTimeout(() => { const b = host.querySelector<HTMLElement>('.ts-tok[data-tok="group"]'); if (b) openPop(b, "group"); }, 80); };
    if (col !== groupColumn) { groupColumn = col; cfg = { ...cfg, group: -1 }; afterFetch = open; fetchSeries(); } else open();
  }
  function choose(key: TokenKey, val: string): void {
    if (!cfg) return;
    if (key === "date") {
      const next = Number(val);
      if (next !== dateColumn) { dateColumn = next; cfg = null; view = null; snap = null; fetchSeries(); }
      return;
    }
    if (key === "source") {
      if (val !== source) { source = val; groupColumn = -1; cfg = null; view = null; snap = null; shape = null; fetchSeries(); }
      return;
    }
    if (key === "groupBy") {
      const next = Number(val);
      if (next !== groupColumn) { groupColumn = next; cfg = { ...cfg, group: -1 }; fetchSeries(); }
      return;
    }
    const patch: Partial<TsConfig> = {};
    if (key === "grain") {
      const id = val as GrainId;
      Object.assign(patch, { grain: id, smoothW: GRAINS[id].smooth, split: null, horizon: null, period: null });
      hoverIdx = -1;
      afterFetch = () => { view = clampView(ui.mode === "forecast" ? forecastView() : fullView()); };
    } else if (key === "agg") patch.agg = val as TsAgg;
    else if (key === "measure") { patch.measure = val; patch.drivers = cfg.drivers.filter((d) => d.col !== val); }
    else if (key === "group") patch.group = Number(val);
    else if (key === "holidays") { patch.holidays = val; saveHolidays(val); }
    else if (key === "gaps") patch.gaps = val as TsGaps;
    else if (key === "partial") patch.partial = val as TsConfig["partial"];
    change(patch);
  }
  function showRows(i: number): void {
    const a = A(), T = times(), s = snap as TsSnapshot;
    const end = (i + 1 < a.n ? a.t[i + 1] : bucketStart(s.table, a.g, i + 1)) - 1;
    options.onShowRows(viewSource()?.timeColumn ?? dateColumn, T[i], end);
  }
  function exportCsv(): void {
    const s = snap;
    if (!s) return;
    const a = s.A, d = s.dec.dec, P = proj() ?? (() => {
      const key = selectedModel(s, { ...ui, mode: "forecast" });
      return key && !("error" in s.models) && s.futures ? { T: s.models.T, H: s.models.H, f: s.futures[key], key } : null;
    })();
    const T = times();
    const iso = (ms: number): string => new Date(ms).toISOString().slice(0, a.g.unit === "min" ? 16 : 10).replace("T", " ");
    const rows: string[][] = [["period_start", "period", "row_type", "value", "filled", "rolling", "trend", "seasonal", "remainder", "model", "forecast", "forecast_lo80", "forecast_hi80", "forecast_lo95", "forecast_hi95"]];
    const last = P ? Math.max(a.n - 1, P.T + P.H - 1) : a.n - 1;
    for (let i = 0; i <= last; i++) {
      const h = P ? i - P.T : -1, inP = !!P && h >= 0 && h < P.H;
      const num = (v: number | undefined): string => (v === undefined || !(v === v) ? "" : String(Math.round(v * 1e6) / 1e6));
      rows.push([
        iso(T[i]), periodLabel(a.g, T[i]), i >= a.n ? "forecast" : a.filled[i] ? "filled" : !(a.y[i] === a.y[i]) ? "empty" : inP ? "actual (held out)" : "actual",
        i < a.n ? num(a.y[i]) : "", i < a.n && a.filled[i] ? "1" : "",
        i < a.modelN ? num(s.smooth[i]) : "", d && i < a.modelN ? num(d.trend[i]) : "", d && i < a.modelN ? num(d.seasonal[i]) : "", d && i < a.modelN ? num(d.rem[i]) : "",
        inP && P ? MODEL_INFO[P.key].name : "", inP && P ? num(P.f.F[h]) : "", inP && P ? num(P.f.lo80[h]) : "", inP && P ? num(P.f.hi80[h]) : "", inP && P ? num(P.f.lo95[h]) : "", inP && P ? num(P.f.hi95[h]) : "",
      ]);
    }
    const base = `${options.datasetName() || "series"}-${s.cfg.agg === "count" ? "rows" : s.cfg.measure ?? "value"}-${a.g.id}`.replace(/[^\w.-]+/g, "_");
    if (downloadCsv(`${base}.csv`, rows)) options.onAction(`Exported ${nf.format(rows.length - 1)} ${a.g.nouns} with trend, season and forecast`);
  }
  const csvIso = (s: TsSnapshot) => (ms: number): string => new Date(ms).toISOString().slice(0, s.A.g.unit === "min" ? 16 : 10).replace("T", " ");
  const csvBase = (s: TsSnapshot): string => `${options.datasetName() || "series"}-${s.cfg.agg === "count" ? "rows" : s.cfg.measure ?? "value"}-${s.A.g.id}`.replace(/[^\w.-]+/g, "_");
  function exportForecast(): void {
    const s = snap, key = s ? selectedModel(s, { ...ui, mode: "forecast" }) : null;
    if (!s || !key) return;
    // The forecast on the chart: the ARIMA run when one is shown.
    const ar = ui.mode === "forecast" && arimaShown ? arimaLive(arimaShown) : null;
    const rows = forecastRows(s, key, times(), csvIso(s), (ms) => periodLabel(s.A.g, ms), ar ? { name: ar.label, f: ar.forecast } : undefined);
    if (downloadCsv(`${csvBase(s)}-forecast.csv`, rows)) options.onAction(`Exported the ${nf.format(rows.length - 1)}-${s.A.g.noun} forecast (${ar ? ar.label : MODEL_INFO[key].name}) with 80% and 95% bands`);
  }
  function exportScorecard(): void {
    const s = snap;
    if (!s) return;
    const rows = scorecardRows(s, ui.metric, selectedModel(s, { ...ui, mode: "forecast" }), csvIso(s));
    if (downloadCsv(`${csvBase(s)}-models.csv`, rows)) options.onAction(`Exported the scorecard for ${rows.length - 1} models: every measure, check and parameter`);
  }
  async function exportBacktest(): Promise<void> {
    const s = snap;
    if (!s || !cfg) return;
    const msg = await options.request({ dateColumn, groupColumn, config: cfg, mode: "forecast", source, backtest: true });
    const bt = msg?.snapshot?.backtest;
    if (!bt) { options.onAction("The backtest could not be read for export"); return; }
    const rows = backtestRows(msg!.snapshot!, bt, times(), csvIso(s));
    if (downloadCsv(`${csvBase(s)}-backtest.csv`, rows)) options.onAction(`Exported ${nf.format(rows.length - 1)} backtest rows: each model, fold and step ahead, with the actual`);
  }
  function openExportMenu(anchor: HTMLElement): void {
    const ok = !!snap && !("error" in snap.models) && !!snap.futures;
    openMenu(anchor, [
      { label: "Forecast: future periods and bands", disabled: !ok, title: "The shown model's forecast with 80% and 95% bands", action: exportForecast },
      { label: "Series and forecast: every period", title: "Actuals, filled periods, rolling, trend, season and the forecast, one row per period", action: exportCsv },
      { label: "Model scorecard: measures and parameters", disabled: !ok, title: "One row per model: MASE, MAE, RMSE, WAPE, sMAPE, MAPE, bias, checks, validation and fitted parameters", action: exportScorecard },
      { label: "Backtest detail: every fold, step and model", disabled: !ok, title: "Actual vs forecast for each model, fold and step ahead, to recompute any measure", action: () => void exportBacktest() },
    ]);
  }

  // ---------------------------------------------------------------- popovers
  let popKey: TokenKey | "driver" | null = null;
  /** Below the anchor when it fits, else above it, else pinned inside the window (and scrolling). */
  function placePop(anchor: Element): void {
    POP.hidden = false;
    const r = anchor.getBoundingClientRect(), h = POP.offsetHeight, vh = window.innerHeight;
    POP.style.left = Math.max(8, Math.min(window.innerWidth - POP.offsetWidth - 8, r.left)) + "px";
    const top = r.bottom + 6 + h <= vh - 8 ? r.bottom + 6 : r.top - 6 - h >= 8 ? r.top - 6 - h : Math.max(8, vh - h - 8);
    POP.style.top = top + "px";
  }
  function openPop(anchor: Element, key: TokenKey): void {
    if (!snap) return;
    popKey = key;
    const cur = tokValue(key), info = snap.table;
    POP.dataset.key = key;
    POP.innerHTML = tokenOpts(key).map(([val, label, hint]) => {
      const off = key === "grain" && info.tooFine[val as GrainId];
      return `<button type="button" role="menuitemradio" data-val="${escapeHtml(val)}" aria-checked="${cur === val}"${off ? ` disabled title="Finer than the data: most periods would be empty"` : ""}>${escapeHtml(label)}${hint ? ` <small>${escapeHtml(hint)}</small>` : ""}</button>`;
    }).join("");
    // Hundreds of stations or stores: a search box above the list, filtering as you type.
    const options = POP.querySelectorAll<HTMLButtonElement>("button[data-val]");
    if (options.length > 12) {
      const search = document.createElement("input");
      search.type = "search"; search.placeholder = `Find among ${options.length}…`; search.className = "ts-pop-search"; search.setAttribute("aria-label", "Find a value");
      search.addEventListener("input", () => {
        const q = search.value.trim().toLowerCase();
        options.forEach((b) => { b.hidden = q !== "" && !(b.textContent ?? "").toLowerCase().includes(q); });
      });
      search.addEventListener("keydown", (e) => { if (e.key === "Enter") POP.querySelector<HTMLButtonElement>("button[data-val]:not([hidden])")?.click(); });
      POP.prepend(search);
      placePop(anchor);
      search.focus();
      return;
    }
    placePop(anchor);
    (POP.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? POP.querySelector<HTMLButtonElement>("button"))?.focus();
  }
  function closePop(): void { POP.hidden = true; popKey = null; }
  function fmtRecent(col: string): string { const v = snap?.driverRecent[col]; return v === undefined ? "–" : fmtNum(v); }
  function openDriverPop(anchor: Element, k: number): void {
    if (!cfg) return;
    popKey = "driver";
    const d = cfg.drivers[k], s = snap as TsSnapshot;
    POP.innerHTML = `<div class="ts-pop-title"><b>${escapeHtml(d.col)}</b> after the data ends</div>` +
      ([["hold", `Hold at its recent level (${fmtRecent(d.col)})`], ["lastyear", `Same as ${s.A.g.lyAgo}`], ["pct", "Change from its recent level"]] as const)
        .map(([r, l]) => `<button type="button" role="menuitemradio" data-drv-act="rule:${k}:${r}" aria-checked="${d.rule === r}">${l}</button>`).join("") +
      `<div class="ts-pop-range"${d.rule === "pct" ? "" : " hidden"}><input type="range" data-ref="drvPct" min="-25" max="25" step="1" value="${d.pct}" aria-label="Change in ${escapeHtml(d.col)}"><output data-ref="drvPctOut">${d.pct >= 0 ? "+" : "−"}${Math.abs(d.pct)}%</output></div>` +
      `<button type="button" data-drv-act="remove:${k}">Remove driver <small>fit without it</small></button>`;
    placePop(anchor);
    POP.querySelector<HTMLInputElement>('[data-ref="drvPct"]')?.addEventListener("input", (e) => {
      const pctNow = Number((e.target as HTMLInputElement).value);
      const out = POP.querySelector('[data-ref="drvPctOut"]');
      if (out) out.textContent = `${pctNow >= 0 ? "+" : "−"}${Math.abs(pctNow)}%`;
      if (cfg) change({ drivers: cfg.drivers.map((x, j) => (j === k ? { ...x, pct: pctNow } : x)) }, { fade: false });
    });
    (POP.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? POP.querySelector<HTMLButtonElement>("button"))?.focus();
  }
  function openAddDriver(anchor: Element): void {
    if (!cfg || !snap) return;
    popKey = "driver";
    const c = cfg;
    const spare = snap.table.columns.filter((col) => !c.drivers.some((d) => d.col === col.name) && (col.name !== c.measure || c.agg === "count"));
    // The holiday calendar, when a region is chosen, is a column that can be a driver, and its future is known.
    if (c.holidays && !c.drivers.some((d) => d.col === HOLIDAY_COL)) spare.push({ name: HOLIDAY_COL, flag: true, timeLike: null, repeated: false });
    // Months and quarters: the count of working days, from the same calendar.
    if (c.holidays && snap.A.g.unit === "month" && snap.A.g.n <= 3 && !c.drivers.some((d) => d.col === WORKDAY_COL)) spare.push({ name: WORKDAY_COL, flag: false, timeLike: null, repeated: false });
    const about = (col: (typeof spare)[number]): string => col.name === WORKDAY_COL ? "weekdays that are not holidays, per period; known ahead" : col.name === HOLIDAY_COL ? "0/1, share of the period that is a holiday; known ahead" : (col.flag ? "0/1, share of rows per period" : col.timeLike ? "counts time or names a date part" : "numeric, mean per period");
    POP.innerHTML = `<div class="ts-pop-title">Columns that move the series. Trend and seasons are built in.</div>` +
      (spare.length ? spare.map((col) => `<button type="button" data-drv-act="add:${escapeHtml(col.name)}"><b class="ts-mono">${escapeHtml(col.name)}</b> <small>${about(col)}</small></button>`).join("")
        : `<div class="ts-pop-title">Every numeric column in this table is already a driver.</div>`);
    placePop(anchor);
    POP.querySelector<HTMLButtonElement>("button")?.focus();
  }
  function driverAction(act: string): void {
    if (!cfg || !snap) return;
    const [kind, a, ...rest] = act.split(":");
    const b = rest.join(":");
    let drivers = cfg.drivers;
    if (kind === "rule") {
      const k = Number(a), rule = b as TsConfig["drivers"][number]["rule"];
      drivers = drivers.map((d, j) => (j === k ? { ...d, rule } : d));
      if (rule === "pct") {
        cfg = { ...cfg, drivers };
        const anchor = host.querySelector(`[data-drv="${k}"]`);
        fetchSeries();
        if (anchor) openDriverPop(anchor, k);
        return;
      }
    } else if (kind === "remove") drivers = drivers.filter((_, j) => j !== Number(a));
    else if (kind === "add") {
      const col = [a, b].filter(Boolean).join(":");
      const flag = snap.table.columns.find((c) => c.name === col)?.flag;
      drivers = [...drivers, { col, rule: flag ? "lastyear" : "hold", pct: 0 }];
    }
    closePop();
    change({ drivers }, { fade: false });
  }

  // ---------------------------------------------------------------- events
  host.addEventListener("click", (e) => {
    const target = e.target as Element;
    if (target.closest("[data-miss-metric]")) { const sel = ref("metricSel") as HTMLSelectElement; sel.scrollIntoView({ block: "center", behavior: "smooth" }); sel.focus(); return; }
    const sb = target.closest<HTMLElement>("[data-sentinel]");
    if (sb) {
      const col = Number(sb.dataset.sentinel);
      const hit = metas[col]?.suggestions.find((x) => x.kind === "sentinel" && x.value === ref("sentinel").dataset.value);
      if (hit) options.onApplySuggestion(col, hit);
      return;
    }
    const ud = target.closest<HTMLElement>("[data-use-date]");
    if (ud) { options.onUseAsDate(Number(ud.dataset.useDate), ud.dataset.useOrder ?? ""); return; }
    const t = target.closest<HTMLButtonElement>(".ts-tok");
    if (t && !t.disabled) { openPop(t, t.dataset.tok as TokenKey); e.stopPropagation(); return; }
    const da = target.closest<HTMLElement>("[data-drv-act]");
    if (da) { driverAction(da.dataset.drvAct ?? ""); return; }
    const dc = target.closest<HTMLElement>("[data-drv]");
    if (dc) { if (dc.dataset.drv === "add") openAddDriver(dc); else openDriverPop(dc, Number(dc.dataset.drv)); e.stopPropagation(); return; }
    const opt = target.closest<HTMLButtonElement>(".ts-popover button[data-val]");
    if (opt && popKey && popKey !== "driver") { const key = popKey; closePop(); choose(key, opt.dataset.val ?? ""); return; }
    if (!target.closest(".ts-popover")) closePop();
    const more = target.closest<HTMLElement>("[data-more]");
    if (more) {
      const kind = more.dataset.more ?? "";
      if (insOpen.has(kind)) insOpen.delete(kind); else insOpen.add(kind);
      const open = insOpen.has(kind), p = more.parentElement?.querySelector<HTMLElement>("p");
      p?.classList.toggle("ts-clamp", !open);
      more.textContent = open ? "Less ▴" : "More ▾";
      more.setAttribute("aria-expanded", String(open));
      return;
    }
    if (target.closest("[data-ref=heroFold]")) { host.classList.toggle("ts-chart-open"); renderModePanel(); layout(); invalidate("ui", "stat", "nav"); return; }
    const mixedAct = target.closest<HTMLElement>("[data-mixed]");
    if (mixedAct && cfg) {
      const what = mixedAct.dataset.mixed;
      if (what === "one") {
        const col = Number(mixedAct.dataset.col);
        if (col !== groupColumn) { groupColumn = col; cfg = { ...cfg, group: 0 }; fetchSeries(); }
        else change({ group: 0 });
      } else if (what === "expand") { mixedOpen.add(ref("mixed").dataset.keep ?? ""); renderUI(); }
      else if (what === "pick") pickSeries(Number(mixedAct.dataset.col), mixedAct.dataset.label ?? "");
      else if (what === "more") openSeriesPicker(Number(mixedAct.dataset.col));
      else if (what === "mean") change({ agg: "mean" });
      else if (what === "rows") {
        // A series narrowed to one value ("cargo type = Express"): that column is shown and marked in the peek.
        const filtered = cfg.group >= 0 && groupColumn >= 0;
        const input = { group: cfg.group, keyColumn: Number(ref("mixed").dataset.keyCol ?? -1), ...(cfg.measure ? { measure: cfg.measure } : {}), ...(filtered ? { filterColumn: groupColumn } : {}) };
        const kind = ref("mixed").dataset.keyKind === "key" ? "key" : "pick";
        const label = filtered ? (snap?.table.groups[cfg.group] ?? null) : null;
        void options.exampleRows?.(input).then((data) => { if (data) openSeriesExample(data, kind, label); }).catch(() => undefined);
      }
      else if (what === "keep") {
        keptMixed.add(ref("mixed").dataset.keep ?? "");
        renderUI();
      }
      return;
    }
    const ins = target.closest<HTMLElement>("[data-ins]");
    if (ins) { const [k, j] = (ins.dataset.ins ?? "0:0").split(":").map(Number); const act = INS[k]?.acts[j]?.act; if (act) runAction(act); invalidate("ov", "stat", "nav"); }
    const step = target.closest<HTMLElement>("[data-step]");
    if (step) {
      const id = step.dataset.step;
      if (id === "resample") openPop(step, "grain");
      else if (id === "fill") openPop(step, "gaps");
      else if (id === "smooth") uiChange({ showSmooth: !ui.showSmooth });
      else if (id === "compare") uiChange({ lastYear: !ui.lastYear });
      else if (id === "diff") uiChange({ diff: !ui.diff, diffLag: ui.diffLag || defaultLag() });
    }
    const hp = target.closest<HTMLElement>("[data-h]");
    if (hp) { afterFetch = () => { allT = null; flyTo(forecastView()); }; change({ horizon: Number(hp.dataset.h) }, { fade: false }); }
    const per = target.closest<HTMLElement>("[data-period]");
    if (per) change({ period: Number(per.dataset.period) });
    const regrain = target.closest<HTMLElement>("[data-ref=decGrain]");
    if (regrain?.dataset.grain) choose("grain", regrain.dataset.grain);
    const st = target.closest<HTMLElement>("[data-stat]");
    if (st) change({ smoothStat: st.dataset.stat as TsConfig["smoothStat"] }, { fade: false });
    if (target.closest("[data-measure-guide]")) { ref("guideBtn").click(); return; }
    const info = target.closest<HTMLElement>("[data-info]");
    if (info) { openDocs(info.dataset.info!); return; }
    const yardUse = target.closest<HTMLElement>("[data-yard-use]");
    if (yardUse) { uiChange({ model: yardUse.dataset.yardUse as ModelKey }); return; }
    if (target.closest("[data-arima-open]")) { folds.compute = true; applyFolds(); ref("arimaOut").scrollIntoView({ block: "start", behavior: "smooth" }); return; }
    const arimaRowEl = target.closest<HTMLElement>("tr[data-arima]");
    if (arimaRowEl && !info) {
      if (target.closest("[data-arima-params]")) { folds.compute = true; applyFolds(); ref("arimaOut").scrollIntoView({ block: "start", behavior: "smooth" }); return; }
      showArima(arimaRowEl.dataset.arima === "dv" ? "dv" : "arima");
      return;
    }
    const ansShow = target.closest<HTMLElement>("[data-ans-show]");
    if (ansShow) {
      let k = ansShow.dataset.ansShow!;
      const Mx = models();
      // Auto's own pick is Auto again, unless Auto has since switched to an ARIMA run: then it is a choice of its own.
      if (Mx && k === Mx.auto[ui.metric].pick && !(arimaAuto && arimaLive(arimaAuto))) k = "auto";
      // A dot on the scatter updates the scatter in place; the buttons take you up to the chart.
      const stay = !!ansShow.dataset.ansStay;
      if (isArSlot(k)) showArima(k, !stay); else uiChange({ model: k as ModelKey | "auto" });
      if (!stay && !isArSlot(k)) ref("hero").scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    const row = target.closest<HTMLElement>("tr[data-model]");
    if (row && snap) { const M = models(), k = row.dataset.model as ModelKey; uiChange({ model: M && k === M.auto[ui.metric].pick && ui.model !== "auto" ? "auto" : k }); }
    const tab = target.closest<HTMLElement>(".ts-modes [data-mode]");
    if (tab) setMode(tab.dataset.mode as TsMode);
    const preset = target.closest<HTMLElement>("[data-span]");
    if (preset && snap) {
      const days = Number(preset.dataset.span);
      for (const b of ref("presets").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === preset));
      const [, d1] = fullView();
      flyTo(days ? [d1 - days * DAY, d1] : fullView());
    }
  });
  document.addEventListener("click", (e) => { if (!host.contains(e.target as Node)) closePop(); });
  POP.addEventListener("keydown", (e) => {
    const items = [...POP.querySelectorAll<HTMLButtonElement>("button")];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") { items[(i + 1) % items.length]?.focus(); e.preventDefault(); }
    if (e.key === "ArrowUp") { items[(i - 1 + items.length) % items.length]?.focus(); e.preventDefault(); }
    if (e.key === "Escape") closePop();
  });
  const on = (name: string, ev: string, fn: (e: Event) => void): void => ref(name).addEventListener(ev, fn);
  const setBands = (): void => {
    const inner = parseLevel(ref<HTMLInputElement>("bandInner").value) ?? ui.inner;
    const typed = parseLevel(ref<HTMLInputElement>("bandOuter").value);
    // The outer band is wider by definition; one that is not wider than the inner is the same as none.
    const outer = typed !== null && typed > inner ? typed : 0;
    uiChange({ inner, outer });
    saveBands(inner, outer);
  };
  on("bandInner", "change", setBands);
  on("bandOuter", "change", setBands);
  const readNum = (el: HTMLInputElement, lo: number, hi: number): number | null => {
    const v = Math.round(Number(el.value));
    if (el.value.trim() === "" || !Number.isFinite(v)) return null;
    return Math.max(lo, Math.min(hi, v));
  };
  const onNum = (name: string, fn: (el: HTMLInputElement) => void): void => {
    on(name, "change", (e) => { const el = e.target as HTMLInputElement; fn(el); el.blur(); });
    on(name, "keydown", (e) => { const el = e.target as HTMLInputElement; if ((e as KeyboardEvent).key === "Enter") { fn(el); el.select(); } });
  };
  on("smoothW", "input", (e) => { change({ smoothW: Number((e.target as HTMLInputElement).value) }, { fade: false }); ui.showSmooth = true; });
  onNum("smoothWNum", (el) => { const v = snap && readNum(el, 2, maxSmooth()); if (v) { ui.showSmooth = true; change({ smoothW: v }, { fade: false }); } });
  onNum("hNum", (el) => { const v = snap && readNum(el, 1, snap.maxH); if (v) change({ horizon: v }, { fade: false }); });
  const zoomBy = (k: number): void => {
    if (!view) return;
    const c = (view[0] + view[1]) / 2;
    for (const b of ref("presets").querySelectorAll("button")) b.setAttribute("aria-pressed", "false");
    flyTo([c - (c - view[0]) * k, c + (view[1] - c) * k]);
  };
  on("zoomIn", "click", () => zoomBy(1 / 1.6));
  on("zoomOut", "click", () => zoomBy(1.6));
  on("smoothCentred", "change", (e) => change({ smoothCentred: (e.target as HTMLInputElement).checked }, { fade: false }));
  on("lastYear", "change", (e) => uiChange({ lastYear: (e.target as HTMLInputElement).checked }));
  on("showShift", "change", (e) => uiChange({ showShift: (e.target as HTMLInputElement).checked }));
  on("sens", "input", (e) => change({ sens: Number((e.target as HTMLInputElement).value) }, { fade: false }));
  on("flex", "input", (e) => { const v = Number((e.target as HTMLInputElement).value); ref("flexOut").textContent = `${v} · ${v <= 3 ? "Stiff" : v >= 8 ? "Bendy" : "Medium"}`; });
  on("flex", "change", (e) => change({ flex: Number((e.target as HTMLInputElement).value) }, { fade: false }));
  on("flexCheck", "click", () => checkFlex());
  /** The Under the hood cards start closed; a person's choice is remembered in this browser. */
  const folds: Record<string, boolean> = { compare: false, compute: false, hood: false, notes: false };
  const FOLD_BODY: Record<string, string> = { compare: "foldCompare", compute: "foldCompute", hood: "foldHood", notes: "foldNotes" };
  try { Object.assign(folds, JSON.parse(localStorage.getItem("ts.forecast.folds.v3") || "{}")); } catch { /* storage unavailable */ }
  function applyFolds(): void {
    for (const b of host.querySelectorAll<HTMLButtonElement>(".ts-fold")) {
      const k = b.dataset.fold ?? "", open = !!folds[k];
      b.setAttribute("aria-expanded", String(open));
      ref(FOLD_BODY[k] ?? "foldCompare").hidden = !open;
    }
  }
  for (const b of host.querySelectorAll<HTMLButtonElement>(".ts-fold")) b.addEventListener("click", () => {
    const k = b.dataset.fold ?? "";
    folds[k] = !folds[k];
    try { localStorage.setItem("ts.forecast.folds.v3", JSON.stringify(folds)); } catch { /* ignore */ }
    applyFolds();
    // The findings measure their two-line clamp when shown: a closed card has no height to measure.
    if (k === "notes" && folds[k]) invalidate("ui");
  });
  applyFolds();
  on("answerCard", "click", (e) => {
    const a = (e.target as Element).closest<HTMLElement>("[data-ac]")?.dataset.ac, go = (el: Element | null): void => el?.scrollIntoView({ block: "start", behavior: "smooth" });
    if (a === "export") exportForecast();
    else if (a === "months") { if (!tableOpen) ref("tableBtn").click(); go(ref("tableWrap")); }
    else if (a === "compare" || a === "hood") { folds[a] = true; applyFolds(); go(host.querySelector(`.ts-fold[data-fold=${a}]`)); }
    else if (a === "why") go(ref("answer"));
    else if (a === "stat" && snap) { statOpen = !statOpen; renderAnswerCard(snap); }
  });
  on("deepBtn", "click", () => runDeep());
  on("arimaBtn", "click", () => { arimaStopped = ""; runArima(false); });
  on("arimaVoteBtn", "click", () => { if (arimaLive("dv")) showArima("dv"); else runArima(true); });
  const stopArima = (): void => { if (arima) arimaStopped = arima.key; arima?.running?.cancel(); arima = null; invalidate("ui", "panel"); renderBg(); };
  on("arimaCancel", "click", stopArima);
  on("bgCard", "click", (e) => { const b = (e.target as Element).closest<HTMLElement>("[data-bg-stop]"); if (b) { if (b.dataset.bgStop === "dv") stopDv(); else stopArima(); } });
  on("arimaAll", "change", () => invalidate("ui", "panel"));
  ref("arimaOut").addEventListener("click", (e) => { if ((e.target as Element).closest("[data-ref=arimaCsv]")) downloadArima(); });
  on("flexCurve", "click", (e) => { const b = (e.target as Element).closest<HTMLElement>("[data-flexpick]"); if (b) change({ flex: Number(b.dataset.flexpick) }, { fade: false }); });
  on("diffOn", "change", (e) => uiChange({ diff: (e.target as HTMLInputElement).checked, diffLag: ui.diffLag || defaultLag() }));
  on("diffLag", "change", (e) => { const v = Math.round(Number((e.target as HTMLInputElement).value)); if (v >= 1) uiChange({ diff: true, diffLag: v }); });
  on("diffPresets", "click", (e) => { const b = (e.target as Element).closest<HTMLElement>("[data-lag]"); if (b) uiChange({ diff: true, diffLag: Number(b.dataset.lag) }); });
  on("trSeg", "click", (e) => { const b = (e.target as Element).closest<HTMLButtonElement>("button[data-tr]"); if (b) change({ transform: b.dataset.tr as TsConfig["transform"] }); });
  on("cvSeg", "click", (e) => { const b = (e.target as Element).closest<HTMLButtonElement>("button[data-cv]"); if (b) change({ cv: b.dataset.cv as TsConfig["cv"] }, { fade: false }); });
  on("metricSel", "change", (e) => { uiChange({ metric: (e.target as HTMLSelectElement).value as MetricKey }); invalidate("panel"); });
  on("metricHelp", "click", () => { metricOpen = !metricOpen; const M = models(); if (snap && M) renderMetricExp(snap, M, selectedModel(snap, ui) as ModelKey); });
  on("moreBtn", "click", () => { const box = ref("moreBox"), open = box.hidden; box.hidden = !open; ref("moreBtn").setAttribute("aria-expanded", String(open)); });
  on("metricExp", "click", (e) => { const k = (e.target as Element).closest<HTMLElement>("[data-pick-metric]")?.dataset.pickMetric; if (k) { ref<HTMLSelectElement>("metricSel").value = k; uiChange({ metric: k as MetricKey }); invalidate("panel"); } });
  on("modelSel", "change", () => { const k = ref<HTMLSelectElement>("modelSel").value; if (isArSlot(k)) showArima(k, false); else uiChange({ model: k as ModelKey | "auto" }); });
  on("docsBtn", "click", () => openDocs(snap && selectedModel(snap, ui) || "auto"));
  on("guideBtn", "click", () => openModelGuide(Object.fromEntries(MODEL_KEYS.map((k) => [k, MODEL_INFO[k].name])) as Record<ModelKey, string>));
  on("hMinus", "click", () => { if (snap) change({ horizon: Math.max(1, snap.H - 1) }, { fade: false }); });
  on("hPlus", "click", () => { if (snap) change({ horizon: Math.min(snap.maxH, snap.H + 1) }, { fade: false }); });
  on("splitReset", "click", () => change({ split: null }, { fade: false }));
  on("exportBtn", "click", () => openExportMenu(ref("exportBtn")));
  const hoverRow = (e: Event): void => {
    const t = e.target as Element, r = t.closest<HTMLElement>("tr[data-model], [data-yard]");
    const arEl = t.closest<HTMLElement>("tr[data-arima]");
    const k = ((r?.dataset.model ?? r?.dataset.yard) as ModelKey | undefined) ?? null, ar: false | ArSlot = arEl ? (arEl.dataset.arima === "dv" ? "dv" : "arima") : false;
    if (k !== ghostModel || ar !== ghostArima) { ghostModel = k; ghostArima = ar; invalidate("stat"); }
  };
  const hoverEnd = (): void => { ghostModel = null; ghostArima = false; invalidate("stat"); };
  on("board", "pointerover", hoverRow); on("board", "pointerleave", hoverEnd);
  on("boardCompact", "pointerover", hoverRow); on("boardCompact", "pointerleave", hoverEnd);
  // The parameter card: hover or focus a model's name.
  let pcardFor: HTMLElement | null = null, pcardTimer = 0;
  const pcardOpen = (e: Event): void => {
    const a = (e.target as Element).closest<HTMLElement>("[data-pcard]");
    if (!a || a === pcardFor) return;
    window.clearTimeout(pcardTimer);
    pcardFor = a;
    pcardTimer = window.setTimeout(() => { if (pcardFor === a) showPcard(a); }, e.type === "focusin" ? 0 : 180);
  };
  const pcardClose = (e: Event): void => {
    const to = (e as PointerEvent | FocusEvent).relatedTarget as Node | null;
    if (pcardFor && to && pcardFor.contains(to)) return;
    window.clearTimeout(pcardTimer); pcardFor = null; ref("pcard").hidden = true;
  };
  for (const where of ["boardCompact", "answer"]) {
    on(where, "pointerover", pcardOpen); on(where, "focusin", pcardOpen);
    on(where, "pointerout", (e) => { if ((e.target as Element).closest("[data-pcard]")) pcardClose(e); });
    on(where, "focusout", pcardClose);
    on(where, "keydown", (e) => {
      const k = (e as KeyboardEvent).key;
      if (k === "Escape") { pcardFor = null; ref("pcard").hidden = true; }
      // The scatter's dots are SVG, which has no click(): Enter and Space send one.
      const pt = (e.target as Element).closest<SVGElement>("g.ts-pt");
      if (pt && (k === "Enter" || k === " ")) { e.preventDefault(); pickFocus = pt.dataset.pcard ?? null; pt.dispatchEvent(new MouseEvent("click", { bubbles: true })); }
    });
  }
  // The verdict's checks stay open or closed through re-renders (toggle does not bubble, so listen while capturing).
  ref("heroBadge").addEventListener("toggle", (e) => { const d = e.target as HTMLDetailsElement; if (d.classList.contains("ts-badge-more")) badgeMore = d.open; }, true);
  // The scatter is drawn at its real width, so it redraws when that changes.
  const pickRo = new ResizeObserver(() => drawPick());
  pickRo.observe(ref("answer"));
  // The card is pinned to the window: a scroll would leave it behind its row, so it closes.
  document.addEventListener("scroll", () => { if (!ref("pcard").hidden) { pcardFor = null; ref("pcard").hidden = true; } }, { capture: true, passive: true });
  on("heroBadge", "pointerover", hoverRow); on("heroBadge", "pointerleave", hoverEnd);
  on("tableBtn", "click", (e) => {
    tableOpen = !tableOpen;
    (e.currentTarget as HTMLElement).setAttribute("aria-expanded", String(tableOpen));
    (e.currentTarget as HTMLElement).textContent = tableOpen ? "Hide data table" : "Show data table";
    ref("tableWrap").hidden = !tableOpen;
    if (tableOpen && snap) renderTable();
  });
  host.querySelector(".ts-modes")?.addEventListener("keydown", (e) => {
    const k = (e as KeyboardEvent).key;
    if (k !== "ArrowRight" && k !== "ArrowLeft") return;
    const i = MODES.indexOf(ui.mode);
    const next = MODES[(i + (k === "ArrowRight" ? 1 : MODES.length - 1)) % MODES.length];
    setMode(next);
    host.querySelector<HTMLElement>(`.ts-modes [data-mode="${next}"]`)?.focus();
  });

  let drag: { kind: DragKind; x0: number; x1?: number; view: [number, number]; moved: boolean } | null = null;
  function handleAt(px: number, py: number): DragKind | null {
    const M = models();
    if (ui.mode !== "forecast" || !M) return null;
    const T = times();
    const xs = X(T[M.T - 1]), xe = X(T[M.T + M.H - 1]);
    if (Math.abs(px - xe) < 34 && py > geo.T + geo.ph - 26 && py < geo.T + geo.ph) return "horizon";
    if (Math.abs(px - xs) < 7 || (Math.abs(px - xs) < 50 && py < geo.T)) return "split";
    return null;
  }
  heroOverlay.addEventListener("pointermove", (e) => {
    if (!snap) return;
    const r = heroOverlay.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    const M = models();
    if (drag) {
      const dx = px - drag.x0;
      if (Math.abs(dx) > 3) drag.moved = true;
      if (drag.kind === "box") { drag.x1 = Math.max(geo.L, Math.min(geo.L + geo.pw, px)); hoverIdx = -1; invalidate("ov"); return; }
      if (drag.kind === "pan" && drag.moved) {
        const span = drag.view[1] - drag.view[0];
        view = clampView([drag.view[0] - (dx / geo.pw) * span, drag.view[1] - (dx / geo.pw) * span]);
        viewAnim = null; hoverIdx = -1;
        invalidate("stat", "nav", "panel", "ov");
        return;
      }
      const a = A(), step = a.t[1] - a.t[0];
      if (drag.kind === "split" && M) {
        const i = Math.min(a.modelN, nearestIndex(invX(px)) + 1);
        if (i !== M.T) change({ split: i >= a.modelN ? null : i }, { fade: false });
        return;
      }
      if (drag.kind === "horizon" && M) {
        const H = Math.max(1, Math.min(snap.maxH, Math.round((invX(px) - times()[M.T - 1]) / step)));
        if (H !== (cfg?.horizon ?? M.H)) change({ horizon: H }, { fade: false });
        return;
      }
    }
    heroOverlay.classList.toggle("ew", !!handleAt(px, py));
    if (px < geo.L || px > geo.L + geo.pw) { if (hoverIdx !== -1) { hoverIdx = -1; invalidate("ov"); } return; }
    const i = nearestIndex(invX(px));
    if (i !== hoverIdx) { hoverIdx = i; invalidate("ov"); }
  });
  heroOverlay.addEventListener("pointerleave", () => { if (!drag) { hoverIdx = -1; invalidate("ov"); } });
  heroOverlay.addEventListener("pointerdown", (e) => {
    if (!snap || !view) return;
    const r = heroOverlay.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    heroOverlay.setPointerCapture(e.pointerId);
    const hd = handleAt(px, py);
    drag = { kind: hd ?? (e.shiftKey ? "box" : "pan"), x0: px, view: [view[0], view[1]], moved: false };
    if (!hd) heroOverlay.classList.add("grab");
  });
  heroOverlay.addEventListener("pointerup", () => {
    heroOverlay.classList.remove("grab");
    const d = drag;
    drag = null;
    if (!snap) return;
    if (d && d.kind === "pan" && !d.moved && hoverIdx >= 0 && hoverIdx < snap.A.n) showRows(hoverIdx);
    if (d && d.kind === "box") {
      if (d.x1 != null && Math.abs(d.x1 - d.x0) > 8) {
        for (const b of ref("presets").querySelectorAll("button")) b.setAttribute("aria-pressed", "false");
        flyTo([invX(Math.min(d.x0, d.x1)), invX(Math.max(d.x0, d.x1))]);
      }
      invalidate("ov");
    }
    if (d && d.kind !== "pan") invalidate("ui");
  });
  heroOverlay.addEventListener("wheel", (e) => {
    if (!snap || !view) return;
    e.preventDefault();
    const r = heroOverlay.getBoundingClientRect();
    const at = invX(e.clientX - r.left);
    const k = Math.pow(1.0018, e.deltaY);
    viewAnim = null;
    view = clampView([at - (at - view[0]) * k, at + (view[1] - at) * k]);
    for (const b of ref("presets").querySelectorAll("button")) b.setAttribute("aria-pressed", "false");
    invalidate("stat", "nav", "panel", "ov");
  }, { passive: false });
  heroOverlay.addEventListener("dblclick", () => { if (snap) flyTo(ui.mode === "forecast" ? forecastView() : fullView()); });
  heroOverlay.addEventListener("keydown", (e) => {
    if (!snap || !view) return;
    const last = lastIndex();
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      hoverIdx = hoverIdx < 0 ? nearestIndex((view[0] + view[1]) / 2) : Math.max(0, Math.min(last, hoverIdx + (e.key === "ArrowRight" ? 1 : -1)));
      const T = times();
      if (T[hoverIdx] < view[0] || T[hoverIdx] > view[1]) { const span = view[1] - view[0]; view = clampView([T[hoverIdx] - span / 2, T[hoverIdx] + span / 2]); invalidate("stat", "nav", "panel"); }
      invalidate("ov"); e.preventDefault();
    } else if (e.key === "Home" || e.key === "End") { hoverIdx = e.key === "Home" ? 0 : last; invalidate("ov"); e.preventDefault(); }
    else if (e.key === "Enter" && hoverIdx >= 0 && hoverIdx < snap.A.n) showRows(hoverIdx);
    else if (e.key === "Escape") { hoverIdx = -1; invalidate("ov"); }
    else if (e.key === "+" || e.key === "=" || e.key === "-") { const c = (view[0] + view[1]) / 2, k = e.key === "-" ? 1.4 : 1 / 1.4; view = clampView([c - (c - view[0]) * k, c + (view[1] - c) * k]); invalidate("stat", "nav", "panel", "ov"); }
  });
  let navDrag: { kind: "move" | "l" | "r"; x0: number; view: [number, number]; toMs: (px: number) => number } | null = null;
  navCanvas.addEventListener("pointerdown", (e) => {
    if (!snap || !view) return;
    const r = navCanvas.getBoundingClientRect();
    const [d0, d1] = fullView();
    const toMs = (px: number): number => d0 + (px / r.width) * (d1 - d0);
    const px = e.clientX - r.left;
    const a = ((view[0] - d0) / (d1 - d0)) * r.width, b = ((view[1] - d0) / (d1 - d0)) * r.width;
    let kind: "move" | "l" | "r" = "move";
    if (Math.abs(px - a) < 8) kind = "l";
    else if (Math.abs(px - b) < 8) kind = "r";
    else if (px < a || px > b) { const span = view[1] - view[0]; view = clampView([toMs(px) - span / 2, toMs(px) + span / 2]); invalidate("stat", "nav", "panel"); }
    navDrag = { kind, x0: px, view: [view[0], view[1]], toMs };
    navCanvas.setPointerCapture(e.pointerId);
    viewAnim = null;
    for (const bt of ref("presets").querySelectorAll("button")) bt.setAttribute("aria-pressed", "false");
  });
  navCanvas.addEventListener("pointermove", (e) => {
    if (!snap || !view) return;
    const r = navCanvas.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (!navDrag) {
      const [d0, d1] = fullView();
      const a = ((view[0] - d0) / (d1 - d0)) * r.width, b = ((view[1] - d0) / (d1 - d0)) * r.width;
      navCanvas.style.cursor = Math.abs(px - a) < 8 || Math.abs(px - b) < 8 ? "ew-resize" : px > a && px < b ? "grab" : "pointer";
      return;
    }
    const dms = navDrag.toMs(px) - navDrag.toMs(navDrag.x0);
    const v = navDrag.view;
    if (navDrag.kind === "move") view = clampView([v[0] + dms, v[1] + dms]);
    else if (navDrag.kind === "l") view = clampView([Math.min(v[0] + dms, v[1] - minSpan()), v[1]]);
    else view = clampView([v[0], Math.max(v[1] + dms, v[0] + minSpan())]);
    hoverIdx = -1;
    invalidate("stat", "nav", "panel", "ov");
  });
  navCanvas.addEventListener("pointerup", () => { navDrag = null; if (tableOpen && snap) renderTable(); });

  const themeChanged = (): void => { readColors(); invalidate("ui", "stat", "nav", "panel", "ov"); };
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", themeChanged);
  new MutationObserver(themeChanged).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  new ResizeObserver(() => { if (!visible) return; layout(); invalidate("stat", "nav", "panel", "ov", "ui"); }).observe(heroEl);
  new ResizeObserver(() => { if (!visible) return; layout(); invalidate("panel"); }).observe(ref("decomp"));
  let patW = 0;
  new ResizeObserver(() => { const w = ref("patGrid").clientWidth; if (visible && ui.mode === "patterns" && snap && Math.abs(w - patW) > 4) { patW = w; renderPatterns(); } }).observe(ref("patGrid"));

  // A preset waiting for the first snapshot of its date column (that one carries the
  // defaults and the column list the preset is checked against).
  function open(preset: TsPreset): void {
    if (!dateColumns().includes(preset.dateColumn)) return;
    dateColumn = preset.dateColumn;
    source = "";
    groupColumn = preset.groupColumn !== undefined && groupColumns().includes(preset.groupColumn) ? preset.groupColumn : -1;
    cfg = null; view = null; snap = null;
    seq++; // a reply already on its way is for the old series
    afterFetch = () => {
      if (!cfg || !snap) return;
      const patch: Partial<TsConfig> = {};
      const names = new Set(snap.table.columns.map((c) => c.name));
      if (preset.measure === null) patch.agg = "count";
      else if (preset.measure !== undefined && names.has(preset.measure)) {
        patch.measure = preset.measure;
        if (preset.agg && preset.agg !== "count") patch.agg = preset.agg;
      }
      if (preset.grain && GRAIN_ORDER.includes(preset.grain)) patch.grain = preset.grain;
      if (Object.keys(patch).length) { cfg = { ...cfg, ...patch }; view = null; fetchSeries(); }
    };
    if (visible) fetchSeries();
    else stale = true;
  }

  readColors();
  return {
    setData,
    open,
    shown(): void {
      visible = true;
      readColors();
      layout();
      if (stale) { stale = false; fetchSeries(); }
      if (snap && view) view = clampView(view);
      invalidate("ui", "stat", "nav", "panel", "ov");
    },
    hide(): void {
      visible = false;
      closePop();
    },
    viewsChanged(): void {
      // The view list changed: the Source menu offers it, and a series read from a view follows it.
      if (source === "") { if (snap) renderUI(); return; }
      if (viewSource() === undefined) { source = ""; groupColumn = -1; cfg = null; view = null; snap = null; }
      if (visible) fetchSeries();
      else stale = true;
    },
  };
}
