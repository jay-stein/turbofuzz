import { detectGeoPair } from "../data/geo.js";
import { looksLikeIdName } from "../data/identifier.js";
import type { ColumnMeta } from "../worker/protocol.js";
import { isCategoryType, isIdLikeColumn, isNumericType } from "./chart-utils.js";
import type { ViewId } from "./view-tabs.js";

const usable = (meta: ColumnMeta): boolean => meta.role !== "provenance";

/** Date and date-time columns, the ones Time Series can read directly. */
export function dateColumnNames(metas: readonly ColumnMeta[]): string[] {
  return metas.filter((meta) => usable(meta) && (meta.type === "date" || meta.type === "datetime")).map((meta) => meta.name);
}

/** Number columns that measure something (not IDs, codes or postcodes). */
export function measureColumnNames(metas: readonly ColumnMeta[]): string[] {
  return metas
    .filter((meta) => usable(meta) && (meta.type === "integer" || meta.type === "number") && !looksLikeIdName(meta.name))
    .map((meta) => meta.name);
}

/**
 * Number columns the Outliers map and the Clusters page analyse: numbers that are not identifiers. The same
 * test as both pages, so a greyed tab and its page always agree.
 */
export function groupableNumberColumns(metas: readonly ColumnMeta[], rowCount: number): { index: number; meta: ColumnMeta }[] {
  const out: { index: number; meta: ColumnMeta }[] = [];
  metas.forEach((meta, index) => {
    if (usable(meta) && isNumericType(meta.type) && !isIdLikeColumn(meta, rowCount)) out.push({ index, meta });
  });
  return out;
}

/**
 * The columns the Relationships page's correlation map compares: measured numbers (as above, IDs left out), plus
 * scores: categories whose values are all numbers, at least three of them (wine quality 3 to 8, a 1–5 rating). The
 * loader types those as categories because they have few values, but their order means something, so they belong
 * in a correlation. scores names them, so the page can say it treated them as numbers.
 */
export function correlationColumns(metas: readonly ColumnMeta[], rowCount: number): { indexes: number[]; scores: string[] } {
  const numbers = new Set(groupableNumberColumns(metas, rowCount).map((entry) => entry.index));
  const scores: string[] = [], indexes: number[] = [];
  metas.forEach((meta, index) => {
    if (numbers.has(index)) { indexes.push(index); return; }
    const labels = meta.categories?.labels ?? [];
    if (!usable(meta) || !isCategoryType(meta.type) || labels.length < 3 || isIdLikeColumn(meta, rowCount)) return;
    if (labels.every((label) => label.trim() !== "" && Number.isFinite(Number(label.trim())))) { indexes.push(index); scores.push(meta.name); }
  });
  return { indexes, scores };
}

/** Text columns that probably hold dates, by the loader's own suggestion. */
export function dateLikeTextColumns(metas: readonly ColumnMeta[]): string[] {
  return metas.filter((meta) => usable(meta) && meta.suggestions.some((suggestion) => suggestion.kind === "date")).map((meta) => meta.name);
}

/** Up to three names, then "and N more". */
export function listNames(names: readonly string[]): string {
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

/**
 * Research tabs this table has nothing for, each with the reason shown when hovering the greyed tab. The tabs
 * stay clickable: each page then says plainly what it needs and how to get it. Outliers and Clusters work on
 * measured numbers: Outliers' text checks alone say little, and clustering needs two numbers to measure distance.
 */
export function researchGaps(metas: readonly ColumnMeta[], rowCount: number): Partial<Record<ViewId, string>> {
  if (metas.length === 0) return {};
  const gaps: Partial<Record<ViewId, string>> = {};
  if (dateColumnNames(metas).length === 0) gaps.timeseries = "No date column in this table — open to see how to add one";
  if (detectGeoPair(metas, rowCount) === null) gaps.map = "No latitude and longitude columns found — open to pick them or load boundaries";
  const measures = groupableNumberColumns(metas, rowCount).length;
  if (measures === 0) gaps.outliers = "No number columns in this table — outliers are found in measured values";
  if (measures < 2) gaps.clusters = measures === 0 ? "No number columns in this table — clusters need at least two" : "Needs at least two number columns to group rows";
  if (metas.filter(usable).length < 2) gaps.relationships = "Needs at least two columns";
  return gaps;
}
