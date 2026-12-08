/**
 * The Axes section of a chart's settings: each axis's range, where its ticks go, and on a date
 * axis how often a tick comes and how it reads. Only the controls this chart's axes can use show;
 * blank is automatic. Changes apply when a box is left or Enter is pressed, and Undo takes them back.
 */
import type { ChartCard } from "./chart-card.js";
import { el } from "./dom.js";
import { DATE_FORMAT_LABELS, axesSet, type ChartAxes, type DateTickFormat, type DateTickUnit } from "./chart-axes.js";
import { cleanAngle, userAngle } from "./chart-tick-angle.js";

/** An axis's label angle: Auto, three common angles, and a box for any other. */
interface AngleControl {
  root: HTMLElement;
  presets: HTMLButtonElement[];
  custom: HTMLInputElement;
}

interface AxesControls {
  root: HTMLElement;
  xAngle: AngleControl;
  yAngle: AngleControl;
  /** The reset button and the status line, under both axes. */
  foot: HTMLElement;
  /** Each axis's range and ticks: shown only for an axis of numbers or dates. */
  xScale: HTMLDetailsElement;
  yScale: HTMLDetailsElement;
  xRow: HTMLElement;
  yRow: HTMLElement;
  none: HTMLElement;
  xMin: HTMLInputElement;
  xMax: HTMLInputElement;
  xStep: HTMLInputElement;
  xEveryN: HTMLInputElement;
  xEveryUnit: HTMLSelectElement;
  xFormat: HTMLSelectElement;
  xNumberTicks: HTMLElement;
  xDateTicks: HTMLElement;
  yMin: HTMLInputElement;
  yMax: HTMLInputElement;
  yStep: HTMLInputElement;
  status: HTMLElement;
  /** Why the date ticks drawn differ from the ones asked for. */
  tickNote: HTMLElement;
  reset: HTMLButtonElement;
  /** Whether the X inputs are dates, as last drawn. */
  xDate: boolean;
}

const controls = new WeakMap<ChartCard, AxesControls>();

const UNITS: readonly [DateTickUnit | "auto", string][] = [
  ["auto", "Auto"],
  ["day", "days"],
  ["week", "weeks"],
  ["month", "months"],
  ["quarter", "quarters"],
  ["year", "years"],
];

function input(label: string, placeholder: string, type = "number"): HTMLInputElement {
  return el("input", { class: "text-input chart-axis-input", type, placeholder, "aria-label": label, title: label, step: "any" }) as HTMLInputElement;
}

function field(label: string, control: HTMLElement): HTMLElement {
  return el("label", { class: "chart-tag chart-axis-field" }, [el("span", { class: "chart-tag-label" }, [label]), control]);
}

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const ANGLES: readonly (number | null)[] = [null, 0, 45, 90];

/** Chart types whose tick labels take an angle (chart-tick-angle.ts). */
const ANGLE_KINDS: ReadonlySet<string> = new Set(["histogram", "line", "bar", "barplot", "scatter", "density", "box", "heatmap", "bubble"]);

/** Whether anything is set on the axes, label angles included. */
function anySet(axes: ChartAxes | undefined): boolean {
  return axesSet(axes) || cleanAngle(axes?.xAngle) !== null || cleanAngle(axes?.yAngle) !== null;
}

function angleControl(card: ChartCard, axis: "x" | "y"): AngleControl {
  const name = axis === "x" ? "X" : "Y";
  const presets = ANGLES.map((angle) =>
    el(
      "button",
      {
        class: "chart-angle-btn",
        type: "button",
        "data-angle": angle === null ? "auto" : String(angle),
        "aria-pressed": "false",
        title: angle === null ? (axis === "x" ? "Level, tilted 45° only when the labels would clash" : "Level") : `${name} axis labels at ${angle}°`,
      },
      [angle === null ? "Auto" : `${angle}°`],
    ) as HTMLButtonElement,
  );
  const custom = el("input", {
    class: "text-input chart-axis-input chart-angle-input",
    type: "number",
    min: "0",
    max: "90",
    step: "1",
    placeholder: "°",
    "aria-label": `${name} axis label angle in degrees`,
    title: "Any angle from 0° (level) to 90° (upright)",
  }) as HTMLInputElement;
  const set = (angle: number | null): void => {
    const next: ChartAxes = { ...(card.config.axes ?? {}) };
    if (axis === "x") next.xAngle = angle;
    else next.yAngle = angle;
    if (angle === null) delete next[axis === "x" ? "xAngle" : "yAngle"];
    card.config.axes = anySet(next) ? next : undefined;
    card.render();
  };
  presets.forEach((button, index) => button.addEventListener("click", () => set(ANGLES[index] ?? null)));
  custom.addEventListener("change", () => set(custom.value.trim() === "" ? null : cleanAngle(Number(custom.value))));
  const root = el("div", { class: "chart-tag chart-axis-field chart-angle", role: "group", "aria-label": `${name} axis label angle` }, [
    el("span", { class: "chart-tag-label" }, ["Labels"]),
    el("span", { class: "chart-angle-seg" }, presets),
    custom,
  ]);
  return { root, presets, custom };
}

/** An axis's range and ticks, folded under one line; it opens by itself while anything in it is set. */
function scaleFold(name: "X" | "Y"): HTMLDetailsElement {
  const fold = el("details", { class: "chart-axis-scale" }) as HTMLDetailsElement;
  fold.append(el("summary", { class: "chart-axis-scale-title", title: `Set the ${name} axis's range and where its ticks go` }, ["Range and ticks"]));
  return fold;
}

function syncAngle(control: AngleControl, angle: number | null): void {
  for (const button of control.presets) {
    const value = button.dataset.angle === "auto" ? null : Number(button.dataset.angle);
    button.setAttribute("aria-pressed", String(value === angle));
  }
  const text = angle === null ? "" : String(angle);
  if (document.activeElement !== control.custom && control.custom.value !== text) control.custom.value = text;
}

/** A box's value: a number, a date (as ms), blank (null), or undefined when it does not read. */
function readValue(box: HTMLInputElement, date: boolean): number | null | undefined {
  const text = box.value.trim();
  if (text === "") return null;
  if (date) {
    const ms = Date.parse(`${text}T00:00:00Z`);
    return Number.isFinite(ms) ? ms : undefined;
  }
  const value = Number(text.replace(/,/g, ""));
  return Number.isFinite(value) ? value : undefined;
}

export function buildAxesSettings(card: ChartCard): HTMLElement {
  const c: AxesControls = {
    root: el("div", { class: "chart-side-section chart-axes" }),
    xAngle: angleControl(card, "x"),
    yAngle: angleControl(card, "y"),
    foot: el("div", { class: "chart-axis-foot" }),
    xScale: scaleFold("X"),
    yScale: scaleFold("Y"),
    xRow: el("div", { class: "chart-axis-row" }),
    yRow: el("div", { class: "chart-axis-row" }),
    none: el("p", { class: "chart-axis-none hidden" }, ["This chart has no axes to set."]),
    xMin: input("X axis minimum", "auto"),
    xMax: input("X axis maximum", "auto"),
    xStep: input("A tick on the X axis every", "auto"),
    xEveryN: input("A tick on the X axis every this many", "1"),
    xEveryUnit: el("select", { class: "chart-axis-select", "aria-label": "X axis tick unit" }) as HTMLSelectElement,
    xFormat: el("select", { class: "chart-axis-select", "aria-label": "X axis date labels" }) as HTMLSelectElement,
    xNumberTicks: el("div", { class: "chart-axis-ticks" }),
    xDateTicks: el("div", { class: "chart-axis-ticks" }),
    yMin: input("Y axis minimum", "auto"),
    yMax: input("Y axis maximum", "auto"),
    yStep: input("A tick on the Y axis every", "auto"),
    status: el("span", { class: "chart-axis-status", role: "status" }),
    tickNote: el("p", { class: "chart-axis-note hidden", role: "note" }),
    reset: el("button", { class: "ghost small chart-axis-reset", type: "button", title: "Put every axis back to automatic" }, ["Reset axes"]) as HTMLButtonElement,
    xDate: false,
  };
  c.xEveryN.min = "1";
  c.xEveryN.step = "1";
  c.xEveryN.classList.add("chart-axis-every");
  for (const [value, label] of UNITS) c.xEveryUnit.append(el("option", { value }, [label]));
  for (const [value, label] of Object.entries(DATE_FORMAT_LABELS)) c.xFormat.append(el("option", { value }, [label]));
  c.xNumberTicks.append(field("Tick every", c.xStep));
  c.xDateTicks.append(
    el("div", { class: "chart-tag chart-axis-field", role: "group", "aria-label": "X axis tick interval" }, [el("span", { class: "chart-tag-label" }, ["Tick every"]), c.xEveryN, c.xEveryUnit]),
    field("Date format", c.xFormat),
  );
  c.xScale.append(el("div", { class: "chart-axis-range" }, [field("Min", c.xMin), field("Max", c.xMax)]), c.xNumberTicks, c.xDateTicks, c.tickNote);
  c.yScale.append(el("div", { class: "chart-axis-range" }, [field("Min", c.yMin), field("Max", c.yMax)]), el("div", { class: "chart-axis-ticks" }, [field("Tick every", c.yStep)]));
  // The label angle is in view; the range and ticks are one click away, as Refine and Format are.
  c.xRow.append(el("div", { class: "chart-axis-name" }, ["X axis"]), c.xAngle.root, c.xScale);
  c.yRow.append(el("div", { class: "chart-axis-name" }, ["Y axis"]), c.yAngle.root, c.yScale);
  c.foot.append(c.reset, c.status);
  c.root.append(c.xRow, c.yRow, c.none, c.foot);
  controls.set(card, c);

  const apply = (): void => {
    const next: ChartAxes = {};
    const problems: string[] = [];
    const read = (box: HTMLInputElement, date: boolean, name: string): number | null => {
      const value = readValue(box, date);
      if (value === undefined) {
        problems.push(`${name} is not a ${date ? "date" : "number"}`);
        return null;
      }
      return value;
    };
    const xMin = read(c.xMin, c.xDate, "X min");
    const xMax = read(c.xMax, c.xDate, "X max");
    const yMin = read(c.yMin, false, "Y min");
    const yMax = read(c.yMax, false, "Y max");
    const xStep = c.xDate ? null : read(c.xStep, false, "X tick");
    const yStep = read(c.yStep, false, "Y tick");
    if (xMin !== null && xMax !== null && !(xMax > xMin)) problems.push("X max must be after X min");
    if (yMin !== null && yMax !== null && !(yMax > yMin)) problems.push("Y max must be above Y min");
    if ((xStep !== null && xStep <= 0) || (yStep !== null && yStep <= 0)) problems.push("A tick step must be above 0");
    if (xMin !== null) next.xMin = xMin;
    if (xMax !== null) next.xMax = xMax;
    if (yMin !== null) next.yMin = yMin;
    if (yMax !== null) next.yMax = yMax;
    if (xStep !== null && xStep > 0) next.xStep = xStep;
    if (yStep !== null && yStep > 0) next.yStep = yStep;
    // Date settings stay as they were while the X axis shows numbers, and the other way round.
    const before = card.config.axes ?? {};
    if (c.xDate) {
      const unit = c.xEveryUnit.value as DateTickUnit | "auto";
      const n = Math.max(1, Math.floor(Number(c.xEveryN.value) || 1));
      if (unit !== "auto") next.xEvery = { unit, n };
      if (c.xFormat.value !== "auto") next.xFormat = c.xFormat.value as DateTickFormat;
      if (before.xStep !== undefined && before.xStep !== null) next.xStep = before.xStep;
    } else {
      if (before.xEvery !== undefined && before.xEvery !== null) next.xEvery = before.xEvery;
      if (before.xFormat !== undefined) next.xFormat = before.xFormat;
    }
    // The label angles have their own buttons: a range change keeps them.
    if (cleanAngle(before.xAngle) !== null) next.xAngle = before.xAngle;
    if (cleanAngle(before.yAngle) !== null) next.yAngle = before.yAngle;
    c.status.textContent = problems.join(" · ");
    if (problems.length > 0) {
      c.foot.classList.remove("hidden");
      return;
    }
    card.config.axes = anySet(next) ? next : undefined;
    card.refreshBins();
    card.render();
  };
  for (const box of [c.xMin, c.xMax, c.xStep, c.xEveryN, c.yMin, c.yMax, c.yStep]) box.addEventListener("change", apply);
  c.xEveryUnit.addEventListener("change", apply);
  c.xFormat.addEventListener("change", apply);
  c.reset.addEventListener("click", () => {
    c.status.textContent = "";
    card.config.axes = undefined;
    card.refreshBins();
    card.render();
  });
  return c.root;
}

/** Shows the controls this chart's axes take, filled from its settings. Runs after each draw. */
export function syncAxesSettings(card: ChartCard): void {
  const c = controls.get(card);
  if (c === undefined) return;
  const axes = card.config.axes ?? {};
  const kind = card.config.kind;
  const xColumn = kind === "scatter" || kind === "bubble" || kind === "density" ? card.config.x : card.config.column;
  const xType = card.meta(xColumn)?.type;
  const xShown = card.axisXKind !== null;
  c.xDate = card.axisXKind === "date" || (xShown && (xType === "date" || xType === "datetime"));
  // A chart of named categories has no range to set, but its labels can still be angled.
  const angled = ANGLE_KINDS.has(kind) && card.panelUi === null;
  c.xScale.classList.toggle("hidden", !xShown);
  c.yScale.classList.toggle("hidden", !card.axisYUsed);
  c.xAngle.root.classList.toggle("hidden", !angled);
  c.yAngle.root.classList.toggle("hidden", !angled);
  c.xRow.classList.toggle("hidden", !xShown && !angled);
  c.yRow.classList.toggle("hidden", !card.axisYUsed && !angled);
  c.none.classList.toggle("hidden", xShown || card.axisYUsed || angled);
  c.xNumberTicks.classList.toggle("hidden", c.xDate);
  c.xDateTicks.classList.toggle("hidden", !c.xDate);
  c.reset.disabled = !anySet(card.config.axes);
  // Reset shows once there is something to reset, or a box's value is refused.
  c.foot.classList.toggle("hidden", c.reset.disabled && c.status.textContent === "");
  // A range or tick that is set is never hidden behind a closed fold.
  const xSet = [axes.xMin, axes.xMax, axes.xStep].some((value) => typeof value === "number") || (axes.xEvery ?? null) !== null || (axes.xFormat ?? "auto") !== "auto";
  const ySet = [axes.yMin, axes.yMax, axes.yStep].some((value) => typeof value === "number");
  if (xSet) c.xScale.open = true;
  if (ySet) c.yScale.open = true;
  syncAngle(c.xAngle, userAngle(card, "x"));
  syncAngle(c.yAngle, userAngle(card, "y"));
  const type = c.xDate ? "date" : "number";
  for (const box of [c.xMin, c.xMax]) {
    if (box.type !== type) {
      box.type = type;
      box.placeholder = c.xDate ? "" : "auto";
    }
  }
  // A box being typed in keeps what is in it.
  const fill = (box: HTMLInputElement | HTMLSelectElement, value: string): void => {
    if (document.activeElement !== box && box.value !== value) box.value = value;
  };
  const show = (value: number | null | undefined, date: boolean): string =>
    typeof value === "number" && Number.isFinite(value) ? (date ? isoDay(value) : String(value)) : "";
  fill(c.xMin, show(axes.xMin, c.xDate));
  fill(c.xMax, show(axes.xMax, c.xDate));
  fill(c.xStep, show(axes.xStep, false));
  fill(c.yMin, show(axes.yMin, false));
  fill(c.yMax, show(axes.yMax, false));
  fill(c.yStep, show(axes.yStep, false));
  fill(c.xEveryUnit, axes.xEvery?.unit ?? "auto");
  fill(c.xEveryN, String(axes.xEvery?.n ?? 1));
  fill(c.xFormat, axes.xFormat ?? "auto");
  // A chart of periods can only tick on a period: units finer than it are offered greyed out.
  const finest = card.axisXGrain === null ? 0 : UNITS.findIndex(([unit]) => unit === card.axisXGrain);
  UNITS.forEach(([unit], index) => {
    const option = c.xEveryUnit.options[index];
    if (option === undefined) return;
    const tooFine = unit !== "auto" && index < finest;
    option.disabled = tooFine && option.value !== c.xEveryUnit.value;
    option.title = tooFine ? `This chart is by ${card.axisXGrain}: a tick cannot fall between them` : "";
  });
  const note = c.xDate ? card.axisXTickNote : "";
  c.tickNote.textContent = note;
  c.tickNote.classList.toggle("hidden", note === "");
}

/** The X and Y rows and the reset line, for the X and Y sections to hold (chart-xy-sections.ts). */
export function axesParts(card: ChartCard): { xRow: HTMLElement; yRow: HTMLElement; foot: HTMLElement } | undefined {
  const c = controls.get(card);
  return c === undefined ? undefined : { xRow: c.xRow, yRow: c.yRow, foot: c.foot };
}
