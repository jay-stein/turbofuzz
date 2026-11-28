/**
 * The Outliers page's "working" graphic: a donut that fills with the real work done
 * (Isolation Forest reports trees built, then rows scored) and a slow inner spin so the
 * page plainly looks alive. It fades in only after a moment, so a fast run never shows it,
 * and it never holds a result back.
 */
import type { OutlierProgress } from "../data/outliers.js";
import type { OutlierMethod, OutlierMode } from "../worker/protocol.js";
import { el } from "./dom.js";

const SVG = "http://www.w3.org/2000/svg";
const RADIUS = 20;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const WORK: Record<OutlierMethod, string> = {
  isolationForest: "Growing the forest",
  pca: "Finding how the columns move together",
  lof: "Comparing each row with its neighbours",
};

function circle(className: string): SVGCircleElement {
  const node = document.createElementNS(SVG, "circle");
  node.setAttribute("class", className);
  node.setAttribute("cx", "26");
  node.setAttribute("cy", "26");
  node.setAttribute("r", String(RADIUS));
  return node;
}

/** Trees drawn in the little forest: each stands for 1/16 of the real ones. */
const FOREST_TREES = 16;
const FOREST_W = 260;
const FOREST_H = 84;
const GROUND = 76;
/** The sun's path: across the sky above the tallest tree (48 high), left to right with the rows scored. */
const SUN_LEFT = 12;
const SUN_TOP = 9;

function svgNode<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "style") throw new Error("Set styles through node.style: the site's CSP blocks a style attribute.");
    node.setAttribute(key, String(value));
  }
  return node;
}

/**
 * Isolation Forest's waiting picture: a forest that grows a tree for each sixteenth of the trees
 * really built, then a sun that rises as the rows are scored. Sizes and shapes vary but are
 * fixed per slot, so the picture is the same every run.
 */
function renderForest(): SVGSVGElement {
  const svg = svgNode("svg", { viewBox: `0 0 ${FOREST_W} ${FOREST_H}`, class: "outliers-forest-svg", "aria-hidden": "true" });
  const sun = svgNode("circle", { class: "outliers-forest-sun", cx: SUN_LEFT, cy: SUN_TOP + 8, r: 7 });
  svg.append(sun, svgNode("line", { class: "outliers-forest-ground", x1: 0, y1: GROUND, x2: FOREST_W, y2: GROUND }));
  const step = FOREST_W / FOREST_TREES;
  for (let i = 0; i < FOREST_TREES; i++) {
    // A fixed scatter of heights and shapes: tall and short, pines and round trees.
    const height = 26 + ((i * 37) % 23);
    const x = step * i + step / 2 + (((i * 13) % 7) - 3);
    const shade = ["#15803d", "#16a34a", "#22c55e", "#166534"][(i * 5) % 4]!;
    const tree = svgNode("g", { class: "outliers-forest-tree" });
    // Through the CSSOM: the site's CSP (style-src 'self') blocks a style attribute, not this.
    tree.style.setProperty("--i", String(i));
    tree.append(svgNode("rect", { class: "outliers-forest-trunk", x: x - 1.5, y: GROUND - height * 0.3, width: 3, height: height * 0.3 }));
    if (i % 3 === 1) {
      tree.append(svgNode("circle", { cx: x, cy: GROUND - height * 0.62, r: height * 0.34, fill: shade }));
    } else {
      const w = height * 0.36;
      tree.append(
        svgNode("polygon", { fill: shade, points: `${x - w},${GROUND - height * 0.28} ${x + w},${GROUND - height * 0.28} ${x},${GROUND - height * 0.72}` }),
        svgNode("polygon", { fill: shade, points: `${x - w * 0.78},${GROUND - height * 0.55} ${x + w * 0.78},${GROUND - height * 0.55} ${x},${GROUND - height}` }),
      );
    }
    svg.append(tree);
  }
  return svg;
}

export function renderComputeDonut(
  method: OutlierMethod,
  mode: OutlierMode,
  progress: OutlierProgress | null,
): HTMLElement {
  if (method === "isolationForest") {
    const forest = el("span", { class: "outliers-donut outliers-forest", role: "status" }, [
      renderForest(),
      el("span", { class: "outliers-donut-copy" }, [
        el("strong", {}, ["Growing the forest"]),
        el("span", { class: "outliers-donut-step" }, ["Planting the first trees…"]),
        el("span", { class: "outliers-donut-pct" }, [""]),
      ]),
    ]);
    if (progress !== null) paintComputeDonut(forest, progress);
    return forest;
  }
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 52 52");
  svg.setAttribute("class", "outliers-donut-svg");
  svg.setAttribute("aria-hidden", "true");
  const fill = circle("outliers-donut-fill");
  fill.setAttribute("stroke-dasharray", `0 ${CIRCUMFERENCE}`);
  const spin = circle("outliers-donut-spin");
  spin.setAttribute("r", "24.5");
  svg.append(circle("outliers-donut-track"), fill, spin);
  const donut = el("span", { class: "outliers-donut", role: "status" }, [
    el("span", { class: "outliers-donut-ring" }, [svg, el("span", { class: "outliers-donut-pct" }, [""])]),
    el("span", { class: "outliers-donut-copy" }, [
      el("strong", {}, [mode === "deep" ? "Deep Isolation Forest" : WORK[method]]),
      el("span", { class: "outliers-donut-step" }, ["Working…"]),
    ]),
  ]);
  if (progress !== null) paintComputeDonut(donut, progress);
  return donut;
}

/** Moves the donut in place; no re-render, so it is cheap at any rate. */
export function paintComputeDonut(donut: Element, progress: OutlierProgress): void {
  // Measured on 300k rows: growing the trees is ~7–18% of the run, scoring every row the rest.
  const share = progress.total > 0 ? progress.done / progress.total : 0;
  const overall = progress.stage === "trees" ? share * 0.15 : 0.15 + share * 0.85;
  if (donut.classList.contains("outliers-forest")) paintForest(donut, progress.stage, overall);
  donut
    .querySelector(".outliers-donut-fill")
    ?.setAttribute("stroke-dasharray", `${overall * CIRCUMFERENCE} ${CIRCUMFERENCE}`);
  const pct = donut.querySelector(".outliers-donut-pct");
  if (pct !== null) pct.textContent = `${Math.round(overall * 100)}%`;
  const step = donut.querySelector(".outliers-donut-step");
  if (step !== null) {
    step.textContent =
      progress.stage === "trees"
        ? `Tree ${progress.done.toLocaleString()} of ${progress.total.toLocaleString()} built`
        : `${progress.done.toLocaleString()} of ${progress.total.toLocaleString()} rows scored`;
  }
}

/**
 * The forest grows with the whole run's real progress, not just the tree building (which takes
 * well under a second): tree i comes up out of the ground as the run passes its sixteenth, so a
 * four-second run grows the forest over four seconds. The sun crosses the sky over the same span.
 */
function paintForest(forest: Element, stage: OutlierProgress["stage"], overall: number): void {
  const grown = overall * FOREST_TREES;
  forest.querySelectorAll<SVGGElement>(".outliers-forest-tree").forEach((tree, i) => {
    const size = Math.max(0, Math.min(1, grown - i));
    tree.style.transform = `scale(${size})`;
    tree.classList.toggle("grown", size >= 1);
  });
  const sun = forest.querySelector(".outliers-forest-sun");
  sun?.setAttribute("cx", String(SUN_LEFT + overall * (FOREST_W - SUN_LEFT * 2)));
  sun?.setAttribute("cy", String(SUN_TOP + 8 - Math.sin(Math.PI * overall) * 8));
  sun?.classList.toggle("up", overall > 0);
  const heading = forest.querySelector(".outliers-donut-copy strong");
  if (heading !== null) heading.textContent = stage === "trees" ? "Growing the forest" : "Checking every row against the forest";
}
