/**
 * PNG and interactive web-page exports for the research pages' scatter maps (Clusters, Outliers).
 * The page draws its own picture; this turns it into a crisp PNG, or into the same offline web page
 * the Charts page makes, with hover details for every point.
 */
import { openChartHtmlDialog } from "./chart-html-export.js";
import type { HitRegion } from "./chart-hit-regions.js";
import { safeFileName } from "./chart-utils.js";
import { downloadHtml } from "./map-html-export.js";

export interface ScatterExportPoint {
  x: number;
  y: number;
  /** Hover lines: what the point is, then "Label: value" lines. */
  lines: string[];
  color: string;
}

export interface ScatterExport {
  datasetName: string;
  /** Short name for the file: "clusters", "outliers". */
  fileTag: string;
  title: string;
  subtitle: string;
  width: number;
  height: number;
  background: string;
  /** Draws the whole picture, background included, at width × height CSS pixels. */
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  /** Every point where `draw` put it, with its hover lines. */
  points: () => ScatterExportPoint[];
  details: string[];
}

function render(source: ScatterExport, scale: number): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(source.width * scale);
  canvas.height = Math.round(source.height * scale);
  const ctx = canvas.getContext("2d");
  if (ctx === null) return null;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = source.background;
  ctx.fillRect(0, 0, source.width, source.height);
  source.draw(ctx, source.width, source.height);
  return canvas;
}

/** A PNG at twice the drawn size, so it stays sharp on a slide. */
export function downloadScatterPng(source: ScatterExport): void {
  const canvas = render(source, 2);
  if (canvas === null || typeof canvas.toBlob !== "function") return;
  const name = `${safeFileName(source.datasetName)}-${source.fileTag}-${source.width * 2}x${source.height * 2}.png`;
  canvas.toBlob((blob) => {
    if (blob === null || typeof URL.createObjectURL !== "function") return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }, "image/png");
}

/** The interactive web page, after the Charts page's window for choosing the hover lines. */
export function openScatterHtml(source: ScatterExport): void {
  const canvas = render(source, 1);
  if (canvas === null) return;
  const regions: HitRegion[] = source.points().map((point) => ({
    x: point.x - 4,
    y: point.y - 4,
    w: 8,
    h: 8,
    lines: point.lines,
    actions: [],
    color: point.color,
    point: { x: point.x, y: point.y },
  }));
  const pinned = document.documentElement.getAttribute("data-theme");
  const theme = pinned === "light" || pinned === "dark" ? pinned : typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  openChartHtmlDialog(
    {
      title: source.title,
      subtitle: source.subtitle,
      width: source.width,
      height: source.height,
      image: canvas.toDataURL("image/png"),
      background: source.background,
      regions,
      details: source.details,
    },
    theme,
    (html) => downloadHtml(`${safeFileName(source.datasetName)}-${source.fileTag}.html`, html),
  );
}

/** A row of coloured dots and names under a picture. */
export function drawLegendRow(ctx: CanvasRenderingContext2D, items: readonly { label: string; color: string }[], x: number, y: number, maxWidth: number, textColor: string): void {
  ctx.font = "500 12px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  let at = x;
  for (const item of items) {
    const width = ctx.measureText(item.label).width + 26;
    if (at + width > x + maxWidth) break;
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.arc(at + 6, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = textColor;
    ctx.fillText(item.label, at + 16, y);
    at += width;
  }
  ctx.textBaseline = "alphabetic";
}
