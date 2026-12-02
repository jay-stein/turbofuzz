/**
 * Markers on a line chart: a shape at each point, its size, and filled or outline only. One place
 * for the setting's defaults and the drawing, used by every kind of line (over dates, rows over
 * dates split by a group, and a Line of numbers or categories).
 */
import { addMarkerPath, type ChartCardConfig, type MarkerShape } from "./chart-card-types.js";

export const MARKER_SIZE_DEFAULT = 3;
export const MARKER_SIZE_MIN = 1;
export const MARKER_SIZE_MAX = 12;

export interface LineMarkerStyle {
  shape: MarkerShape;
  /** Radius in CSS pixels, before the chart's own scale. */
  size: number;
  fill: boolean;
}

/** The markers a line draws, or null for none. `auto` is whether this line has them when the person has not said. */
export function lineMarkerStyle(config: Pick<ChartCardConfig, "lineMarkers" | "markerShape" | "markerSize" | "markerFill">, auto = false): LineMarkerStyle | null {
  if (!(config.lineMarkers ?? auto)) return null;
  const size = config.markerSize;
  return {
    shape: config.markerShape ?? "circle",
    size: size === undefined || !Number.isFinite(size) ? MARKER_SIZE_DEFAULT : Math.min(MARKER_SIZE_MAX, Math.max(MARKER_SIZE_MIN, size)),
    fill: config.markerFill !== false,
  };
}

/** Draws one line's markers in its colour; an outline-only marker keeps the line's stroke width readable. */
export function drawLineMarkers(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], color: string, style: LineMarkerStyle, ui: number): void {
  if (points.length === 0) return;
  const r = style.size * ui;
  ctx.save();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, 1.5 * ui);
  ctx.beginPath();
  for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    addMarkerPath(ctx, style.shape, x, y, r);
  }
  if (style.fill) ctx.fill();
  else ctx.stroke();
  ctx.restore();
}
