/**
 * Field sketches: a 24×12 picture on each field in the chart builder of what that field looks like,
 * drawn from the profile the import already made (never a row read, never a worker call). A number
 * shows its histogram, a date its rows over time as a filled line, a category its biggest values as
 * falling bars. An ID-like field, or one with nothing profiled, gets none rather than a made-up shape.
 *
 * Only classes and SVG geometry attributes are set (the site's CSP refuses inline styles); the
 * colour and the hover wave live in styles.css.
 */
import type { RecRole } from "./chart-recommender.js";
import type { ColumnMeta } from "../worker/protocol.js";

const SVG = "http://www.w3.org/2000/svg";
const W = 24;
const H = 12;
const BARS = 8;
const TOP_CATEGORIES = 6;

/** Heights 0–1 for a sketch, or null when the field has nothing honest to draw. */
export function sketchHeights(meta: Pick<ColumnMeta, "histogram" | "categories" | "groups">, role: RecRole): { shape: "bars" | "area"; heights: number[] } | null {
  if (role === "id") return null;
  const bins = meta.histogram?.bins ?? [];
  if ((role === "measure" || role === "time") && bins.length > 0) {
    const count = role === "time" ? Math.min(bins.length, 16) : Math.min(bins.length, BARS);
    const per = bins.length / count;
    const sums: number[] = [];
    for (let i = 0; i < count; i++) {
      let sum = 0;
      for (let b = Math.floor(i * per); b < Math.floor((i + 1) * per); b++) sum += bins[b] ?? 0;
      sums.push(sum);
    }
    const max = Math.max(...sums);
    if (!(max > 0)) return null;
    return { shape: role === "time" ? "area" : "bars", heights: sums.map((sum) => sum / max) };
  }
  const counts = (meta.categories ?? meta.groups)?.counts ?? [];
  if (counts.length === 0) return null;
  const top = [...counts].sort((a, b) => b - a).slice(0, TOP_CATEGORIES);
  const max = top[0] ?? 0;
  if (!(max > 0)) return null;
  return { shape: "bars", heights: top.map((count) => count / max) };
}

const cache = new WeakMap<ColumnMeta, SVGSVGElement | null>();

function node<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
  return element;
}

/** The sketch for a field, or null. Built once per profile and copied after that. */
export function fieldSketch(meta: ColumnMeta, role: RecRole): SVGSVGElement | null {
  if (!cache.has(meta)) cache.set(meta, buildSketch(meta, role));
  const built = cache.get(meta) ?? null;
  return built === null ? null : (built.cloneNode(true) as SVGSVGElement);
}

function buildSketch(meta: ColumnMeta, role: RecRole): SVGSVGElement | null {
  const sketch = sketchHeights(meta, role);
  if (sketch === null) return null;
  const svg = node("svg", { class: `chart-add-sketch sketch-${sketch.shape}`, viewBox: `0 0 ${W} ${H}`, width: String(W), height: String(H), "aria-hidden": "true", focusable: "false" });
  // A sliver for any value that is there at all, so a small bar never reads as none.
  const tall = (h: number): number => (h > 0 ? Math.max(1, h * H) : 0);
  if (sketch.shape === "area") {
    const step = W / Math.max(1, sketch.heights.length - 1);
    const points = sketch.heights.map((h, i) => `${(i * step).toFixed(2)},${(H - tall(h)).toFixed(2)}`);
    svg.append(
      node("path", { class: "sketch-fill", d: `M0,${H} L${points.join(" L")} L${W},${H} Z` }),
      node("path", { class: "sketch-line", d: `M${points.join(" L")}` }),
    );
    return svg;
  }
  const slot = W / sketch.heights.length;
  sketch.heights.forEach((h, i) => {
    const height = tall(h);
    svg.append(node("rect", { class: "sketch-bar", x: (i * slot + 0.5).toFixed(2), y: (H - height).toFixed(2), width: Math.max(1, slot - 1).toFixed(2), height: height.toFixed(2) }));
  });
  return svg;
}
