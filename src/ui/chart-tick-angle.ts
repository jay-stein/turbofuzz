/**
 * The angle of each axis's tick labels. The person picks Auto, 0°, 45°, 90° or any angle of their
 * own (chart-axes-settings.ts); it is kept in `config.axes.xAngle` / `yAngle`, unset being Auto.
 *
 * Auto keeps X labels level until they would clash (skipped or cut short), then tilts them 45°.
 * Whether they clash depends on the plot's width and the labels, never on the room below the plot,
 * so `drawChart` settles it in at most one extra draw. Auto leaves Y labels level.
 *
 * Drawing code places a label with `xTickText` / `yTickText` at the spot a level label goes; a
 * tilted one hangs from its tick instead, ending there, as in a spreadsheet's angled labels.
 */
import type { ChartCard } from "./chart-card.js";
import type { Frame } from "./chart-card-types.js";

/** How far a tilted X label may run, before ui scale: the room below the plot grows to fit it. */
export const TILT_RUN = 110;
/** The tilt Auto uses when level labels clash. */
export const AUTO_TILT = 45;

interface AutoState {
  /** Auto tilted the X labels in this draw. */
  tilt: boolean;
  /** Level X labels would clash in this draw. */
  clash: boolean;
}

const auto = new WeakMap<ChartCard, AutoState>();

function state(card: ChartCard): AutoState {
  let found = auto.get(card);
  if (found === undefined) {
    found = { tilt: false, clash: false };
    auto.set(card, found);
  }
  return found;
}

/** A set angle, kept to 0–90°; null for Auto. */
export function cleanAngle(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round(Math.min(90, Math.max(0, value)));
}

/** The angle the person set on this axis, or null for Auto. */
export function userAngle(card: ChartCard, axis: "x" | "y"): number | null {
  const axes = card.config.axes;
  return cleanAngle(axis === "x" ? axes?.xAngle : axes?.yAngle);
}

/** The X labels' angle in this draw, in degrees. */
export function xAngle(card: ChartCard): number {
  return userAngle(card, "x") ?? (state(card).tilt ? AUTO_TILT : 0);
}

/** The Y labels' angle in this draw, in degrees. */
export function yAngle(card: ChartCard): number {
  return userAngle(card, "y") ?? 0;
}

/** Extra room below the plot for this draw's X labels. */
export function xLabelRoom(card: ChartCard, ui: number): number {
  const angle = xAngle(card);
  return angle <= 0 ? 0 : TILT_RUN * Math.sin((angle * Math.PI) / 180) * ui;
}

/** The longest a tilted X label may be, so it stays inside the room below the plot. */
export function xLabelRun(card: ChartCard, ui: number): number {
  const angle = xAngle(card);
  return (TILT_RUN * ui) / Math.max(Math.sin((angle * Math.PI) / 180), 0.5) - 4 * ui;
}

/**
 * A slotted axis's labels (one per bar or period): every how many slots to label, and how wide each
 * label may be. Level labels keep to their slots; tilted ones need only a line's height between them.
 * Records whether level labels would clash, for Auto.
 */
export function slotLabels(
  card: ChartCard,
  ctx: CanvasRenderingContext2D,
  ui: number,
  slot: number,
  labels: readonly string[],
  levelStep: number,
): { step: number; width: number } {
  const levelWidth = Math.max(16, slot * levelStep - 4 * ui);
  if (levelStep > 1 || labels.some((label) => ctx.measureText(label).width > levelWidth)) noteXClash(card);
  const angle = xAngle(card);
  if (angle <= 0) return { step: levelStep, width: levelWidth };
  const line = 13 * ui;
  const sin = Math.sin((angle * Math.PI) / 180);
  return { step: Math.max(1, Math.ceil(line / sin / Math.max(1, slot))), width: xLabelRun(card, ui) };
}

/** Level X labels would clash in this draw. */
export function noteXClash(card: ChartCard): void {
  if (card.panelUi === null) state(card).clash = true;
}

/** Called before a draw: forget the last draw's clashes. */
export function startDraw(card: ChartCard): void {
  if (card.panelUi === null) state(card).clash = false;
}

/** Called after a draw: true when Auto now wants the other tilt, so the chart is drawn once more. */
export function autoTiltChanged(card: ChartCard): boolean {
  if (card.panelUi !== null || userAngle(card, "x") !== null) return false;
  const s = state(card);
  if (s.tilt === s.clash) return false;
  s.tilt = s.clash;
  return true;
}

/**
 * One X tick label. Level, it is drawn at (levelX, the usual line) with the caller's alignment;
 * tilted, it hangs from tickX, its end at the tick.
 */
export function xTickText(card: ChartCard, ctx: CanvasRenderingContext2D, frame: Frame, text: string, tickX: number, levelX = tickX, levelY = frame.top + frame.plotH + 16 * frame.ui): void {
  const angle = xAngle(card);
  if (angle <= 0) {
    ctx.fillText(text, levelX, levelY);
    return;
  }
  ctx.save();
  ctx.translate(tickX, frame.top + frame.plotH + 7 * frame.ui);
  ctx.rotate((-angle * Math.PI) / 180);
  ctx.textAlign = "right";
  ctx.textBaseline = angle >= 90 ? "middle" : "top";
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** One Y tick label beside the tick at y: level, right-aligned as usual; tilted, centred on the tick. */
export function yTickText(card: ChartCard, ctx: CanvasRenderingContext2D, frame: Frame, text: string, y: number): void {
  const angle = yAngle(card);
  const x = frame.left - 6 * frame.ui;
  if (angle <= 0) {
    ctx.fillText(text, x, y + 3 * frame.ui);
    return;
  }
  const half = ctx.measureText(text).width / 2;
  const radians = (angle * Math.PI) / 180;
  ctx.save();
  ctx.translate(x - half * Math.cos(radians) - 5 * frame.ui * Math.sin(radians), y);
  ctx.rotate(-radians);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
