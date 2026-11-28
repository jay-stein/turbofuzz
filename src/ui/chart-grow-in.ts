/**
 * Grow-in: the first time a new chart has data to show, its marks come up out of the baseline
 * in a quarter of a second: bars rise, lines draw left to right, everything else fades in.
 *
 * It is a reveal of the finished drawing, never a different one: the chart is drawn in full (hit
 * regions, legend, notes, everything) before the first frame, and each frame only uncovers more
 * of that same image, so no value is ever shown wrong and nothing waits on the motion. It plays
 * once per chart (a new card, another chart type, other fields); filters, resizes, theme
 * changes and the redraws a linked Pivot View sends paint at once. A redraw while it plays
 * swaps in the new drawing and carries on from where the reveal had got to. Reduced motion
 * (and exports, which draw on their own canvas) never see it.
 */
import type { ChartCardConfig, Frame } from "./chart-card-types.js";
import type { RefAxis } from "./chart-ref-lines.js";

export const GROW_MS = 260;

export type GrowMode = "up" | "right" | "fade";

/** What a card hands the grow-in: the canvas it painted and what that paint drew. */
export interface GrowSubject {
  canvas: HTMLCanvasElement;
  config: ChartCardConfig;
  lastFrame: Frame | null;
  refAxis: RefAxis | null;
  /** True when this paint drew marks (not a "Loading…" or "No rows" message). */
  drewData: boolean;
  /** True for a chart that steps through time frames: it has its own motion. */
  animated: boolean;
}

interface GrowState {
  key: string;
  start: number;
  raf: number | null;
  snapshot: HTMLCanvasElement | null;
}

const states = new WeakMap<HTMLCanvasElement, GrowState>();

const BAR_KINDS: ReadonlySet<string> = new Set(["histogram", "bar", "barplot", "waterfall", "stacked100"]);
const LINE_KINDS: ReadonlySet<string> = new Set(["line", "slopegraph"]);
/** Kinds that never grow: one number, or a map whose tiles and pan are its own thing. */
const STILL_KINDS: ReadonlySet<string> = new Set(["kpi", "map"]);

/** The fields that make a chart a different chart; filters and styling are left out on purpose. */
export function growKey(config: ChartCardConfig): string {
  return [
    config.kind,
    config.source,
    config.column,
    config.x,
    config.y,
    config.groupColumn,
    config.valueColumn ?? -1,
    config.viewAxis ?? -1,
    config.viewSeries ?? -1,
    config.viewMeasure ?? -1,
  ].join("|");
}

/** How a kind's marks come in: bars from the baseline, lines from the left, the rest fade. */
export function growMode(kind: ChartCardConfig["kind"], refAxis: RefAxis | null): GrowMode | null {
  if (STILL_KINDS.has(kind)) return null;
  // Bars lying on their side grow from their own left edge, to the right of the category names.
  if (refAxis !== null && refAxis.y.across === false && BAR_KINDS.has(kind)) return "right";
  if (BAR_KINDS.has(kind)) return "up";
  if (LINE_KINDS.has(kind)) return "right";
  return "fade";
}

function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** The plot box the reveal uncovers, in CSS pixels, and where it starts from. */
function plotBox(subject: GrowSubject, mode: GrowMode): { x: number; y: number; w: number; h: number } | null {
  const frame = subject.lastFrame;
  if (frame === null || frame.plotW <= 0 || frame.plotH <= 0) return null;
  if (mode === "right" && subject.refAxis !== null && subject.refAxis.y.across === false) {
    const ref = subject.refAxis;
    // Value labels can sit just past the longest bar: take the rest of the plot's width too.
    return { x: ref.left, y: frame.top, w: frame.left + frame.plotW - ref.left + frame.right, h: frame.plotH };
  }
  // A little room above the plot for value labels over the tallest bar, and below for the axis line.
  const pad = 2 * frame.ui;
  const top = Math.max(0, frame.top - 8 * frame.ui);
  return { x: frame.left - pad, y: top, w: frame.plotW + 2 * pad, h: frame.top + frame.plotH - top + pad };
}

function paint(subject: GrowSubject, state: GrowState, mode: GrowMode, progress: number): void {
  const snapshot = state.snapshot;
  const ctx = subject.canvas.getContext("2d");
  const box = plotBox(subject, mode);
  if (snapshot === null || ctx === null || box === null) return;
  const scale = subject.canvas.width / Math.max(1, subject.canvas.clientWidth || Number.parseFloat(subject.canvas.style.width) || 1);
  const x = box.x * scale;
  const y = box.y * scale;
  const w = box.w * scale;
  const h = box.h * scale;
  const shown = easeOut(progress);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, subject.canvas.width, subject.canvas.height);
  ctx.drawImage(snapshot, 0, 0);
  if (mode === "up") {
    ctx.clearRect(x, y, w, h * (1 - shown));
  } else if (mode === "right") {
    ctx.clearRect(x + w * shown, y, w * (1 - shown), h);
  } else {
    ctx.clearRect(x, y, w, h);
    ctx.globalAlpha = shown;
    ctx.drawImage(snapshot, x, y, w, h, x, y, w, h);
  }
  ctx.restore();
}

function stop(state: GrowState): void {
  if (state.raf !== null) cancelAnimationFrame(state.raf);
  state.raf = null;
  state.snapshot = null;
}

/**
 * Called at the end of every on-screen paint. Starts the reveal on a new chart's first paint with
 * data, keeps a running reveal going over a fresh paint, and otherwise does nothing.
 */
export function afterPaint(subject: GrowSubject): void {
  const key = growKey(subject.config);
  let state = states.get(subject.canvas);
  if (!subject.drewData) {
    // A message ("Loading…") between two paints with data does not count as the chart having shown.
    if (state !== undefined && state.raf !== null) stop(state);
    return;
  }
  const mode = growMode(subject.config.kind, subject.refAxis);
  if (state === undefined) {
    state = { key: "", start: 0, raf: null, snapshot: null };
    states.set(subject.canvas, state);
  }
  const fresh = state.key !== key;
  state.key = key;
  const running = state.raf !== null;
  if (!fresh && !running) return;
  if (mode === null || subject.animated || reducedMotion() || typeof requestAnimationFrame !== "function") {
    stop(state);
    return;
  }
  if (fresh) state.start = now();
  if (now() - state.start >= GROW_MS) {
    stop(state);
    return;
  }
  const snapshot = document.createElement("canvas");
  snapshot.width = subject.canvas.width;
  snapshot.height = subject.canvas.height;
  const snapCtx = snapshot.getContext("2d");
  if (snapCtx === null) {
    stop(state);
    return;
  }
  snapCtx.drawImage(subject.canvas, 0, 0);
  state.snapshot = snapshot;
  const active = state;
  paint(subject, active, mode, (now() - active.start) / GROW_MS);
  if (active.raf !== null) cancelAnimationFrame(active.raf);
  const step = (): void => {
    const progress = (now() - active.start) / GROW_MS;
    if (progress >= 1 || active.snapshot === null) {
      // The last frame is the drawing itself, exactly as painted.
      if (active.snapshot !== null) paint(subject, active, mode, 1);
      active.raf = null;
      active.snapshot = null;
      return;
    }
    paint(subject, active, mode, progress);
    active.raf = requestAnimationFrame(step);
  };
  active.raf = requestAnimationFrame(step);
}

/** A card going away stops its reveal. */
export function cancelGrow(canvas: HTMLCanvasElement): void {
  const state = states.get(canvas);
  if (state !== undefined) stop(state);
}
