import type { ChartCard } from "./chart-card.js";
import type { Frame } from "./chart-card-types.js";

/** Each line's name at its right-hand end: a line chart, when switched on in Format; not in small multiples, whose panels name themselves. */
export const lineLabelsOn = (card: ChartCard): boolean => card.config.lineLabels === true && card.config.kind === "line" && card.panelUi === null;

/** Room kept right of the plot for the names, in ui units; a longer name is shortened to fit. */
export const LINE_LABEL_ROOM = 100;

/** A line's name at its last point: where it ends on the value axis, in canvas pixels. */
export interface LineEnd {
  label: string;
  color: string;
  y: number;
}

/**
 * Each line's name right of the plot, level with where it ends. Names that would overlap are
 * spread apart, keeping their order; one too long for the room is shortened with an ellipsis.
 */
export function drawLineEndLabels(card: ChartCard, ctx: CanvasRenderingContext2D, frame: Frame, ends: readonly LineEnd[]): void {
  const ui = frame.ui;
  const gap = 13 * ui;
  const top = frame.top + 5 * ui;
  const bottom = frame.top + frame.plotH - 2 * ui;
  const sorted = ends.filter((end) => Number.isFinite(end.y)).map((end) => ({ ...end })).sort((a, b) => a.y - b.y);
  if (sorted.length === 0) return;
  // Down from the top, then back up from the bottom: each name at least a line from the next.
  let previous = -Infinity;
  for (const end of sorted) {
    end.y = Math.max(end.y, previous + gap, top);
    previous = end.y;
  }
  let next = Infinity;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const end = sorted[i]!;
    end.y = Math.min(end.y, next - gap, bottom);
    next = end.y;
  }
  ctx.save();
  card.font(ctx, ui, 10, "600");
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const x = frame.left + frame.plotW + 6 * ui;
  const room = Math.max(10 * ui, frame.right - 8 * ui);
  for (const end of sorted) {
    ctx.fillStyle = end.color;
    ctx.fillText(card.fit(ctx, end.label, room), x, end.y);
  }
  ctx.restore();
}
