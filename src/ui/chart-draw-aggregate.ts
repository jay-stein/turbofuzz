/**
 * Drawing a chart of grouped numbers: bars and lines from the worker's aggregate, split into series, with the legend.
 *
 * Moved out of chart-card.ts: each function takes the card it works on, and the card keeps a
 * one-line method of the same name that calls it.
 */
import { type HitAction, type LinePoint, nearestLineRegions, seriesHitRegions } from "./chart-hit-regions.js";
import { measuresToSeries } from "../data/pivot-chart.js";
import { smoothSeries } from "../data/kde.js";
import { TYPE_LABELS } from "../types.js";
import type { AggregateMessage } from "../worker/protocol.js";
import { axisKindFor, type AxisFormat, darkerColor, formatChartNumber, formatCompact, fillTimeAxis, formatCount, formatTick, hexToRgb, isGroupable, isNumericType, niceTicks, plainMeasureName } from "./chart-utils.js";
import { OTHER_GREY } from "./map-categories.js";
import type { ChartCard } from "./chart-card.js";
import type { Frame } from "./chart-card-types.js";
import { refAxisTop, setRefAxis, setRefX } from "./chart-ref-lines.js";
import { axesSet, axisLo, axisTicks, clipToPlot, dateTicks, drawTickMark, stepTicks, userDateTicks, userXRange, userXStep, valueBase, valueTop, valueY } from "./chart-axes.js";
import { calcIsShare } from "./chart-calc.js";
import { autoTiltChanged, slotLabels, startDraw, xTickText, yTickText } from "./chart-tick-angle.js";
import { barFill, markColor, markKey, markLabelled } from "./chart-mark-colors.js";
import { RANKED_BARS_ABOVE, SPLIT_AXIS_LIMIT, GROUP_LINE_LIMIT, KDE_SIGMA_BINS } from "./chart-card-types.js";
import { disposePanels, drawPanelGrid, panelsOn } from "./chart-panels.js";
import { drawRelLine, relLineOn } from "./chart-rel-line.js";
import { drawLineMarkers, lineMarkerStyle } from "./chart-line-markers.js";
import { drawLineEndLabels, type LineEnd, lineLabelsOn } from "./chart-line-labels.js";

/** Wrapped message drawn inside the empty plot area. */
export function drawPlotMessage(card: ChartCard, ctx: CanvasRenderingContext2D, frame: Frame, message: string): void {
  card.plotMessageDrawn = true;
  card.font(ctx, frame.ui, 12);
  ctx.fillStyle = frame.dim;
  ctx.textAlign = "center";
  const maxWidth = Math.max(40, frame.plotW - 24 * frame.ui);
  const lines: string[] = [];
  let line = "";
  for (const word of message.split(" ")) {
    const candidate = line === "" ? word : `${line} ${word}`;
    if (line !== "" && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line !== "") lines.push(line);
  const lineHeight = 16 * frame.ui;
  const startY = frame.top + frame.plotH / 2 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((text, index) => {
    ctx.fillText(
      text,
      frame.left + frame.plotW / 2,
      startY + index * lineHeight + 4 * frame.ui,
    );
  });
  ctx.textAlign = "left";
}

/** Honest reason a series-style card has nothing to plot. */
export function emptySeriesMessage(card: ChartCard, kind: "histogram" | "line" | "bar"): string {
  if (kind === "line" && !card.columns.some((meta) => card.isDateLike(meta))) {
    return "No date or datetime column in this file.";
  }
  const chartable = card.columns.some(
    (meta) =>
      isNumericType(meta.type) ||
      meta.type === "date" ||
      meta.type === "datetime" ||
      meta.type === "time" ||
      meta.type === "duration" ||
      isGroupable(meta),
  );
  if (!chartable) {
    return "This file has no numeric, temporal or category columns. Change a column's type in the filter list.";
  }
  return "Pick a column to chart.";
}

export function subtitle(card: ChartCard): string {
  if (card.config.kind === "pivotHeatmap") {
    const data = card.pivotHeatmapData();
    if (data === null) return "Pivot view - waiting for the first result";
    return `${data.measureName} - ${data.rowName} x ${data.colName} - ${data.rowLabels.length}x${data.colLabels.length} cells`;
  }
  if (card.config.kind === "kpi" && card.usesValueAggregate()) {
    const result = card.aggregateResult();
    const measure = result?.measureNames[0] ?? "measure";
    if (result === null || result.dimensionNames.length === 0) {
      return `${measure} · all filtered rows`;
    }
    return `${measure} over ${result.dimensionNames[0]} · ${result.groupCount.toLocaleString()} buckets`;
  }
  const rows = `${card.rowCount.toLocaleString()} rows shown`;
  if (card.config.kind === "map") {
    const lon = card.meta(card.config.x)?.name ?? "longitude";
    const lat = card.meta(card.config.y)?.name ?? "latitude";
    return `${lat} × ${lon} · ${rows}`;
  }
  if (card.usesAggregate()) {
    const result = card.aggregateResult();
    if (result === null) return "Aggregate · waiting for the first result";
    const two = result.dimensions.length >= 2;
    if (result.dimensionIsTime[0] === true && card.config.source === "") {
      const periods = result.groupCount;
      const step = card.resolvedGrain();
      const every = card.everyFor(step);
      const unit = every > 1 ? `${every}-${step} period` : step;
      return `${plainMeasureName(result.measureNames[0] ?? "measure")}${
        two ? ` by ${result.dimensionNames[1] ?? "group"}` : ""
      } per ${card.stepNoun()} · ${two ? `${periods.toLocaleString()} values` : `${periods.toLocaleString()} ${periods === 1 ? unit : `${unit}s`}`}`;
    }
    return `${plainMeasureName(result.measureNames[0] ?? "measure")} by ${result.dimensionNames[0] ?? "group"}${
      two ? ` and ${result.dimensionNames[1] ?? "group"}` : ""
    } · ${result.groupCount.toLocaleString()} ${two ? "values" : "groups"}`;
  }
  if (card.config.kind === "scatter" || card.config.kind === "density") {
    const x = card.meta(card.config.x)?.name ?? "X";
    const y = card.meta(card.config.y)?.name ?? "Y";
    const series = card.seriesResult;
    // Not "30,021 rows shown" over a plot of a sample of them.
    const sample = series !== null && series.mode === "points" && series.sampled ? `${series.shown.toLocaleString()} points sampled from ${series.total.toLocaleString()}` : rows;
    return `${x} vs ${y} · ${sample}`;
  }
  if (card.config.kind === "box") {
    const value = card.meta(card.config.x)?.name ?? "Value";
    const group = card.meta(card.config.y)?.name ?? "groups";
    return `${value} by ${group} · ${rows}`;
  }
  if (card.config.kind === "heatmap") {
    const x = card.meta(card.config.x)?.name ?? "X";
    const y = card.meta(card.config.y)?.name ?? "Y";
    return `${x} × ${y} · ${rows}`;
  }
  if (card.config.kind === "correlation") {
    return `Pearson r · ${rows}`;
  }
  const meta = card.meta(card.config.column);
  if (meta === undefined) return rows;
  return `${TYPE_LABELS[meta.type]} · ${rows} · ${meta.stats.distinct.toLocaleString()} distinct`;
}

export function drawChart(card: ChartCard, ctx: CanvasRenderingContext2D, width: number, height: number, forExport = false): void {
  startDraw(card);
  drawChartOnce(card, ctx, width, height, forExport);
  // Auto label angle: level X labels clashed (or no longer do), so draw again with room for the other.
  if (autoTiltChanged(card)) drawChartOnce(card, ctx, width, height, forExport);
}

function drawChartOnce(card: ChartCard, ctx: CanvasRenderingContext2D, width: number, height: number, forExport: boolean): void {
  ctx.clearRect(0, 0, width, height);
  card.splitLegend = null;
  // An export draws on its own canvas: nothing from the last on-screen draw may place its lines.
  card.refAxis = null;
  card.brushSpace = null;
  card.valueScale = null;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  card.hitRegions = [];
  card.plotMessageDrawn = false;
  // Small-multiples panels draw through here too; the whole chart's kinds stay as its first panel left them.
  if (card.panelUi === null) {
    card.axisXKind = null;
    card.axisYUsed = false;
    card.axisXGrain = null;
    card.axisXTickNote = "";
  }
  const ui = card.textScale(height, forExport);
  const labels = card.axisLabels();
  card.plotHasHeadline = card.options.docked === true && !forExport;
  // A small-multiples panel: the grid names the axes once, not every panel.
  const panel = card.panelUi !== null;
  const hasXTitle =
    !panel && ((labels.x ?? "") !== "" || (card.config.xTitle?.trim() ?? "") !== "");
  const hasYTitle =
    !panel && ((labels.y ?? "") !== "" ||
    (card.config.yTitle?.trim() ?? "") !== "" ||
    (card.config.yUnit?.trim() ?? "") !== "");
  const frame = card.frame(
    ctx,
    width,
    height,
    forExport,
    card.widestYLabel(ctx, ui),
    hasYTitle,
    hasXTitle,
  );
  card.lastFrame = frame;

  if (card.columns.length === 0) {
    card.noteEl.textContent = "Load data to see charts.";
    card.drawPlotMessage(ctx, frame, "Load data to see charts.");
    return;
  }

  // The card heading above the plot already says what this aggregate is, so a
  // generic "Aggregate" title is not drawn a second time.
  const ownTitle = card.config.title.trim();
  const genericAggregate =
    ownTitle === "" && card.options.docked !== true && card.usesAggregate() && card.config.kind !== "pivotHeatmap" && card.config.kind !== "kpi";
  if (panel) {
    card.font(ctx, frame.ui, 12, "600");
    ctx.fillStyle = frame.text;
    ctx.fillText(card.fit(ctx, card.panelTitle, width - 8 * frame.ui), 4 * frame.ui, 14 * frame.ui);
  } else if (card.plotHasHeadline) {
    // One line above the plot says what this is; a title typed by the person is shown on it too.
    if (ownTitle !== "" && card.options.titleOutside !== true) {
      card.font(ctx, frame.ui, 13, "600");
      ctx.fillStyle = frame.text;
      ctx.fillText(card.fit(ctx, ownTitle, width - frame.left - frame.right), frame.left, 14 * frame.ui);
    }
  } else if (!genericAggregate) {
    const title = ownTitle === "" ? card.defaultTitle() : ownTitle;
    card.font(ctx, frame.ui, 15, "600");
    ctx.fillStyle = frame.text;
    ctx.fillText(card.fit(ctx, title, width - frame.left - frame.right), frame.left, 22 * frame.ui);
  }
  if (panelsOn(card)) {
    const top = (card.plotHasHeadline ? (ownTitle !== "" && card.options.titleOutside !== true ? 24 : 4) : 48) * frame.ui;
    drawPanelGrid(card, ctx, frame, width, height, top);
    return;
  }
  if (card.panelUi === null) disposePanels(card);
  if (!card.plotHasHeadline && !panel) {
    card.font(ctx, frame.ui, genericAggregate ? 12 : 11);
    ctx.fillStyle = frame.dim;
    ctx.fillText(
      card.fit(ctx, card.subtitle(), width - frame.left - frame.right),
      frame.left,
      (genericAggregate ? 24 : 40) * frame.ui,
    );
  }

  if (card.config.kind === "pivotHeatmap") {
    card.drawPivotHeatmap(ctx, frame);
    return;
  }

  // A Line of numbers or categories: seaborn's lineplot (chart-rel-line.ts).
  if (relLineOn(card)) {
    drawRelLine(card, ctx, frame);
    if (!card.plotMessageDrawn && !panel) card.drawAxisTitles(ctx, frame, labels.x, labels.y);
    return;
  }

  if (card.usesAggregate()) {
    card.drawViewAggregate(ctx, frame);
    card.appendErrorBarNote(card.aggregateResult());
    return;
  }

  switch (card.config.kind) {
    case "bar":
      card.drawBars(ctx, frame);
      break;
    case "scatter":
    case "density":
      card.drawScatterLike(ctx, frame);
      break;
    case "box":
      card.drawBox(ctx, frame);
      break;
    case "treemap":
      card.drawTreemap(ctx, frame);
      break;
    case "terms":
      card.drawTerms(ctx, frame);
      break;
    case "heatmap":
      card.drawHeatmap(ctx, frame);
      break;
    case "bubble":
      card.drawBubble(ctx, frame);
      break;
    case "correlation":
      card.drawCorrelation(ctx, frame);
      break;
    case "map":
      card.drawMap(ctx, frame);
      break;
    case "kpi":
    case "barplot":
    case "dotplot":
    case "stacked100":
    case "smallmultiples":
    case "slopegraph":
    case "waterfall": {
      const message = "Pick a numeric measure in the card settings.";
      card.noteEl.textContent = message;
      card.drawPlotMessage(ctx, frame, message);
      break;
    }
    default:
      card.drawSeries(ctx, frame, card.config.kind);
      break;
  }

  if (!card.plotMessageDrawn && !panel) {
    card.drawAxisTitles(ctx, frame, labels.x, labels.y);
  }

  if (card.config.suggested !== "") {
    const existing = card.noteEl.textContent ?? "";
    card.noteEl.textContent =
      existing === ""
        ? `Suggested: ${card.config.suggested}`
        : `${existing} · Suggested: ${card.config.suggested}`;
  }
}

/** A colour with almost no hue (a grey), which would be taken for Other's grey. */
function greyish(color: string): boolean {
  const [r, g, b] = hexToRgb(color);
  return Math.max(r, g, b) - Math.min(r, g, b) < 24;
}

/** With values below zero, zero is a solid line across the plot, so above and below read at a glance. */
function drawZeroLine(ctx: CanvasRenderingContext2D, frame: Frame, lo: number, zeroY: number): void {
  if (!(lo < 0) || zeroY <= frame.top) return;
  ctx.save();
  ctx.strokeStyle = frame.dim;
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(frame.left, Math.round(zeroY) + 0.5);
  ctx.lineTo(frame.left + frame.plotW, Math.round(zeroY) + 0.5);
  ctx.stroke();
  ctx.restore();
}

/**
 * Split-by series: a line/bar card whose aggregate carries a second (group)
 * dimension draws one colored series per group value. The top 8 groups by
 * absolute total are drawn; a legend names them and the note counts the rest.
 */
export function drawSplitAggregate(card: ChartCard, ctx: CanvasRenderingContext2D, frame: Frame, result: AggregateMessage, values: Float64Array): void {
  const n = result.groupCount;
  const bucketLabels = result.dimensions[0] ?? [];
  const groupLabels = result.dimensions[1] ?? [];
  const bucketIndex = new Map<string, number>();
  let buckets: string[] = [];
  for (let i = 0; i < n; i++) {
    const label = bucketLabels[i] ?? "";
    if (!bucketIndex.has(label)) {
      bucketIndex.set(label, buckets.length);
      buckets.push(label);
    }
  }
  // A pivot can have hundreds of rows, and a group of bars for each is unreadable: a chart of
  // one shows the biggest (they arrive largest first) and says how many it left out.
  const axisTotal = buckets.length;
  if (card.config.source !== "" && result.dimensionIsTime[0] !== true && buckets.length > SPLIT_AXIS_LIMIT) {
    buckets = buckets.slice(0, SPLIT_AXIS_LIMIT);
    for (const label of [...bucketIndex.keys()]) if ((bucketIndex.get(label) ?? 0) >= SPLIT_AXIS_LIMIT) bucketIndex.delete(label);
  }
  // A time axis keeps empty periods in place (series show a gap there) rather
  // than letting the neighbouring periods close up.
  let bucketTimes: number[] | null = null;
  const groupTimesRaw = result.dimensionTimes[0];
  if (result.dimensionIsTime[0] === true && groupTimesRaw !== undefined && groupTimesRaw.length === n) {
    const labelByTime = new Map<number, string>();
    for (let i = 0; i < n; i++) {
      const time = groupTimesRaw[i];
      if (Number.isFinite(time) && !labelByTime.has(time)) labelByTime.set(time, bucketLabels[i] ?? "");
    }
    const axis = fillTimeAxis([...labelByTime.keys()], card.resolvedGrain(), 20_000, card.everyFor(card.resolvedGrain()));
    if (axis.length > 0) {
      bucketTimes = axis;
      buckets = axis.map((time) => labelByTime.get(time) ?? `${new Date(time).toISOString().slice(0, 10)} (no data)`);
      bucketIndex.clear();
      buckets.forEach((label, index) => bucketIndex.set(label, index));
    }
  }
  interface SplitSeries {
    label: string;
    color: string;
    total: number;
    values: Float64Array;
    /** 1 where the period is incomplete (the data starts, stops or thins out inside it). */
    partial: Uint8Array;
    /** Where it first appeared: for a pivot chart, the pivot's own column order. */
    first: number;
    /** The palette colour before any colour the person chose. */
    base?: string;
  }
  const byGroup = new Map<string, SplitSeries>();
  for (let i = 0; i < n; i++) {
    const label = groupLabels[i] ?? "(missing)";
    let entry = byGroup.get(label);
    if (entry === undefined) {
      entry = {
        label,
        color: card.groupColor(byGroup.size),
        total: 0,
        values: new Float64Array(buckets.length).fill(Number.NaN),
        partial: new Uint8Array(buckets.length),
        first: byGroup.size,
      };
      byGroup.set(label, entry);
    }
    const value = values[i] ?? Number.NaN;
    const bucket = bucketIndex.get(bucketLabels[i] ?? "");
    if (Number.isFinite(value) && bucket !== undefined) {
      entry.values[bucket] = value;
      if (result.partials?.[i] === true) entry.partial[bucket] = 1;
      entry.total += Math.abs(value);
    }
  }
  const all = [...byGroup.values()].sort((a, b) => b.total - a.total);
  const seriesLimit = Math.max(1, Math.min(12, card.config.topN));
  let shown = all.slice(0, seriesLimit);
  // The largest are kept, but a pivot's series read in the pivot's order: years in year order.
  if (card.config.source !== "") shown.sort((a, b) => a.first - b.first);
  if (card.config.groupOther && all.length > seriesLimit) {
    const other: SplitSeries = {
      label: "Other",
      color: card.groupColor(shown.length),
      total: 0,
      values: new Float64Array(buckets.length).fill(Number.NaN),
      partial: new Uint8Array(buckets.length),
      first: byGroup.size,
    };
    for (const series of all.slice(seriesLimit)) {
      other.total += series.total;
      for (let bucket = 0; bucket < buckets.length; bucket++) {
        const value = series.values[bucket] ?? Number.NaN;
        if (!Number.isFinite(value)) continue;
        if (series.partial[bucket] === 1) other.partial[bucket] = 1;
        other.values[bucket] = Number.isFinite(other.values[bucket])
          ? (other.values[bucket] as number) + value
          : value;
      }
    }
    shown = [...shown, other];
  }
  // Palette colours go to the series shown, in the order they first appear: numbered among every
  // series, the top 11 of 87 airlines landed on four shared colours. Other is grey, as on a map;
  // beside it a grey from the palette (tab10's eighth) would read as Other too, so those are skipped.
  // Past the palette's own colours a series takes a darker shade of one, never the same colour again.
  const isOther = (series: SplitSeries): boolean => series.label === "Other" && series.first === byGroup.size;
  const pool = [...new Set(card.paletteColors(12))];
  const coloured = shown.some(isOther) ? pool.filter((color) => !greyish(color)) : pool;
  const palette = coloured.length >= 2 ? coloured : pool;
  [...shown].sort((a, b) => a.first - b.first).forEach((series, index) => {
    const base = palette[index % palette.length] ?? card.groupColor(index);
    series.color = isOther(series) ? OTHER_GREY : index < palette.length ? base : darkerColor(base);
  });
  // Lines and the legend take the series' own colour; a bar inside it starts from the palette colour.
  for (const series of shown) {
    series.base = series.color;
    series.color = markColor(card, series.color, null, series.label);
  }
  card.splitLegend = shown.map((series) => ({ label: series.label, color: series.color }));
  shown = shown.filter((series) => !card.hiddenSplit.has(series.label));
  if (shown.length === 0) {
    const message = card.hiddenSplit.size > 0 ? "Every series is hidden. Click a name in the legend to show it." : "The aggregate has no groups to draw yet.";
    card.noteEl.textContent = message;
    card.drawPlotMessage(ctx, frame, message);
    return;
  }
  // Periods a series has no rows for follow the chart's Missing periods rule, as on an unsplit
  // line: a total really is zero there, a running total stays where it was, anything else is a gap.
  if (bucketTimes !== null && card.config.source === "") {
    const calc = card.config.valueCalc;
    const policy = calc === "cumulative" ? "carry" : calc !== undefined ? "gap" : card.fillPolicy();
    if (policy !== "gap") {
      for (const series of shown) {
        let last = Number.NaN;
        let seen = false;
        for (let b = 0; b < series.values.length; b++) {
          const value = series.values[b] ?? Number.NaN;
          if (Number.isFinite(value)) {
            last = value;
            seen = true;
          } else if (policy === "zero") series.values[b] = 0;
          else if (seen) series.values[b] = last;
        }
      }
    }
  }
  const ui = frame.ui;
  const stacked =
    (card.config.kind === "barplot" || card.config.source !== "") && (card.config.barLayout ?? "group") === "stack";
  let max = 0;
  if (stacked) {
    for (let bucket = 0; bucket < buckets.length; bucket++) {
      let total = 0;
      for (const series of shown) {
        const value = series.values[bucket] ?? Number.NaN;
        if (Number.isFinite(value) && value > 0) total += value;
      }
      if (total > max) max = total;
    }
  } else {
    for (const series of shown) {
      for (const value of series.values) {
        if (Number.isFinite(value)) max = Math.max(max, value);
      }
    }
  }
  const allValues = shown.flatMap((series) => Array.from(series.values));
  // Stacks leave negative values out, so only lines and side-by-side bars reach below zero.
  const lo = axisLo(card, stacked ? undefined : allValues);
  const floor = calcIsShare(card.config) ? 1e-9 : 1;
  const top = valueTop(card, refAxisTop(card, Math.max(floor, max)), lo);
  setRefAxis(card, frame, lo, top, allValues);
  /** A value's share of the axis, from its bottom (0, or below it for negative values, unless the person set Y min). */
  const share = (value: number): number => (value - lo) / (top - lo);
  const zeroY = valueY(frame, valueBase(lo, top), lo, top);

  // Shared y grid and baseline (same shape as the single-series bars).
  const yTicks = axisTicks(card, "y", lo, top, 4).filter(
    (value, index, list) =>
      index === 0 || card.axisText(value) !== card.axisText(list[index - 1]),
  );
  ctx.strokeStyle = frame.border;
  ctx.lineWidth = 1;
  ctx.fillStyle = frame.dim;
  card.font(ctx, ui, 10);
  ctx.textAlign = "right";
  for (const value of yTicks) {
    const y = valueY(frame, value, lo, top);
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(frame.left, y + 0.5);
    ctx.lineTo(frame.left + frame.plotW, y + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
    yTickText(card, ctx, frame, card.axisText(value), y);
  }
  ctx.textAlign = "left";
  ctx.beginPath();
  ctx.moveTo(frame.left, frame.top + frame.plotH + 0.5);
  ctx.lineTo(frame.left + frame.plotW, frame.top + frame.plotH + 0.5);
  ctx.stroke();
  drawZeroLine(ctx, frame, lo, zeroY);

  const slot = frame.plotW / Math.max(1, buckets.length);
  // Periods draw as lines, except on a Bar chart, where each period is its bar.
  const lineCard = result.dimensionIsTime[0] === true && card.config.kind !== "barplot";
  // Each grouped or stacked bar, for its tooltip, its own colour and its single label.
  const splitMarks: { x: number; y: number; w: number; h: number; bucket: string; series: string; value: number }[] = [];
  // A range the person set can cut marks off: they stop at the plot's edge.
  const clipped = axesSet(card.config.axes);
  if (clipped) {
    ctx.save();
    clipToPlot(ctx, frame);
  }
  // Each line's name at its last point, drawn right of the plot once the clip is lifted.
  const lineEnds: LineEnd[] = [];
  if (lineCard) {
    const markers = lineMarkerStyle(card.config);
    for (const series of shown) {
      let endY: number | null = null;
      ctx.strokeStyle = series.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      let started = false;
      // Whole periods only: a part period keeps its own hollow ring.
      const marked: [number, number][] = [];
      // A period with a gap on both sides has no line to belong to: it is drawn as a dot,
      // so a series of scattered periods is never an empty chart.
      const lone: [number, number][] = [];
      // Incomplete periods (data starts, stops or thins out inside them) are
      // hollow points joined by dashes, drawn after the solid line.
      const dashes: [number, number, number, number][] = [];
      const hollow: [number, number][] = [];
      let previous: [number, number] | null = null;
      let previousPartial = false;
      for (let b = 0; b < buckets.length; b++) {
        const value = series.values[b] ?? Number.NaN;
        if (!Number.isFinite(value)) {
          started = false;
          previous = null;
          previousPartial = false;
          continue;
        }
        const x = frame.left + (b + 0.5) * slot;
        const y = valueY(frame, value, lo, top);
        const partial = series.partial[b] === 1;
        endY = y;
        if (!partial) marked.push([x, y]);
        if (partial || previousPartial) {
          if (previous !== null) dashes.push([previous[0], previous[1], x, y]);
          if (partial) {
            hollow.push([x, y]);
            started = false;
          } else {
            ctx.moveTo(x, y);
            started = true;
          }
        } else if (!started) {
          ctx.moveTo(x, y);
          started = true;
          if (!Number.isFinite(series.values[b + 1] ?? Number.NaN)) lone.push([x, y]);
        } else {
          ctx.lineTo(x, y);
        }
        previous = [x, y];
        previousPartial = partial;
      }
      ctx.stroke();
      if (endY !== null) lineEnds.push({ label: series.label, color: series.color, y: endY });
      ctx.fillStyle = series.color;
      if (markers !== null) drawLineMarkers(ctx, marked, series.color, markers, ui);
      else
        for (const [x, y] of lone) {
          ctx.beginPath();
          ctx.arc(x, y, 1.75 * ui, 0, Math.PI * 2);
          ctx.fill();
        }
      if (dashes.length > 0 || hollow.length > 0) {
        ctx.save();
        ctx.setLineDash([5 * ui, 4 * ui]);
        ctx.globalAlpha = 0.7;
        for (const [x1, y1, x2, y2] of dashes) {
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        for (const [x, y] of hollow) {
          ctx.beginPath();
          ctx.arc(x, y, 3 * ui, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    // Hover over a period: the line nearest the pointer, alone, with its colour and its value there.
    const lineMeasure = plainMeasureName(result.measureNames[0] ?? "measure");
    const periodName = result.dimensionNames[0] ?? "Period";
    for (let b = 0; b < buckets.length; b++) {
      const points: LinePoint[] = [];
      for (const series of shown) {
        const value = series.values[b] ?? Number.NaN;
        if (!Number.isFinite(value)) continue;
        points.push({
          y: valueY(frame, value, lo, top),
          color: series.color,
          lines: [series.label, `${periodName}: ${buckets[b] ?? ""}${series.partial[b] === 1 ? " (part period)" : ""}`, `${lineMeasure}: ${card.valueText(value)}`],
          actions: [],
        });
      }
      card.hitRegions.push(...nearestLineRegions({ x: frame.left + b * slot, w: slot, top: frame.top, bottom: frame.top + frame.plotH }, points));
    }
  } else if (stacked) {
    for (let b = 0; b < buckets.length; b++) {
      // The running total so far: each segment sits on the ones below it, on the axis's scale.
      let sum = 0;
      for (const series of shown) {
        const value = series.values[b] ?? Number.NaN;
        if (!Number.isFinite(value) || value <= 0) continue;
        const below = share(sum) * frame.plotH;
        const above = share(sum + value) * frame.plotH;
        sum += value;
        const height = above - below;
        ctx.fillStyle = markColor(card, series.base ?? series.color, buckets[b] ?? "", series.label);
        ctx.globalAlpha = 0.85;
        const x = frame.left + b * slot + slot * 0.1;
        const y = frame.top + frame.plotH - above;
        card.fillTopRounded(ctx, x, y, Math.max(1, slot * 0.8), height, 2 * ui);
        splitMarks.push({ x, y, w: Math.max(1, slot * 0.8), h: height, bucket: buckets[b] ?? "", series: series.label, value });
      }
      ctx.globalAlpha = 1;
    }
  } else {
    const barW = Math.max(1, (slot * 0.8) / shown.length);
    shown.forEach((series, s) => {
      ctx.globalAlpha = 0.85;
      for (let b = 0; b < buckets.length; b++) {
        const value = series.values[b] ?? Number.NaN;
        if (!Number.isFinite(value) || value === 0) continue;
        // Each bar runs from zero: up for a positive value, down for a negative one.
        const end = valueY(frame, Math.min(top, Math.max(lo, value)), lo, top);
        const height = Math.abs(zeroY - end);
        if (height <= 0) continue;
        ctx.fillStyle = markColor(card, series.base ?? series.color, buckets[b] ?? "", series.label);
        const x = frame.left + b * slot + slot * 0.1 + s * barW;
        const y = Math.min(end, zeroY);
        if (end > zeroY) ctx.fillRect(x, y, Math.max(1, barW - 1), height);
        else card.fillTopRounded(ctx, x, y, Math.max(1, barW - 1), height, 2 * ui);
        splitMarks.push({ x, y, w: Math.max(1, barW - 1), h: height, bucket: buckets[b] ?? "", series: series.label, value });
      }
      ctx.globalAlpha = 1;
    });
  }
  if (clipped) ctx.restore();
  if (lineLabelsOn(card)) drawLineEndLabels(card, ctx, frame, lineEnds);

  ctx.fillStyle = frame.dim;
  card.font(ctx, ui, 10);
  ctx.textAlign = "center";
  if (bucketTimes !== null) {
    const room = Math.max(3, Math.floor(frame.plotW / (70 * ui)));
    for (const tick of dateTicks(card, bucketTimes, room)) {
      const x = frame.left + (tick.index + 0.5) * slot;
      if (tick.mark === true) drawTickMark(ctx, frame, x, ui, tick.label !== "");
      if (tick.label !== "") xTickText(card, ctx, frame, tick.label, x, x, frame.top + frame.plotH + 14 * ui);
    }
  } else {
    const fit = slotLabels(card, ctx, ui, slot, buckets, Math.max(1, Math.ceil(buckets.length / 8)));
    for (let b = 0; b < buckets.length; b += fit.step) {
      const x = frame.left + (b + 0.5) * slot;
      xTickText(card, ctx, frame, card.fit(ctx, buckets[b] ?? "", fit.width), x, x, frame.top + frame.plotH + 14 * ui);
    }
  }
  ctx.textAlign = "left";
  const measureName = plainMeasureName(result.measureNames[0] ?? "measure");
  // Bars too thin to aim at (a hundred weeks of two series is a pixel each): the whole column of a
  // bucket answers the pointer instead, naming every series there, as a line's hover does.
  const thin = splitMarks.length > 0 && splitMarks.every((mark) => mark.w < 6 * ui);
  if (thin) {
    for (let b = 0; b < buckets.length; b++) {
      const here = shown.filter((series) => Number.isFinite(series.values[b] ?? Number.NaN));
      if (here.length === 0) continue;
      card.hitRegions.push({
        x: frame.left + b * slot,
        y: frame.top,
        w: Math.max(1, slot),
        h: frame.plotH,
        lines: [`${buckets[b] ?? ""} · ${measureName}`, ...here.map((series) => `${series.label}: ${card.valueText(series.values[b]!)}`)],
        actions: [],
      });
    }
  }
  for (const mark of splitMarks) {
    if (!thin) card.hitRegions.push({ x: mark.x, y: mark.y, w: mark.w, h: mark.h, lines: [`${mark.bucket} · ${mark.series}`, `${measureName}: ${card.valueText(mark.value)}`], actions: [], mark: markKey(mark.bucket, mark.series) });
    if (markLabelled(card, mark.bucket, mark.series)) {
      card.font(ctx, ui, 10);
      ctx.textAlign = "center";
      ctx.fillStyle = frame.text;
      const labelY = mark.value < 0
        ? Math.min(frame.top + frame.plotH - 2 * ui, mark.y + mark.h + 12 * ui)
        : Math.max(frame.top + 10 * ui, mark.y - 4 * ui);
      ctx.fillText(card.axisText(mark.value), mark.x + mark.w / 2, labelY);
      ctx.textAlign = "left";
    }
  }
  if (bucketTimes !== null && lineCard && card.config.source === "") {
    card.brushSpace = card.timeSlotBrush(bucketTimes, card.config.column, frame);
  }
  // The legend is the clickable one under the chart (same colours, toggles series).

  const measure = result.measureNames[0] ?? "measure";
  ctx.fillStyle = frame.dim;
  ctx.fillText(
    `${plainMeasureName(measure)} · ${shown.length}${all.length > shown.length ? ` of ${all.length}` : ""} series`,
    frame.left,
    frame.top + frame.plotH + 30 * ui,
  );
  card.noteEl.textContent = `${plainMeasureName(measure)} by ${
    result.dimensionNames[1] ?? "group"
  } · ${shown.length} of ${all.length} series shown${stacked ? " (stacked)" : ""} · ${
    axisTotal > buckets.length && bucketTimes === null
      ? `the ${buckets.length} largest of ${axisTotal.toLocaleString()} ${result.dimensionNames[0] ?? "groups"}`
      : `${result.dimensionNames[0] ?? "group"} advances left to right`
  }`;
  // More pairs than the request returns: never a silently shorter chart.
  if (result.truncated) {
    card.noteEl.textContent += ` · only the first ${result.groupCount.toLocaleString()} of ${result.totalGroups.toLocaleString()} ${result.dimensionNames[0] ?? "period"} × ${result.dimensionNames[1] ?? "group"} pairs fit; the rest are left out`;
  }
}

/**
 * Many categories: horizontal bars, every name readable, the first Top N in the chart's order.
 * A total can gather the rest into Other; an average cannot, so the note counts what is left out.
 */
export function drawRankedBars(card: ChartCard, ctx: CanvasRenderingContext2D, frame: Frame, result: AggregateMessage, values: Float64Array): void {
  const ui = frame.ui;
  const n = result.groupCount;
  const limit = Math.min(n, Math.max(1, card.config.topN));
  const measure = plainMeasureName(result.measureNames[0] ?? "value");
  const agg = card.config.valueAgg ?? "mean";
  const additive = (card.config.valueColumn ?? -1) < 0 || agg === "sum" || agg === "count";
  let rest = 0;
  for (let i = limit; i < n; i++) if (Number.isFinite(values[i])) rest += values[i]!;
  const withOther = additive && card.config.groupOther && limit < n;
  const rows: { label: string; value: number; index: number }[] = [];
  for (let i = 0; i < limit; i++) rows.push({ label: result.labels[i] === "" ? "(blank)" : (result.labels[i] ?? ""), value: values[i] ?? Number.NaN, index: i });
  if (withOther) rows.push({ label: `Other (${(n - limit).toLocaleString()})`, value: rest, index: -1 });
  let top = 0;
  for (const row of rows) if (Number.isFinite(row.value)) top = Math.max(top, Math.abs(row.value));
  for (const row of rows) if (row.index >= 0) top = Math.max(top, card.errorBarAt(result, row.index)?.high ?? 0);
  top = refAxisTop(card, Math.max(top, 1e-12));
  card.font(ctx, ui, 11);
  let widest = 0;
  for (const row of rows) widest = Math.max(widest, ctx.measureText(row.label).width);
  const labelW = Math.min(frame.plotW * 0.34, widest + 8 * ui);
  const left = Math.max(frame.left, labelW + 10 * ui);
  const valueW = 62 * ui;
  const barsW = Math.max(10, frame.left + frame.plotW - left - valueW);
  const slot = frame.plotH / rows.length;
  const barH = Math.max(3, Math.min(slot * 0.72, 30 * ui));
  // The bars lie on their side: the value axis runs left to right and a line on it runs up the plot.
  card.refAxis = {
    left,
    top: frame.top,
    plotW: barsW,
    plotH: frame.plotH,
    y: { min: 0, max: top, from: left, to: left + barsW, across: false },
    values: rows.filter((row) => row.index >= 0).map((row) => row.value),
  };
  const dimensionColumn = card.config.source === "" ? card.config.column : -1;
  const codes = card.meta(dimensionColumn)?.categories?.labels ?? [];
  card.hitRegions = [];
  rows.forEach((row, k) => {
    const y = frame.top + k * slot;
    const width = Number.isFinite(row.value) ? (Math.abs(row.value) / top) * barsW : 0;
    ctx.fillStyle = row.index < 0 ? frame.dim : markColor(card, barFill(card, k, row.value, top), result.labels[row.index] ?? "");
    ctx.globalAlpha = row.index < 0 ? 0.5 : 0.85;
    ctx.fillRect(left, y + (slot - barH) / 2, width, barH);
    ctx.globalAlpha = 1;
    const middle = y + slot / 2 + 4 * ui;
    card.font(ctx, ui, 11);
    ctx.textAlign = "right";
    ctx.fillStyle = frame.text;
    ctx.fillText(card.fit(ctx, row.label, labelW), left - 6 * ui, middle);
    ctx.textAlign = "left";
    ctx.fillStyle = frame.dim;
    const bar = row.index < 0 ? null : card.errorBarAt(result, row.index);
    const barEnd = bar === null ? 0 : (Math.max(0, bar.high) / top) * barsW;
    ctx.fillText(Number.isFinite(row.value) ? formatCompact(row.value) : "—", left + Math.max(width, barEnd) + 5 * ui, middle);
    if (bar !== null) {
      const mid = y + slot / 2;
      card.drawWhisker(ctx, frame, left + (Math.max(0, bar.low) / top) * barsW, mid, left + barEnd, mid);
    }
    const code = row.index < 0 ? -1 : codes.indexOf(result.labels[row.index] ?? "");
    card.hitRegions.push({
      x: 0,
      y,
      w: frame.left + frame.plotW,
      h: slot,
      lines: [row.label, `${measure}: ${Number.isFinite(row.value) ? formatChartNumber(row.value) : "—"}`, ...(row.index < 0 ? [] : card.errorBarLine(result, row.index))],
      actions: code >= 0 ? [{ kind: "values", column: dimensionColumn, code }] : [],
      ...(row.index < 0 ? {} : { mark: markKey(result.labels[row.index] ?? "") }),
    });
  });
  ctx.textAlign = "left";
  const ordered = (card.config.chartSort ?? "none") === "none" || card.config.chartSort === "valueDesc";
  const leftOut = withOther ? "" : limit < n ? ` · ${(n - limit).toLocaleString()} more not shown (raise Top bars in the chart settings)` : "";
  card.noteEl.textContent = `${ordered ? "Top" : "First"} ${limit.toLocaleString()} of ${n.toLocaleString()} ${result.dimensionNames[0] ?? "groups"}${leftOut}`;
}

export function drawViewAggregate(card: ChartCard, ctx: CanvasRenderingContext2D, frame: Frame): void {
  const result = card.aggregateResult();
  if (result === null || result.groupCount === 0) {
    const message = "The aggregate has no groups to draw yet.";
    card.noteEl.textContent = message;
    card.drawPlotMessage(ctx, frame, message);
    return;
  }
  const values = result.measures[0];
  if (values === undefined) {
    const message = "The aggregate has no measures.";
    card.noteEl.textContent = message;
    card.drawPlotMessage(ctx, frame, message);
    return;
  }
  if (card.config.source === "" && card.drawExtraKind(ctx, frame, result, values)) return;
  if (card.config.source === "" && result.dimensions.length === 1 && result.measures.length > 1 && card.extraValues().length > 0) {
    const columns = [card.config.valueColumn ?? -1, ...card.extraValues()];
    const long = measuresToSeries(result, columns.map((column) => card.meta(column)?.name ?? "value"));
    card.drawSplitAggregate(ctx, frame, long, long.measures[0] ?? new Float64Array(0));
    return;
  }
  if (result.dimensions.length >= 2) {
    card.drawSplitAggregate(ctx, frame, result, values);
    return;
  }
  if (card.config.kind === "kpi" && card.config.source === "") {
    card.drawKpi(ctx, frame, result, values);
    return;
  }
  // A small-multiples panel takes the whole chart's layout, so every panel draws its bars the same way.
  // Parts of a date (24 hours, 31 days of the month) keep their own order, every one shown, never a top 10.
  const datePart = card.config.source === "" && card.config.kind === "barplot" && card.config.valuePart !== undefined;
  if (result.dimensionIsTime[0] !== true && !datePart && (card.panelOrder?.size ?? result.groupCount) > RANKED_BARS_ABOVE) {
    card.drawRankedBars(ctx, frame, result, values);
    return;
  }
  const ui = frame.ui;
  const n = result.groupCount;
  let max = 0;
  for (const value of values) {
    if (Number.isFinite(value)) max = Math.max(max, value);
  }
  for (let i = 0; i < n; i++) max = Math.max(max, card.errorBarAt(result, i)?.high ?? 0);
  // Room above the tallest bar for its value label, clear of any whisker.
  const labelled = result.dimensionIsTime[0] !== true && n <= RANKED_BARS_ABOVE && card.options.docked === true;
  const lo = axisLo(card, values);
  // A share (a % change) can stay below 1 throughout: its top is not pushed up to 1.
  const floor = calcIsShare(card.config) ? 1e-9 : 1;
  const top = valueTop(card, refAxisTop(card, Math.max(floor, labelled ? max * 1.1 : max)), lo);
  setRefAxis(card, frame, lo, top, values);
  /** A value's share of the axis, from its bottom (0, or below it for negative values, unless the person set Y min). */
  const share = (value: number): number => (value - lo) / (top - lo);
  /** Where bars start and the area under the line closes: zero, kept inside the axis. */
  const zeroY = valueY(frame, valueBase(lo, top), lo, top);

  const yTicks = axisTicks(card, "y", lo, top, 4).filter((value, index, all) => index === 0 || card.axisText(value) !== card.axisText(all[index - 1]));
  ctx.strokeStyle = frame.border;
  ctx.lineWidth = 1;
  ctx.fillStyle = frame.dim;
  card.font(ctx, ui, 10);
  ctx.textAlign = "right";
  for (const value of yTicks) {
    const y = valueY(frame, value, lo, top);
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(frame.left, y + 0.5);
    ctx.lineTo(frame.left + frame.plotW, y + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
    yTickText(card, ctx, frame, card.axisText(value), y);
  }
  ctx.textAlign = "left";
  ctx.beginPath();
  ctx.moveTo(frame.left, frame.top + frame.plotH + 0.5);
  ctx.lineTo(frame.left + frame.plotW, frame.top + frame.plotH + 0.5);
  ctx.stroke();
  drawZeroLine(ctx, frame, lo, zeroY);

  const slot = frame.plotW / Math.max(1, n);
  // Periods draw as a line, except on a Bar chart, where each period is its bar.
  const isTime = result.dimensionIsTime[0] === true && card.config.kind !== "barplot";
  ctx.strokeStyle = card.primaryColor();
  ctx.fillStyle = card.primaryColor();
  let gapPeriods = 0;
  /** Leading periods the Calc leaves blank (see the line drawing below). */
  let calcLead = 0;
  // A range the person set can cut marks off: they stop at the plot's edge.
  const clipped = axesSet(card.config.axes);
  if (clipped) {
    ctx.save();
    clipToPlot(ctx, frame);
  }
  // Where the line ends, for its name right of the plot.
  let lineEndY: number | null = null;
  if (isTime) {
    // A missing period (NaN) breaks the line; it is never drawn as a zero.
    const base = frame.top + frame.plotH;
    let segment: { x: number; y: number }[] = [];
    const markers = lineMarkerStyle(card.config);
    const marked: [number, number][] = [];
    const flush = (): void => {
      if (segment.length === 0) return;
      if (markers !== null) for (const point of segment) marked.push([point.x, point.y]);
      ctx.beginPath();
      segment.forEach((point, k) => (k === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)));
      ctx.lineWidth = 2;
      ctx.stroke();
      if (segment.length === 1) {
        ctx.beginPath();
        ctx.arc(segment[0]!.x, segment[0]!.y, 2.5 * ui, 0, Math.PI * 2);
        ctx.fill();
      } else if (card.errorBarResult === null) {
        // The area runs to zero, so a dip below it is shaded below the zero line.
        ctx.lineTo(segment[segment.length - 1]!.x, zeroY);
        ctx.lineTo(segment[0]!.x, zeroY);
        ctx.closePath();
        ctx.globalAlpha = 0.18;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      segment = [];
    };
    // The band first, under the line; it replaces the usual area fill, which would read as part of it.
    if (card.errorBarResult !== null) {
      const clamp = (value: number): number => Math.max(frame.top, Math.min(base, base - share(value) * frame.plotH));
      let band: { x: number; low: number; high: number }[] = [];
      const paint = (): void => {
        if (band.length === 1) {
          card.drawWhisker(ctx, frame, band[0]!.x, band[0]!.low, band[0]!.x, band[0]!.high);
        } else if (band.length > 1) {
          ctx.beginPath();
          band.forEach((point, k) => (k === 0 ? ctx.moveTo(point.x, point.high) : ctx.lineTo(point.x, point.high)));
          for (let k = band.length - 1; k >= 0; k--) ctx.lineTo(band[k]!.x, band[k]!.low);
          ctx.closePath();
          ctx.globalAlpha = 0.25;
          ctx.fillStyle = card.primaryColor();
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        band = [];
      };
      for (let i = 0; i < n; i++) {
        const bar = card.errorBarAt(result, i);
        if (bar === null) {
          paint();
          continue;
        }
        band.push({ x: frame.left + (i + 0.5) * slot, low: clamp(bar.low), high: clamp(bar.high) });
      }
      paint();
      ctx.fillStyle = card.primaryColor();
      ctx.strokeStyle = card.primaryColor();
    }
    // An incomplete edge period (the data starts or stops inside it) is drawn
    // as a hollow point joined by a dashed line, with no area under it: at full
    // strength a half month reads as a collapse in the business.
    const partials = result.partials ?? null;
    const dashed = (from: { x: number; y: number }, to: { x: number; y: number }): void => {
      ctx.save();
      ctx.setLineDash([5 * ui, 4 * ui]);
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.restore();
    };
    let afterPartial: { x: number; y: number } | null = null;
    // The first periods have data (the axis starts at the first date), so blanks there come from
    // the Calc: a rolling sum before its window fills, a change with nothing earlier to compare
    // with. They are said as such, not shaded as missing data.
    if (card.config.valueCalc !== undefined) while (calcLead < n && !Number.isFinite(values[calcLead])) calcLead++;
    for (let i = 0; i < n; i++) {
      const value = values[i];
      if (i < calcLead) continue;
      if (!Number.isFinite(value)) {
        gapPeriods++;
        // Shade the empty period so the gap is visible, not just absent.
        ctx.save();
        ctx.globalAlpha = 0.07;
        ctx.fillStyle = frame.dim;
        ctx.fillRect(frame.left + i * slot, frame.top, slot, frame.plotH);
        ctx.restore();
        flush();
        afterPartial = null;
        continue;
      }
      const point = { x: frame.left + (i + 0.5) * slot, y: base - share(value) * frame.plotH };
      lineEndY = point.y;
      if (partials?.[i] === true) {
        const previous = segment[segment.length - 1];
        flush();
        if (previous !== undefined) dashed(previous, point);
        ctx.save();
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(point.x, point.y, 3.5 * ui, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        afterPartial = point;
        continue;
      }
      if (afterPartial !== null) {
        dashed(afterPartial, point);
        afterPartial = null;
      }
      segment.push(point);
    }
    flush();
    if (markers !== null) drawLineMarkers(ctx, marked, card.primaryColor(), markers, ui);
  } else {
    // A few bars get air between them and their value on top; many stay a solid profile.
    const roomy = n <= RANKED_BARS_ABOVE && card.options.docked === true;
    const barW = roomy ? Math.max(1, slot * 0.8) : Math.max(1, slot - 1);
    const inset = roomy ? (slot - barW) / 2 : 0;
    const atY = (value: number): number => valueY(frame, Math.min(top, Math.max(lo, value)), lo, top);
    for (let i = 0; i < n; i++) {
      const value = values[i] ?? Number.NaN;
      if (!Number.isFinite(value)) continue;
      // Each bar runs from zero: up for a positive value, down for a negative one.
      const y = atY(value);
      const height = Math.abs(zeroY - y);
      if (height <= 0) continue;
      const below = y > zeroY;
      const x = frame.left + i * slot + inset;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = markColor(card, barFill(card, i, value, top), result.labels[i] ?? "");
      if (below) ctx.fillRect(x, zeroY, barW, height);
      else card.fillTopRounded(ctx, x, y, barW, height, 3 * ui);
      ctx.globalAlpha = 1;
      const bar = card.errorBarAt(result, i);
      const barTop = bar === null ? y : atY(bar.high);
      if (bar !== null) {
        const center = frame.left + (i + 0.5) * slot;
        card.drawWhisker(ctx, frame, center, atY(bar.low), center, barTop);
      }
      if (roomy || markLabelled(card, result.labels[i] ?? "")) {
        card.font(ctx, ui, 10);
        ctx.textAlign = "center";
        ctx.fillStyle = frame.text;
        const labelY = below
          ? Math.min(frame.top + frame.plotH - 2 * ui, y + 12 * ui)
          : Math.max(frame.top + 10 * ui, Math.min(y, barTop) - 4 * ui);
        ctx.fillText(card.axisText(value), frame.left + (i + 0.5) * slot, labelY);
        ctx.textAlign = "left";
      }
    }
    ctx.globalAlpha = 1;
  }
  if (clipped) ctx.restore();
  if (lineEndY !== null && lineLabelsOn(card)) {
    drawLineEndLabels(card, ctx, frame, [{ label: plainMeasureName(result.measureNames[0] ?? "value"), color: card.primaryColor(), y: lineEndY }]);
  }

  // Incomplete edge periods are hatched so the truncated period is visible.
  const partials = result.partials ?? null;
  let partialCount = 0;
  if (partials !== null) {
    partials.forEach((partial, i) => {
      if (partial) {
        partialCount++;
        const x = frame.left + i * slot;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, frame.top, slot, frame.plotH);
        ctx.clip();
        ctx.strokeStyle = frame.dim;
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = 1;
        const step = 8 * ui;
        for (let offset = -frame.plotH; offset < slot + frame.plotH; offset += step) {
          ctx.beginPath();
          ctx.moveTo(x + offset, frame.top + frame.plotH);
          ctx.lineTo(x + offset + frame.plotH, frame.top);
          ctx.stroke();
        }
        ctx.restore();
      }
    });
  }

  ctx.fillStyle = frame.dim;
  card.font(ctx, ui, 10);
  ctx.textAlign = "center";
  const axisTimes = result.dimensionTimes[0];
  if (isTime && axisTimes !== undefined && axisTimes.length === n) {
    // Calendar boundaries (quarters, months, weeks), not arbitrary bucket labels.
    const room = Math.max(3, Math.floor(frame.plotW / (70 * ui)));
    for (const tick of dateTicks(card, Array.from(axisTimes), room)) {
      const x = frame.left + (tick.index + 0.5) * slot;
      if (tick.mark === true) drawTickMark(ctx, frame, x, ui, tick.label !== "");
      if (tick.label !== "") xTickText(card, ctx, frame, tick.label, x, x, frame.top + frame.plotH + 14 * ui);
    }
  } else {
    const fit = slotLabels(card, ctx, ui, slot, result.labels.slice(0, n), Math.max(1, Math.ceil(n / 8)));
    for (let i = 0; i < n; i += fit.step) {
      const x = frame.left + (i + 0.5) * slot;
      xTickText(card, ctx, frame, card.fit(ctx, result.labels[i] ?? "", fit.width), x, x, frame.top + frame.plotH + 14 * ui);
    }
  }
  ctx.textAlign = "left";
  const measure = plainMeasureName(result.measureNames[0] ?? "value");
  ctx.fillText(measure, frame.left, frame.top - 6 * ui);
  const gapNotes: string[] = [];
  if (calcLead > 0) {
    const first = `first ${calcLead === 1 ? card.calcUnit(1) : `${calcLead} ${card.calcUnit(calcLead)}`}`;
    gapNotes.push(card.config.valueCalc === "rolling7" ? `${first}: window not full yet` : `${first}: nothing earlier to compare with`);
  }
  if (gapPeriods > 0) gapNotes.push(`${gapPeriods} ${gapPeriods === 1 ? "period has" : "periods have"} no data`);
  if (gapNotes.length > 0) {
    ctx.textAlign = "right";
    ctx.fillText(gapNotes.join(" · "), frame.left + frame.plotW, frame.top - 6 * ui);
    ctx.textAlign = "left";
  }

  // One hoverable slot per group: a tooltip, and the value/period it stands
  // for so a right-click can leave it out (click filters the table, as for
  // count bars). Bound views have no table column to act on.
  const dimensionColumn = card.config.source === "" ? card.config.column : -1;
  const dimensionMeta = card.meta(dimensionColumn);
  const categoryLabels = dimensionMeta?.categories?.labels ?? [];
  const times = result.dimensionTimes[0];
  card.hitRegions = [];
  for (let i = 0; i < n; i++) {
    const label = result.labels[i] ?? "";
    const value = values[i];
    const actions: HitAction[] = [];
    if (dimensionMeta !== undefined && card.config.kind !== "histogram") {
      if (isTime && times !== undefined && Number.isFinite(times[i])) {
        const lo = times[i] as number;
        const next = times[i + 1];
        const previous = times[i - 1];
        const hi =
          next !== undefined && Number.isFinite(next)
            ? next - 1
            : previous !== undefined && Number.isFinite(previous)
              ? lo + (lo - previous) - 1
              : lo;
        actions.push({ kind: "range", column: dimensionColumn, min: lo, max: hi });
      } else if (!isTime) {
        const code = categoryLabels.indexOf(label);
        if (code >= 0) actions.push({ kind: "values", column: dimensionColumn, code });
      }
    }
    card.hitRegions.push({
      x: frame.left + i * slot,
      y: frame.top,
      w: slot,
      h: frame.plotH,
      lines: [
        label === "" ? "(blank)" : label,
        `${measure}: ${value !== undefined && Number.isFinite(value) ? card.valueText(value) : "—"}`,
        ...card.errorBarLine(result, i),
      ],
      actions,
      ...(isTime ? {} : { mark: markKey(label) }),
    });
  }

  if (isTime && times !== undefined && times.length === n && card.config.source === "") {
    card.brushSpace = card.timeSlotBrush(Array.from(times), dimensionColumn, frame);
  }
  const valueAgg = card.config.valueAgg ?? "mean";
  if (
    card.config.source === "" &&
    dimensionColumn >= 0 &&
    (card.config.valueCalc ?? "") === "" &&
    // The highlighted share of a mark is drawn up from the plot's bottom, which must be zero.
    lo === 0 &&
    (valueAgg === "sum" || valueAgg === "mean" || valueAgg === "min" || valueAgg === "max" || valueAgg === "count") &&
    (card.config.valueColumn ?? -1) >= 0
  ) {
    card.valueScale = {
      yMax: top,
      top: frame.top,
      plotH: frame.plotH,
      mode: isTime ? "line" : "bars",
      inset: 0,
      barW: Math.max(1, slot - 1),
      regionColumn: dimensionColumn,
      measure: { column: card.config.valueColumn as number, agg: valueAgg },
      scoped: true,
    };
  }

  const ms = result.ms < 1 ? "<1" : String(Math.round(result.ms));
  const partialNote =
    partialCount > 0
      ? ` · ${partialCount} incomplete ${partialCount === 1 ? "period" : "periods"} (hatched)`
      : "";
  card.noteEl.textContent = `${n.toLocaleString()} groups · ${plainMeasureName(measure)} by ${
    result.dimensionNames[0] ?? "group"
  } · ${ms} ms${partialNote}`;
}

export function drawSeries(card: ChartCard, ctx: CanvasRenderingContext2D, frame: Frame, kind: "histogram" | "line"): void {
  const meta = card.meta(card.config.column);
  if (meta === undefined) {
    const message = card.emptySeriesMessage(kind);
    card.noteEl.textContent = message;
    card.drawPlotMessage(ctx, frame, message);
    return;
  }
  if (kind === "line" && card.groupResult !== null) {
    card.drawGroupedLines(ctx, frame);
    return;
  }
  if (kind === "histogram" && card.groupResult !== null) {
    card.drawGroupedHistogram(ctx, frame);
    return;
  }
  if (kind === "histogram" && card.animationResult?.hist !== undefined) {
    card.drawAnimatedHistogram(ctx, frame);
    return;
  }
  const automatic = meta.histogram;
  const custom = kind === "histogram" ? card.binResult : card.lineBinResult;
  const liveBins = card.histograms[card.config.column] ?? automatic?.bins ?? [];
  const bins =
    custom !== null
      ? custom.bins
      : automatic === null
        ? liveBins
        : card.withoutExcludedBins(liveBins, automatic.min, automatic.max);
  if (bins.length === 0 || automatic === null) {
    const message = "This column has no histogram data yet.";
    card.noteEl.textContent = message;
    card.drawPlotMessage(ctx, frame, message);
    return;
  }
  const ui = frame.ui;
  const hasOverflow = custom !== null && custom.overflow > 0;
  const overflowCount = custom?.overflow ?? 0;
  const lo = axisLo(card);
  const maxCount = valueTop(card, refAxisTop(card, Math.max(1, ...bins, overflowCount)), lo);
  /** A count's height in the plot, from the axis's bottom (0 unless the person set Y min). */
  const tall = (count: number): number => ((count - lo) / (maxCount - lo)) * frame.plotH;
  card.axisXKind = kind === "line" ? "date" : "number";
  const slots = bins.length + (hasOverflow ? 1 : 0);
  const slotW = frame.plotW / slots;
  const barW = Math.max(1, slotW - 1);
  // The custom bins' own span when they came back; a zoom, the X range set, the bins chosen, else the column's.
  const setRange = custom === null ? { min: null, max: null } : userXRange(card);
  const min =
    card.lineBinRange?.min ??
    card.chartXZoom?.min ??
    setRange.min ??
    card.config.binOptions?.min ??
    automatic.min;
  const max =
    card.lineBinRange?.max ??
    card.chartXZoom?.max ??
    setRange.max ??
    card.config.binOptions?.max ??
    automatic.max;
  card.brushSpace = {
    left: frame.left,
    top: frame.top,
    plotW: frame.plotW,
    plotH: frame.plotH,
    xColumn: card.config.column,
    xMin: min,
    xMax: max,
    xFraction: bins.length / slots,
  };
  card.valueScale = {
    yMax: maxCount,
    top: frame.top,
    plotH: frame.plotH,
    mode: kind === "line" ? "line" : "bars",
    inset: 0,
    barW,
    regionColumn: card.config.column,
    measure: null,
    scoped: true,
  };
  card.hitRegions = seriesHitRegions(
    { left: frame.left, top: frame.top, plotW: frame.plotW, plotH: frame.plotH },
    {
      column: card.config.column,
      bins,
      overflow: hasOverflow ? overflowCount : 0,
      min,
      max,
      dateAxis: kind === "line",
      axisFormat: axisKindFor(meta.type) ?? undefined,
    },
  );

  card.drawCountAxis(ctx, frame, maxCount, bins, lo);
  const clipped = axesSet(card.config.axes);
  if (clipped) {
    ctx.save();
    clipToPlot(ctx, frame);
  }

  if (kind === "line") {
    // Say what one point on the line counts: "Rows per day" and not just ticks.
    const unit = card.lineUnitLabel(min, max, bins.length);
    const tzNote = meta.timeZoneAware === true ? " · source offsets shown in UTC" : "";
    ctx.fillStyle = frame.dim;
    card.font(ctx, ui, 10);
    ctx.textAlign = "left";
    ctx.fillText(`${unit}${tzNote}`, frame.left, frame.top - 6 * ui);
  }

  if (kind === "histogram") {
    for (let i = 0; i < bins.length; i++) {
      const h = tall(bins[i]);
      if (h <= 0) continue;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = card.primaryColor();
      card.fillTopRounded(ctx, frame.left + i * slotW, frame.top + frame.plotH - h, barW, h, 3 * ui);
    }
    if (hasOverflow) {
      const h = tall(overflowCount);
      const x = frame.left + bins.length * slotW + 3 * ui;
      ctx.globalAlpha = 0.55;
      card.fillTopRounded(ctx, x, frame.top + frame.plotH - h, Math.max(1, slotW - 4 * ui), h, 3 * ui);
    }
    ctx.globalAlpha = 1;
  } else {
    ctx.beginPath();
    for (let i = 0; i < bins.length; i++) {
      const x = frame.left + (i + 0.5) * slotW;
      const y = frame.top + frame.plotH - tall(bins[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = card.primaryColor();
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.lineTo(frame.left + frame.plotW, frame.top + frame.plotH);
    ctx.lineTo(frame.left, frame.top + frame.plotH);
    ctx.closePath();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = card.primaryColor();
    ctx.fill();
    ctx.globalAlpha = 1;
    const markers = lineMarkerStyle(card.config);
    if (markers !== null) {
      const at: [number, number][] = [];
      for (let i = 0; i < bins.length; i++) at.push([frame.left + (i + 0.5) * slotW, frame.top + frame.plotH - tall(bins[i])]);
      drawLineMarkers(ctx, at, card.primaryColor(), markers, ui);
    }
  }

  if (kind === "histogram" && card.config.kde && bins.length >= 4) {
    const smooth = smoothSeries(bins, KDE_SIGMA_BINS);
    ctx.beginPath();
    for (let i = 0; i < smooth.length; i++) {
      const x = frame.left + (i + 0.5) * slotW;
      const y = frame.top + frame.plotH - tall(smooth[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = frame.text;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.lineTo(frame.left + frame.plotW, frame.top + frame.plotH);
    ctx.lineTo(frame.left, frame.top + frame.plotH);
    ctx.closePath();
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = card.primaryColor();
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (clipped) ctx.restore();
  if (kind === "line" && bins.length > 0 && lineLabelsOn(card)) {
    drawLineEndLabels(card, ctx, frame, [{ label: "Rows", color: card.primaryColor(), y: frame.top + frame.plotH - tall(bins[bins.length - 1]) }]);
  }

  if (
    kind === "histogram" &&
    custom !== null &&
    card.binMedian !== null &&
    max > min &&
    !automatic.symlog
  ) {
    const ratio = (card.binMedian - min) / (max - min);
    if (ratio >= 0 && ratio <= 1) {
      const x = frame.left + ratio * frame.plotW;
      ctx.strokeStyle = frame.text;
      ctx.globalAlpha = 0.7;
      ctx.setLineDash([5, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, frame.top);
      ctx.lineTo(x, frame.top + frame.plotH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      const label = `median ${formatChartNumber(card.binMedian)}`;
      card.font(ctx, ui, 10);
      const width = ctx.measureText(label).width;
      ctx.fillStyle = frame.text;
      const labelX =
        x + 4 * ui + width > frame.left + frame.plotW ? x - 4 * ui - width : x + 4 * ui;
      ctx.fillText(label, labelX, frame.top + 12 * ui);
    }
  }

  ctx.fillStyle = frame.dim;
  card.font(ctx, ui, 10);
  const tickKind: "histogram" | AxisFormat =
    axisKindFor(meta.type) ?? (kind === "line" ? "line" : "histogram");
  const tickSpan = max - min;
  const mid = (min + max) / 2;
  const calendarAxis = kind === "line" && (meta.type === "date" || meta.type === "datetime") && tickSpan > 0;
  const userTicks = calendarAxis ? userDateTicks(card, min, max, Math.max(3, Math.floor(frame.plotW / (74 * ui)))) : null;
  if (userTicks !== null) {
    // The person's interval: exact calendar dates, placed by time.
    ctx.textAlign = "center";
    for (const tick of userTicks) {
      const x = frame.left + ((tick.time - min) / tickSpan) * frame.plotW;
      drawTickMark(ctx, frame, x, ui, tick.label !== "");
      if (tick.label === "") continue;
      const half = ctx.measureText(tick.label).width / 2;
      xTickText(card, ctx, frame, tick.label, x, Math.min(frame.left + frame.plotW - half, Math.max(frame.left + half, x)));
    }
  } else if (calendarAxis) {
    // Ticks on calendar boundaries across the whole range, not just three raw dates.
    const dayMs = 86_400_000;
    const stepMs = tickSpan / dayMs > 2000 ? 7 * dayMs : tickSpan / dayMs > 3 ? dayMs : 3_600_000;
    const times: number[] = [];
    for (let t = Math.ceil(min / stepMs) * stepMs; t <= max && times.length < 6000; t += stepMs) times.push(t);
    const room = Math.max(3, Math.floor(frame.plotW / (74 * ui)));
    ctx.textAlign = "center";
    for (const tick of dateTicks(card, times, room)) {
      const x = frame.left + ((times[tick.index]! - min) / tickSpan) * frame.plotW;
      const half = ctx.measureText(tick.label).width / 2;
      xTickText(card, ctx, frame, tick.label, x, Math.min(frame.left + frame.plotW - half, Math.max(frame.left + half, x)));
    }
    ctx.textAlign = "left";
  }
  // A tick every N, when the person set a step: in place of the start, middle and end labels.
  const stepped = calendarAxis || tickSpan <= 0 ? null : stepTicks(min, max, userXStep(card), Math.max(2, Math.floor(frame.plotW / (40 * ui))));
  if (stepped !== null) {
    ctx.textAlign = "center";
    for (const value of stepped) {
      const label = formatTick(value, tickKind, tickSpan);
      const x = frame.left + ((value - min) / tickSpan) * frame.plotW;
      const half = ctx.measureText(label).width / 2;
      xTickText(card, ctx, frame, label, x, Math.min(frame.left + frame.plotW - half, Math.max(frame.left + half, x)));
    }
    ctx.textAlign = "left";
  }
  const minLabel = formatTick(min, tickKind, tickSpan);
  if (!calendarAxis && stepped === null) xTickText(card, ctx, frame, minLabel, frame.left);
  // On narrow cards the midpoint label collides with the edge labels.
  if (!calendarAxis && stepped === null && frame.plotW >= 220 * (ui / 1.25)) {
    const midLabel = formatTick(mid, tickKind, tickSpan);
    xTickText(card, ctx, frame, midLabel, frame.left + frame.plotW / 2, frame.left + frame.plotW / 2 - ctx.measureText(midLabel).width / 2);
  }
  const maxLabel = formatTick(max, tickKind, tickSpan);
  if (!calendarAxis && stepped === null) {
    xTickText(card, ctx, frame, maxLabel, frame.left + frame.plotW, frame.left + frame.plotW - 4 * ui - ctx.measureText(maxLabel).width);
  }
  if (hasOverflow) {
    const overflowLabel = `> ${formatTick(max, tickKind, tickSpan)}`;
    ctx.fillText(
      overflowLabel,
      frame.left + frame.plotW - ctx.measureText(overflowLabel).width,
      frame.top + frame.plotH + 30 * ui,
    );
  }

  const notes: string[] = [];
  if (custom !== null) {
    notes.push(`${custom.bins.length} bins`);
    if (card.config.binClipped) notes.push("End clipped to p95 — Full range shows everything");
    if (custom.below > 0) notes.push(`${custom.below.toLocaleString()} below start`);
    if (custom.overflow > 0) notes.push(`${custom.overflow.toLocaleString()} in “> Max”`);
    if (custom.above > 0) notes.push(`${custom.above.toLocaleString()} above end`);
  } else if (automatic.symlog) {
    notes.push("signed-log scale (heavy tail)");
  }
  if (custom === null) {
    const outside = automatic.below + automatic.above;
    if (outside > 0) notes.push(`${outside.toLocaleString()} values beyond the p1-p99 chart range`);
  }
  notes.push("Ctrl+scroll to zoom · drag to pan · double-click resets");
  card.noteEl.textContent = notes.join(" · ");
}

/** Shared count-axis grid and baseline for histogram and line kinds. */
export function drawCountAxis(card: ChartCard, ctx: CanvasRenderingContext2D, frame: Frame, maxCount: number, values?: ArrayLike<number>, lo = 0): void {
  setRefAxis(card, frame, lo, maxCount, values);
  const ui = frame.ui;
  const yTicks = axisTicks(card, "y", lo, maxCount, 4).filter((value, index, all) => index === 0 || formatCount(value) !== formatCount(all[index - 1]));
  ctx.strokeStyle = frame.border;
  ctx.lineWidth = 1;
  ctx.fillStyle = frame.dim;
  card.font(ctx, ui, 10);
  ctx.textAlign = "right";
  for (const value of yTicks) {
    const y = valueY(frame, value, lo, maxCount);
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(frame.left, y + 0.5);
    ctx.lineTo(frame.left + frame.plotW, y + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
    yTickText(card, ctx, frame, formatCount(value), y);
  }
  ctx.textAlign = "left";
  ctx.beginPath();
  ctx.moveTo(frame.left, frame.top + frame.plotH + 0.5);
  ctx.lineTo(frame.left + frame.plotW, frame.top + frame.plotH + 0.5);
  ctx.stroke();
}

/** "Rows per day" for the time-series Y axis, from the bin's date span. */
export function lineUnitLabel(card: ChartCard, min: number, max: number, bins: number): string {
  if (!(max > min) || bins <= 0) return "Rows";
  const per = (max - min) / bins;
  const units: readonly (readonly [number, string])[] = [
    [365.25 * 86_400_000, "year"],
    [30.44 * 86_400_000, "month"],
    [7 * 86_400_000, "week"],
    [86_400_000, "day"],
    [3_600_000, "hour"],
    [60_000, "minute"],
    [1000, "second"],
  ];
  for (const [span, name] of units) {
    if (per >= span * 0.9) {
      const count = Math.round((per / span) * 10) / 10;
      return `Rows per ${count === 1 ? name : `${count} ${name}s`}`;
    }
  }
  return "Rows";
}

/**
 * Time series split by a category: one line per visible group over the same
 * automatic date range, a clickable legend and per-group tooltip counts.
 */
/**
 * Overlaid histograms for a grouped histogram: one outline per category,
 * drawn as the share of that group's rows per bin so curves compare shapes
 * even when the groups have very different sizes.
 */
export function drawGroupedHistogram(card: ChartCard, ctx: CanvasRenderingContext2D, frame: Frame): void {
  const result = card.groupResult;
  const meta = card.meta(card.config.column);
  if (result === null || meta === undefined || meta.histogram === null) {
    const message = "This column has no histogram data yet.";
    card.noteEl.textContent = message;
    card.drawPlotMessage(ctx, frame, message);
    return;
  }
  const automatic = meta.histogram;
  const min = card.config.binOptions?.min ?? automatic.min;
  const max = card.config.binOptions?.max ?? automatic.max;
  const bins = Math.max(1, result.bins > 0 ? result.bins : automatic.bins.length);
  const ui = frame.ui;

  const groups = result.labels
    .map((label, index) => ({
      label,
      code: result.codes[index] ?? index,
      index,
      counts: result.groups[index] ?? [],
      total: result.totals[index] ?? 0,
    }))
    .filter((entry) => !card.hiddenGroups.has(entry.code) && entry.total > 0);
  if (groups.length === 0) {
    const message = "Every group is hidden in the legend.";
    card.noteEl.textContent = message;
    card.drawPlotMessage(ctx, frame, message);
    return;
  }

  const shares = groups.map((group) =>
    Array.from(group.counts, (count) => {
      const share = count / group.total;
      return Number.isFinite(share) ? share : 0;
    }),
  );
  // Smooth the outlines when bins are numerous so overlaid curves read as
  // curves rather than spikes.
  const smooth = bins >= 8 ? shares.map((share) => smoothSeries(share, 1.2)) : shares;
  let maxShare = 0.0001;
  for (const share of smooth) {
    for (const value of share) {
      if (value > maxShare) maxShare = value;
    }
  }

  maxShare = refAxisTop(card, maxShare);
  setRefAxis(card, frame, 0, maxShare);
  setRefX(card, frame, min, max, card.config.binOptions == null && automatic.symlog);
  // Y axis in percent of the group (share), not counts.
  const yTicks = niceTicks(0, maxShare, 4).filter((value, index, all) => index === 0 || `${Math.round(value * 100)}%` !== `${Math.round(all[index - 1] * 100)}%`);
  ctx.strokeStyle = frame.border;
  ctx.lineWidth = 1;
  ctx.fillStyle = frame.dim;
  card.font(ctx, ui, 10);
  ctx.textAlign = "right";
  for (const value of yTicks) {
    const y = frame.top + frame.plotH - (value / maxShare) * frame.plotH;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(frame.left, y + 0.5);
    ctx.lineTo(frame.left + frame.plotW, y + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
    yTickText(card, ctx, frame, `${Math.round(value * 100)}%`, y);
  }
  ctx.textAlign = "left";
  ctx.beginPath();
  ctx.moveTo(frame.left, frame.top + frame.plotH + 0.5);
  ctx.lineTo(frame.left + frame.plotW, frame.top + frame.plotH + 0.5);
  ctx.stroke();

  const slot = frame.plotW / bins;
  groups.forEach((group, groupIndex) => {
    const share = smooth[groupIndex] ?? [];
    const color = card.groupColor(group.index);
    ctx.beginPath();
    share.forEach((value, bin) => {
      const x = frame.left + (bin + 0.5) * slot;
      const y = frame.top + frame.plotH - (value / maxShare) * frame.plotH;
      if (bin === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.lineTo(frame.left + frame.plotW, frame.top + frame.plotH);
    ctx.lineTo(frame.left, frame.top + frame.plotH);
    ctx.closePath();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 1;
  });

  ctx.fillStyle = frame.dim;
  card.font(ctx, ui, 10);
  ctx.fillText("share of each group per bin", frame.left, frame.top - 6 * ui);
  const histTickKind: "histogram" | AxisFormat = axisKindFor(meta.type) ?? "histogram";
  const histTickSpan = max - min;
  const mid = (min + max) / 2;
  xTickText(card, ctx, frame, formatTick(min, histTickKind, histTickSpan), frame.left);
  const midLabel = formatTick(mid, histTickKind, histTickSpan);
  xTickText(card, ctx, frame, midLabel, frame.left + frame.plotW / 2, frame.left + frame.plotW / 2 - ctx.measureText(midLabel).width / 2);
  const maxLabel = formatTick(max, histTickKind, histTickSpan);
  xTickText(card, ctx, frame, maxLabel, frame.left + frame.plotW, frame.left + frame.plotW - 4 * ui - ctx.measureText(maxLabel).width);

  // Hover over a bin: the curve nearest the pointer, alone: its share of its own rows there and the count.
  const binStep = (max - min) / bins;
  card.hitRegions = [];
  for (let bin = 0; bin < bins; bin++) {
    const lo = min + bin * binStep;
    const hi = bin === bins - 1 ? max : lo + binStep;
    const range = `${formatTick(lo, histTickKind, histTickSpan)} – ${formatTick(hi, histTickKind, histTickSpan)}`;
    const points: LinePoint[] = groups.map((group, groupIndex) => ({
      y: frame.top + frame.plotH - ((smooth[groupIndex]?.[bin] ?? 0) / maxShare) * frame.plotH,
      color: card.groupColor(group.index),
      lines: [
        group.label,
        `${meta.name}: ${range}`,
        `Share of its rows: ${((shares[groupIndex]?.[bin] ?? 0) * 100).toFixed(1)}%`,
        `Rows: ${(group.counts[bin] ?? 0).toLocaleString()}`,
      ],
      actions: [{ kind: "range", column: card.config.column, min: lo, max: hi }],
    }));
    card.hitRegions.push(...nearestLineRegions({ x: frame.left + bin * slot, w: slot, top: frame.top, bottom: frame.top + frame.plotH }, points));
  }

  const groupName = card.meta(card.config.groupColumn)?.name ?? "group";
  card.noteEl.textContent = `${groups.length} curves by ${groupName} · share of each group per bin · ${result.total.toLocaleString()} rows`;
}

export function drawGroupedLines(card: ChartCard, ctx: CanvasRenderingContext2D, frame: Frame): void {
  const result = card.groupResult;
  const histogram = card.meta(card.config.column)?.histogram ?? null;
  if (result === null || histogram === null || result.bins === 0) {
    const message = "This column has no histogram data yet.";
    card.noteEl.textContent = message;
    card.drawPlotMessage(ctx, frame, message);
    return;
  }
  const binCount = result.bins;
  const min = histogram.min;
  const max = histogram.max;
  const ui = frame.ui;
  const slotW = frame.plotW / binCount;
  const visible = result.groups
    .map((bins, index) => ({ bins, index }))
    .filter((entry) => !card.hiddenGroups.has(result.codes[entry.index]));
  let maxCount = 1;
  for (const entry of visible) {
    for (const value of entry.bins) if (value > maxCount) maxCount = value;
  }
  const lo = axisLo(card);
  maxCount = valueTop(card, refAxisTop(card, maxCount), lo);

  card.drawCountAxis(ctx, frame, maxCount, undefined, lo);
  setRefX(card, frame, min, max, false);

  const clipped = axesSet(card.config.axes);
  if (clipped) {
    ctx.save();
    clipToPlot(ctx, frame);
  }
  for (const entry of visible) {
    ctx.beginPath();
    for (let i = 0; i < binCount; i++) {
      const x = frame.left + (i + 0.5) * slotW;
      const y = valueY(frame, entry.bins[i] ?? 0, lo, maxCount);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = card.groupColor(entry.index);
    ctx.lineWidth = Math.max(1.5, 1.6 * ui);
    ctx.globalAlpha = 0.9;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const groupMarkers = lineMarkerStyle(card.config);
  if (groupMarkers !== null) {
    for (const entry of visible) {
      const at: [number, number][] = [];
      for (let i = 0; i < binCount; i++) at.push([frame.left + (i + 0.5) * slotW, valueY(frame, entry.bins[i] ?? 0, lo, maxCount)]);
      drawLineMarkers(ctx, at, card.groupColor(entry.index), groupMarkers, ui);
    }
  }
  if (clipped) ctx.restore();
  if (lineLabelsOn(card) && binCount > 0) {
    drawLineEndLabels(card, ctx, frame, visible.map((entry) => ({ label: result.labels[entry.index] ?? "", color: card.groupColor(entry.index), y: valueY(frame, entry.bins[binCount - 1] ?? 0, lo, maxCount) })));
  }

  ctx.fillStyle = frame.dim;
  card.font(ctx, ui, 10);
  const lineTickKind: "histogram" | AxisFormat =
    axisKindFor(card.meta(card.config.column)?.type ?? "date") ?? "line";
  const lineTickSpan = max - min;
  const mid = (min + max) / 2;
  xTickText(card, ctx, frame, formatTick(min, lineTickKind, lineTickSpan), frame.left);
  const midLabel = formatTick(mid, lineTickKind, lineTickSpan);
  xTickText(card, ctx, frame, midLabel, frame.left + frame.plotW / 2, frame.left + frame.plotW / 2 - ctx.measureText(midLabel).width / 2);
  const maxLabel = formatTick(max, lineTickKind, lineTickSpan);
  xTickText(card, ctx, frame, maxLabel, frame.left + frame.plotW, frame.left + frame.plotW - 4 * ui - ctx.measureText(maxLabel).width);

  // Hover over a period: the line nearest the pointer, alone, with its colour and row count there.
  card.hitRegions = [];
  const columnName = card.meta(card.config.column)?.name ?? "Period";
  const binStep = (max - min) / binCount;
  for (let i = 0; i < binCount; i++) {
    // The bin's own edges, named apart from `lo` (the value axis's floor): reusing that name put the
    // hover ring at the bin's date read as a count, far off the line.
    const binLo = min + i * binStep;
    const binHi = i === binCount - 1 ? max : binLo + binStep;
    const period = `${formatTick(binLo, lineTickKind, lineTickSpan)} – ${formatTick(binHi, lineTickKind, lineTickSpan)}`;
    const points: LinePoint[] = visible.map((entry) => ({
      y: valueY(frame, entry.bins[i] ?? 0, lo, maxCount),
      color: card.groupColor(entry.index),
      lines: [result.labels[entry.index] ?? "", `${columnName}: ${period}`, `Rows: ${(entry.bins[i] ?? 0).toLocaleString()}`],
      actions: [{ kind: "range", column: card.config.column, min: binLo, max: binHi }],
    }));
    card.hitRegions.push(...nearestLineRegions({ x: frame.left + i * slotW, w: slotW, top: frame.top, bottom: frame.top + frame.plotH }, points));
  }

  const groupName = card.meta(card.config.groupColumn)?.name ?? "group";
  const total = result.groups.length;
  const notes = [
    card.hiddenGroups.size === 0
      ? `${total} lines by ${groupName}`
      : `${visible.length} of ${total} lines by ${groupName}`,
  ];
  if (result.otherIndex >= 0) notes.push(`top ${GROUP_LINE_LIMIT} + Other`);
  notes.push(`${result.total.toLocaleString()} rows`);
  if (result.ms > 0) notes.push(`${Math.round(result.ms)} ms`);
  card.noteEl.textContent = notes.join(" · ");
}

// The legend above the plot (syncLegend) is in chart-legend.ts, with the one drawn into exports.
