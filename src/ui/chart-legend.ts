import type { ChartCard } from "./chart-card.js";
import { cssVar } from "./chart-card-parts.js";
import { openSeriesColours } from "./chart-mark-colors.js";
import { relLineOn } from "./chart-rel-line.js";
import { el } from "./dom.js";
import { categoricalColour, categoryColours, syncMapKey } from "./map-categories.js";

/** One name in a chart's legend: its colour, whether it is hidden, and what a click does. */
export interface LegendEntry {
  label: string;
  color: string;
  hidden: boolean;
  /** Hide it, or show it again. */
  toggle(): void;
  /** Show it alone: every other entry hidden. */
  only(): void;
  /** Its colour picker, where the series' colour can be chosen. */
  pick: (() => void) | null;
  /** Right-click: leave its rows out of the chart. */
  exclude: ((at: { x: number; y: number }) => void) | null;
}

export interface LegendModel {
  /** The column the colours stand for ("" when they are measures or a pivot's columns). */
  title: string;
  entries: LegendEntry[];
  /** Show every hidden entry again. */
  showAll(): void;
}

/** The legend shows unless switched off in Format. (Lines named at their ends: chart-line-labels.ts.) */
export const legendOn = (card: ChartCard): boolean => card.config.legend !== false;

function toggled<K>(card: ChartCard, hidden: Set<K>, key: K): () => void {
  return () => {
    if (hidden.has(key)) hidden.delete(key);
    else hidden.add(key);
    card.render();
  };
}

/** Every key but this one hidden, in one render. */
function isolated<K>(card: ChartCard, hidden: Set<K>, keys: readonly K[], key: K): () => void {
  return () => {
    hidden.clear();
    for (const other of keys) if (other !== key) hidden.add(other);
    card.render();
  };
}

/**
 * What the legend lists for this chart, or null when its colours name nothing (one series, or a
 * chart without colour groups). The screen and an exported picture both read it, so they agree.
 */
export function legendModel(card: ChartCard): LegendModel | null {
  const groupName = card.config.groupColumn >= 0 && card.config.source === "" ? (card.meta(card.config.groupColumn)?.name ?? "") : "";
  const showSplit = (): void => {
    card.hiddenSplit.clear();
    card.render();
  };
  const showGroups = (): void => {
    card.hiddenGroups.clear();
    card.render();
  };
  // A line or bar split by a column, by several measures or by a pivot's columns.
  if (card.splitLegend !== null && (card.usesAggregate() || relLineOn(card))) {
    return {
      title: groupName,
      showAll: showSplit,
      entries: card.splitLegend.map(({ label, color }, _i, all) => ({
        label,
        color,
        hidden: card.hiddenSplit.has(label),
        toggle: toggled(card, card.hiddenSplit, label),
        only: isolated(card, card.hiddenSplit, all.map((entry) => entry.label), label),
        pick: () => openSeriesColours(card, label),
        exclude: null,
      })),
    };
  }
  // A scatter coloured by a text column: each of its most common values, and Other.
  const points = card.seriesResult;
  if (card.config.kind === "scatter" && points !== null && points.mode === "points" && categoricalColour(card, points)) {
    const labels = card.seriesLabels ?? [];
    const colours = categoryColours(card, labels);
    return {
      title: card.meta(card.config.colorColumn)?.name ?? "",
      showAll: showSplit,
      entries: labels.map((label, index, all) => ({
        label,
        color: colours[index] ?? card.primaryColor(),
        hidden: card.hiddenSplit.has(label),
        toggle: toggled(card, card.hiddenSplit, label),
        only: isolated(card, card.hiddenSplit, all, label),
        pick: () => openSeriesColours(card, label),
        exclude: null,
      })),
    };
  }
  // Rows over dates or a histogram split by a group, and a bubble chart's groups.
  const result = card.groupResult;
  const bubbleGroups = card.config.kind === "bubble" ? (card.bubbleResult?.groups ?? card.animationResult?.bubble?.groups ?? null) : null;
  const groups =
    bubbleGroups !== null
      ? bubbleGroups.map((group) => ({ label: group.label, code: group.code }))
      : (card.config.kind === "line" || card.config.kind === "histogram") && result !== null
        ? result.labels.map((label, index) => ({ label, code: result.codes[index] ?? index }))
        : null;
  if (groups === null) return null;
  return {
    title: card.meta(card.config.groupColumn)?.name ?? "",
    showAll: showGroups,
    entries: groups.map(({ label, code }, index) => ({
      label,
      color: card.groupColor(index),
      hidden: card.hiddenGroups.has(code),
      toggle: toggled(card, card.hiddenGroups, code),
      only: isolated(card, card.hiddenGroups, groups.map((group) => group.code), code),
      pick: null,
      // Without a group column there is nothing to leave out: the browser's own menu stays.
      exclude: card.config.groupColumn < 0 ? null : (at) => card.openExclusionMenu([{ kind: "values", column: card.config.groupColumn, code: card.legendCodeToGroupCode(code) }], at),
    })),
  };
}

/** Two clicks on the same name within this many milliseconds are a double-click (the legend redraws between them). */
const DOUBLE_MS = 400;
let lastClick: { card: ChartCard; label: string; at: number; alone: boolean } | null = null;

/**
 * As in Plotly: a click hides or shows a name; a double-click shows it alone, and a double-click on the one shown alone
 * shows them all again. Single clicks after that add names back one by one. The legend is rebuilt on every click, so the
 * double-click is timed here rather than left to the browser's dblclick, which needs the same element twice.
 */
function legendClick(card: ChartCard, model: LegendModel, entry: LegendEntry): void {
  const now = performance.now();
  const prev = lastClick;
  if (prev !== null && prev.card === card && prev.label === entry.label && now - prev.at < DOUBLE_MS) {
    lastClick = null;
    if (prev.alone) model.showAll();
    else entry.only();
    return;
  }
  // Whether this name was the only one shown before the first click: then the double-click shows all.
  const alone = !entry.hidden && model.entries.every((other) => other === entry || other.hidden);
  lastClick = { card, label: entry.label, at: now, alone };
  entry.toggle();
}

/** The legend above the plot: click a name to hide or show it; its swatch, where it has one, picks its colour. */
export function syncLegend(card: ChartCard): void {
  // Format's switches follow the chart: Undo, a loaded workspace or a new type can change them.
  card.legendInput.checked = legendOn(card);
  card.lineLabelsInput.checked = card.config.lineLabels === true;
  card.lineLabelsWrap.classList.toggle("hidden", card.config.kind !== "line");
  if (card.config.kind === "map") {
    // A map's key: its colour and shape values, each one shown or hidden and recoloured from here.
    const points = card.placeFrame() ?? card.seriesResult;
    syncMapKey(card, legendOn(card) && points?.mode === "points" ? points : null);
    return;
  }
  card.legendEl.classList.remove("map-key");
  const model = legendOn(card) ? legendModel(card) : null;
  card.legendEl.classList.toggle("hidden", model === null || model.entries.length === 0);
  card.legendEl.replaceChildren();
  if (model === null) return;
  if (model.title !== "") card.legendEl.append(el("span", { class: "chart-legend-title" }, [model.title]));
  for (const entry of model.entries) {
    const name = el(
      "button",
      { class: `chart-legend-item${entry.hidden ? " off" : ""}`, type: "button", "aria-pressed": entry.hidden ? "false" : "true", title: `${entry.hidden ? "Show" : "Hide"} ${entry.label}` },
      [entry.label],
    ) as HTMLButtonElement;
    name.addEventListener("click", () => legendClick(card, model, entry));
    const exclude = entry.exclude;
    if (exclude !== null) {
      name.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        exclude({ x: event.clientX, y: event.clientY });
      });
    }
    let swatch: HTMLElement;
    if (entry.pick !== null) {
      swatch = el("button", { class: "chart-legend-swatch chart-legend-colour", type: "button", title: `Colour of ${entry.label}`, "aria-label": `Colour of ${entry.label}` });
      swatch.addEventListener("click", entry.pick);
    } else {
      swatch = el("span", { class: "chart-legend-swatch" });
    }
    swatch.style.background = entry.color;
    card.legendEl.append(el("span", { class: "chart-legend-entry" }, [swatch, name]));
  }
  const hidden = model.entries.filter((entry) => entry.hidden).length;
  if (hidden > 0) {
    const all = el("button", { class: "chart-legend-show-all", type: "button" }, [`Show all (${hidden} hidden)`]);
    all.addEventListener("click", model.showAll);
    card.legendEl.append(all);
  } else if (model.entries.length > 1) {
    card.legendEl.append(el("span", { class: "chart-legend-hint" }, ["Click a name to hide it, double-click to show only it"]));
  }
}

interface Placed {
  label: string;
  color: string;
  x: number;
  y: number;
}

/** Where each shown entry goes in rows across `width`, from (0, 0); and the rows' total height. */
function layoutExportLegend(card: ChartCard, ctx: CanvasRenderingContext2D, width: number, ui: number): { placed: Placed[]; title: string; height: number } | null {
  if (card.config.kind === "map" || !legendOn(card)) return null;
  const model = legendModel(card);
  const shown = model?.entries.filter((entry) => !entry.hidden) ?? [];
  if (model === null || shown.length === 0) return null;
  const pad = 14 * ui;
  const line = 18 * ui;
  const placed: Placed[] = [];
  let x = pad;
  let y = line / 2;
  card.font(ctx, ui, 11, "600");
  const title = model.title === "" ? "" : `${model.title}:`;
  if (title !== "") x += ctx.measureText(title).width + 10 * ui;
  card.font(ctx, ui, 11);
  for (const entry of shown) {
    const label = card.fit(ctx, entry.label, width - 2 * pad - 16 * ui);
    const w = 16 * ui + ctx.measureText(label).width + 14 * ui;
    if (x + w > width - pad && x > pad) {
      x = pad;
      y += line;
    }
    placed.push({ label, color: entry.color, x, y });
    x += w;
  }
  return { placed, title, height: y + line / 2 + 6 * ui };
}

/** The legend's height in an exported picture of this width (0 when it has none). */
export function exportLegendHeight(card: ChartCard, ctx: CanvasRenderingContext2D, width: number, ui: number): number {
  return layoutExportLegend(card, ctx, width, ui)?.height ?? 0;
}

/** The legend drawn into an exported picture, its rows starting at `top`. */
export function drawExportLegend(card: ChartCard, ctx: CanvasRenderingContext2D, width: number, top: number, ui: number): void {
  const layout = layoutExportLegend(card, ctx, width, ui);
  if (layout === null) return;
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  if (layout.title !== "") {
    card.font(ctx, ui, 11, "600");
    ctx.fillStyle = cssText();
    ctx.fillText(layout.title, 14 * ui, top + 9 * ui);
  }
  card.font(ctx, ui, 11);
  for (const item of layout.placed) {
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.arc(item.x + 5 * ui, top + item.y, 4.5 * ui, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cssText();
    ctx.fillText(item.label, item.x + 16 * ui, top + item.y);
  }
  ctx.restore();
}

const cssText = (): string => cssVar("--text", "#1f2328");
