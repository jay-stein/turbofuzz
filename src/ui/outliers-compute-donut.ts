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

export function renderComputeDonut(
  method: OutlierMethod,
  mode: OutlierMode,
  progress: OutlierProgress | null,
): HTMLElement {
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
