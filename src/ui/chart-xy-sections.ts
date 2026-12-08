/**
 * The Chart page's settings name the two axes (owner's pick A, 2026-12-08): an X axis box (green)
 * and a Y axis box (purple), each holding everything that shapes its axis: the field, how it is
 * sorted or rolled up, its range and ticks, and its labels' angle.
 *
 * Which field goes in which box follows how the chart is drawn: a bar or line puts its category or
 * date across the bottom and its value up the side; a dot plot or a 100% bar lies on its side, so
 * the two swap; a box plot's groups run along the bottom. Charts without axes (a map, a treemap, a
 * KPI) keep the same two boxes plain, without the axis names or colours.
 */
import type { ChartCard } from "./chart-card.js";
import { axesParts } from "./chart-axes-settings.js";
import { el } from "./dom.js";

interface Sections {
  x: HTMLElement;
  y: HTMLElement;
  xBody: HTMLElement;
  yBody: HTMLElement;
}

const sections = new WeakMap<ChartCard, Sections>();

/** Charts drawn with an X axis across the bottom and a Y axis up the side. */
const AXIS_KINDS: ReadonlySet<string> = new Set([
  "histogram", "line", "bar", "barplot", "scatter", "density", "box", "heatmap", "bubble", "dotplot", "stacked100", "waterfall", "pivotHeatmap",
]);
/** Charts lying on their side: the categories run up the Y axis. */
const SIDEWAYS: ReadonlySet<string> = new Set(["dotplot", "stacked100"]);
/** Charts whose X and Y are two picked fields. */
const TWO_FIELDS: ReadonlySet<string> = new Set(["scatter", "density", "bubble", "heatmap", "map"]);

function section(axis: "x" | "y"): { root: HTMLElement; body: HTMLElement } {
  const name = axis === "x" ? "X axis" : "Y axis";
  const where = axis === "x" ? "across the bottom" : "up the side";
  const body = el("div", { class: "chart-xy-body" });
  const root = el("section", { class: `chart-xy chart-xy-${axis}`, "aria-label": name }, [
    el("div", { class: "chart-xy-head" }, [
      el("span", { class: "chart-xy-badge", "aria-hidden": "true" }, [axis === "x" ? "X" : "Y"]),
      el("span", { class: "chart-xy-name" }, [name]),
      el("small", { class: "chart-xy-where" }, [`· ${where}`]),
    ]),
    body,
  ]);
  return { root, body };
}

/** Puts the two boxes where the fields were, above the rest of the settings. */
export function buildXYSections(card: ChartCard): void {
  const x = section("x");
  const y = section("y");
  const anchor = card.axesPanel.parentElement;
  if (anchor === null) return;
  anchor.before(x.root, y.root);
  card.axesPanel.querySelector(".chart-axes-label")?.remove();
  sections.set(card, { x: x.root, y: y.root, xBody: x.body, yBody: y.body });
  syncXYSections(card);
}

/** Moves each field into the box of the axis it is drawn on. Runs on every change of chart type and after each draw. */
export function syncXYSections(card: ChartCard): void {
  const s = sections.get(card);
  if (s === undefined) return;
  const kind = card.config.kind;
  const plain = !AXIS_KINDS.has(kind);
  for (const box of [s.x, s.y]) box.classList.toggle("plain", plain);
  const sideways = SIDEWAYS.has(kind);
  let xFields: HTMLElement[];
  let yFields: HTMLElement[];
  if (TWO_FIELDS.has(kind)) {
    xFields = [card.xWrap];
    yFields = [card.yWrap];
  } else if (kind === "box") {
    // A box plot's groups run along the bottom, its values up the side.
    xFields = [card.yWrap, card.primaryWrap];
    yFields = [card.xWrap];
  } else {
    const across = [card.primaryWrap, card.valueGrainWrap, card.sortWrap];
    const up = [card.valueWrap, card.valueAggWrap, card.extraValuesWrap];
    xFields = sideways ? up : across;
    yFields = sideways ? across : up;
  }
  const parts = axesParts(card);
  const place = (body: HTMLElement, fields: HTMLElement[], row: HTMLElement | undefined): void => {
    const wanted = row === undefined ? fields : [...fields, row];
    wanted.forEach((node, index) => {
      if (body.children[index] !== node) body.insertBefore(node, body.children[index] ?? null);
    });
  };
  // Fields that belonged to the other axis for the last type go back first, so none is left behind.
  for (const node of [card.primaryWrap, card.xWrap, card.yWrap, card.valueWrap, card.valueAggWrap, card.extraValuesWrap, card.valueGrainWrap, card.sortWrap]) {
    if (!xFields.includes(node) && !yFields.includes(node) && (node.parentElement === s.xBody || node.parentElement === s.yBody)) card.axesPanel.append(node);
  }
  // The range and label rows are for the axis as drawn, whichever field lies along it.
  place(s.xBody, xFields, parts?.xRow);
  place(s.yBody, yFields, parts?.yRow);
  if (parts !== undefined && parts.foot.parentElement !== s.y) s.y.after(parts.foot);
  // A box with nothing in view (every field hidden for this chart type) is not shown at all.
  for (const [box, body] of [[s.x, s.xBody], [s.y, s.yBody]] as const) {
    const shown = Array.from(body.children).some((child) => !child.classList.contains("hidden"));
    box.classList.toggle("hidden", !shown);
  }
}
