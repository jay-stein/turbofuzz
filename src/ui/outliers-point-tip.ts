/**
 * Explaining one outlier row in words: its reasons, its score, and the card shown when a dot on
 * the anomaly landscape is pointed at.
 */
import type { OutlierAnalysisMessage } from "../worker/protocol.js";
import { formatChartNumber, formatCount } from "./chart-utils.js";
import { el } from "./dom.js";

type Detail = OutlierAnalysisMessage["details"][number];
type Contribution = Detail["contributions"][number];

/** A row's reasons: the ranked top rows, or any other red dot on the landscape. */
export function findDetail(result: OutlierAnalysisMessage, row: number): Detail | undefined {
  return result.details.find((entry) => entry.row === row) ?? result.pointDetails.find((entry) => entry.row === row);
}

export function formatScore(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (value !== 0 && Math.abs(value) < 0.001) return value.toExponential(1);
  return value >= 100 ? formatCount(value) : value.toFixed(value >= 10 ? 1 : 3);
}

/**
 * Text with every mention of a column name in bold red, so the column behind an outlier stands
 * out at a glance. A name matches only as a whole word, and the longest name wins an overlap.
 */
export function markColumns(text: string, labels: readonly string[]): (string | HTMLElement)[] {
  const names = [...new Set(labels.filter((label) => label.trim() !== ""))].sort((a, b) => b.length - a.length);
  const word = (ch: string | undefined): boolean => ch !== undefined && /[\p{L}\p{N}_]/u.test(ch);
  const parts: (string | HTMLElement)[] = [];
  let plain = "";
  let i = 0;
  while (i < text.length) {
    const name = word(text[i - 1]) ? undefined : names.find((candidate) => text.startsWith(candidate, i) && !word(text[i + candidate.length]));
    if (name === undefined) {
      plain += text[i];
      i++;
      continue;
    }
    if (plain !== "") parts.push(plain);
    plain = "";
    parts.push(el("strong", { class: "outliers-col" }, [name]));
    i += name.length;
  }
  if (plain !== "") parts.push(plain);
  return parts;
}

/** Plain-language reason: value versus the column's typical value. */
export function contributionReason(entry: Contribution): string {
  const value = Number.isFinite(entry.value) ? formatChartNumber(entry.value) : "—";
  const median = Number.isFinite(entry.median) ? formatChartNumber(entry.median) : "—";
  const direction = entry.z >= 0 ? "above" : "below";
  const magnitude = Math.abs(entry.z) >= 3 ? "far " : "";
  const ratio =
    Number.isFinite(entry.median) && Math.abs(entry.median) > 1e-9 && Number.isFinite(entry.value) && entry.value / entry.median > 0
      ? entry.value / entry.median
      : null;
  const ratioText =
    ratio !== null && (ratio >= 5 || ratio <= 1 / 5) ? ` (≈${formatChartNumber(ratio >= 1 ? ratio : 1 / ratio)}× the typical)` : "";
  return `${entry.label} ${value} is ${magnitude}${direction} the typical ${median}${ratioText}`;
}

/** The readout with nothing pointed at: what it will show. */
export function clearPointTip(tooltip: HTMLElement): void {
  tooltip.classList.add("empty");
  tooltip.replaceChildren(el("span", { class: "outliers-tip-dim" }, ["Point at a dot to see its row here; click a red one to open its analysis."]));
}

/**
 * The hover card for a landscape dot. A flagged dot with reasons says how unusual it is, why,
 * the values behind it, and that a click opens its analysis; any other dot says what it is.
 * Returns whether the dot can be clicked through.
 */
export function fillPointTip(
  tooltip: HTMLElement,
  row: number,
  flagged: boolean,
  result: OutlierAnalysisMessage | null,
  methodLabel: string,
): boolean {
  tooltip.classList.remove("empty");
  const detail = result === null ? undefined : findDetail(result, row);
  const rowName = `Row ${(row + 1).toLocaleString()}`;
  if (!flagged || detail === undefined || result === null) {
    tooltip.replaceChildren(
      el("strong", {}, [rowName]),
      el("span", {}, [flagged ? " · flagged" : " · typical, inside the normal cloud"]),
    );
    return false;
  }
  const top = detail.contributions[0];
  const values = detail.contributions.slice(0, 3).map((entry) => {
    const index = result.labels.indexOf(entry.label);
    return `${entry.label} ${index >= 0 ? (detail.values[index] ?? "—") : "—"}`;
  });
  tooltip.replaceChildren(
    el("strong", { class: "outliers-tip-title" }, [`${rowName} · flagged by ${methodLabel}`]),
    el("span", { class: "outliers-tip-dim" }, [`Score ${formatScore(detail.score)} · flagged above ${formatScore(result.threshold)}`]),
    ...(top === undefined ? [] : [el("span", {}, markColumns(`Why: ${contributionReason(top)}`, result.labels))]),
    el("span", { class: "outliers-tip-values" }, [values.join(" · ")]),
    el("span", { class: "outliers-tip-cta" }, ["Click to open its analysis and act on it →"]),
  );
  return true;
}
