/**
 * The Outliers chart's own controls, so the chart is the centre of the page: which method draws
 * it, what share of rows to flag, and (Isolation Forest) how many trees, with a plain verdict on
 * whether more trees are worth the wait for this data. Switching shows what changed: rows newly
 * flagged and rows no longer flagged, on the chart and in words.
 */
import type { OutlierAnalysisMessage, OutlierMethod } from "../worker/protocol.js";
import { el } from "./dom.js";

export const FLAG_LEVELS: readonly { value: number; label: string }[] = [
  { value: 0.005, label: "Top 0.5%" },
  { value: 0.01, label: "Top 1%" },
  { value: 0.02, label: "Top 2%" },
  { value: 0.05, label: "Top 5%" },
];

/** 100 is the standard forest (Liu et al.); the others are for when the check says it helps. */
export const TREE_CHOICES: readonly number[] = [100, 200, 500];

const METHOD_HELP: Record<OutlierMethod, string> = {
  isolationForest: "Rows that are easy to cut off from the rest: extreme on one or more columns.",
  pca: "Rows that break how the columns usually move together.",
  lof: "Rows unlike their nearest neighbours, even if not extreme overall.",
};

/** Dataset row ids the result flags. */
export function flaggedRows(result: OutlierAnalysisMessage): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < result.scores.length; i++) {
    if ((result.scores[i] ?? Number.NEGATIVE_INFINITY) >= result.threshold) out.add(result.rowIndices[i] ?? 0);
  }
  return out;
}

/** "vs PCA at Top 1%: 40 the same, 10 newly flagged, 8 no longer flagged." */
export function describeChange(previous: { label: string; rows: Set<number> }, current: Set<number>): string {
  let same = 0;
  for (const row of current) if (previous.rows.has(row)) same++;
  const added = current.size - same;
  const dropped = previous.rows.size - same;
  if (added === 0 && dropped === 0) return `Same rows as ${previous.label}.`;
  return `Compared with ${previous.label}: ${same.toLocaleString()} the same, ${added.toLocaleString()} newly flagged, ${dropped.toLocaleString()} no longer flagged.`;
}

/** On the landscape: an amber ring round a newly flagged dot, a hollow red ring where a flag went. */
export function drawChangeMarks(
  ctx: CanvasRenderingContext2D,
  points: readonly { x: number; y: number; row: number; flagged: boolean }[],
  previous: Set<number> | undefined,
): void {
  if (previous === undefined) return;
  ctx.lineWidth = 1.6;
  for (const point of points) {
    const before = previous.has(point.row);
    if (point.flagged === before) continue;
    ctx.strokeStyle = point.flagged ? "#f59e0b" : "#dc2626";
    ctx.beginPath();
    ctx.arc(point.x, point.y, point.flagged ? 6.5 : 3.6, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function segmented(
  label: string,
  options: readonly { value: string; text: string; title?: string; note?: string }[],
  current: string,
  disabled: boolean,
  onPick: (value: string) => void,
): HTMLElement {
  const group = el("div", { class: "outliers-seg", role: "group", "aria-label": label }, [
    el("span", { class: "outliers-seg-label" }, [label]),
  ]);
  for (const option of options) {
    const button = el(
      "button",
      { class: "outliers-seg-btn", type: "button", "aria-pressed": String(option.value === current), ...(option.title ? { title: option.title } : {}) },
      [option.text, ...(option.note ? [el("span", { class: "outliers-seg-note" }, [option.note])] : [])],
    ) as HTMLButtonElement;
    button.disabled = disabled;
    button.addEventListener("click", () => {
      if (option.value !== current) onPick(option.value);
    });
    group.append(button);
  }
  return group;
}

export interface ChartControls {
  method: OutlierMethod;
  contamination: number;
  trees: number;
  labels: Record<OutlierMethod, string>;
  /** Flagged count of each method's result at the current settings, when it has run. */
  flaggedCount(method: OutlierMethod): number | null;
  running: boolean;
  onMethod(method: OutlierMethod): void;
  onLevel(contamination: number): void;
  onTrees(trees: number): void;
}

export function buildChartControls(controls: ChartControls): HTMLElement {
  const methods = (Object.keys(controls.labels) as OutlierMethod[]).map((method) => {
    const count = controls.flaggedCount(method);
    return { value: method, text: controls.labels[method], title: METHOD_HELP[method], note: count === null ? undefined : count.toLocaleString() };
  });
  const bar = el("div", { class: "outliers-chart-controls" }, [
    segmented("Method", methods, controls.method, controls.running, (value) => controls.onMethod(value as OutlierMethod)),
    segmented(
      "Flag",
      FLAG_LEVELS.map((level) => ({ value: String(level.value), text: level.label, title: `Flag the ${level.label.toLowerCase()} most unusual rows` })),
      String(controls.contamination),
      controls.running,
      (value) => controls.onLevel(Number(value)),
    ),
  ]);
  if (controls.method === "isolationForest") {
    bar.append(
      segmented(
        "Trees",
        TREE_CHOICES.map((trees) => ({ value: String(trees), text: trees === 100 ? "100 (standard)" : String(trees) })),
        String(controls.trees),
        controls.running,
        (value) => controls.onTrees(Number(value)),
      ),
    );
  }
  bar.append(el("p", { class: "outliers-method-help" }, [METHOD_HELP[controls.method]]));
  return bar;
}

/**
 * Would more trees help here? The run split its forest in two and compared what each half flags:
 * rows flagged by only one half are the ones more trees would settle. Said with the evidence, the
 * column count and the wait, so the choice is an informed one.
 */
export function buildForestAdvice(result: OutlierAnalysisMessage, trees: number): HTMLElement | null {
  const check = result.forestCheck;
  if (result.method !== "isolationForest" || check === undefined) return null;
  const agreement = Math.round(check.halfAgreement * 100);
  const verdict =
    check.halfAgreement >= 0.95 ? "unlikely" : check.halfAgreement >= 0.85 ? "may" : "likely";
  const headline =
    verdict === "unlikely"
      ? `More trees are unlikely to change much for this data.`
      : verdict === "may"
        ? `More trees may settle a few borderline rows here.`
        : `More trees are likely to help here: the flags are not settled yet.`;
  const half = Math.floor(check.trees / 2);
  const reasons = [
    `Two halves of this forest (${half} trees each) agree on ${agreement}% of the rows they flag.${verdict === "unlikely" ? " More trees would mostly repeat what these already say." : " More trees average out that disagreement."}`,
    check.columns >= 10
      ? `${check.columns} columns: each split looks at one column, so with many columns more trees cover more of their combinations.`
      : `Only ${check.columns} columns: ${check.trees} trees already split on each of them many times.`,
    check.unsettled === 0
      ? "No row is flagged by one half and not the other: the line between flagged and not is clear."
      : `${check.unsettled.toLocaleString()} rows are flagged by one half only. These borderline rows are what more trees decide; the clear outliers stay flagged either way.`,
  ];
  const perTree = result.ms / Math.max(1, check.trees);
  const costs = TREE_CHOICES.filter((choice) => choice !== trees).map(
    (choice) => `${choice} trees ≈ ${formatSeconds(perTree * choice)}`,
  );
  // The verdict is the line people need; the reasoning behind it opens on request, so it does not stand between the
  // map and the ranked rows.
  return el("details", { class: `outliers-forest-advice ${verdict}` }, [
    el("summary", {}, [el("strong", {}, [headline]), " Why…"]),
    el("p", { class: "outliers-forest-why" }, [
      el("b", {}, ["What a bigger forest buys you: "]),
      "each tree is one random way of cutting the rows apart, and a row's score is its average over all the trees. With few trees, a row near the flag line can be flagged or not depending on which random cuts were drawn, so it may flip if you run again. More trees make that average steadier, so borderline rows stop flipping. They do not find new kinds of outlier: the same rows stand out, just more reliably. So it is worth the wait only when rows sit near the line, which the points below measure for this data.",
    ]),
    el("ul", {}, reasons.map((reason) => el("li", {}, [reason]))),
    el("span", { class: "outliers-forest-cost" }, [
      `This run: ${check.trees} trees in ${formatSeconds(result.ms)}. Trade-off: ${costs.join(", ")} (the wait grows with the trees; the scores get steadier, not different in kind).`,
    ]),
  ]);
}

/**
 * The span an outlier map shows on one axis: the 1st to 99th percentile with a fifth of that again on each side, or
 * the full span when nothing sits far beyond it. A handful of extreme rows then sit on the edge instead of setting
 * the scale for everyone.
 */
export function viewRange(values: readonly number[]): [number, number] {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (sorted.length === 0) return [0, 0];
  const at = (q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))]!;
  const min = sorted[0]!, max = sorted[sorted.length - 1]!;
  const lo = at(0.01), hi = at(0.99), margin = (hi - lo) * 0.2;
  const view: [number, number] = [Math.max(min, lo - margin), Math.min(max, hi + margin)];
  // Only zoom in when it buys something: the bulk of rows must use well under half of the full span.
  return view[1] - view[0] > 0 && (max - min) / (view[1] - view[0]) > 2 ? view : [min, max];
}

function formatSeconds(ms: number): string {
  return ms < 1000 ? "under a second" : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
}
