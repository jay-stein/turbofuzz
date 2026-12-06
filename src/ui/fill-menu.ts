import type { ImputeStrategy } from "../data/transform-ops.js";
import { isNumericLikeType } from "../types.js";
import type { ColumnMeta } from "../worker/protocol.js";
import type { MenuItem } from "./menu.js";

/**
 * One way to fill a column's empty cells. `strategy` null means "estimate from similar rows"
 * (KNN), which opens its own dialog. `menu` is the wording in the empty-cells menu (null when
 * the menu leaves it out); `short` is the wording on the Clean page.
 */
export interface FillChoice {
  id: string;
  short: string;
  menu: string | null;
  strategy: ImputeStrategy | null;
  /** Offered on the Clean page. Free text gets no typical value or estimate: that would invent data. */
  clean: boolean;
  /** What fills the gap, for the step's name: "Fill “spend” with the median". */
  phrase: string;
  /** One line on what the method does, shown under the choice. */
  note: string;
  /** Fill from the row's own group of this column only (a lookup rule): each country's region. */
  groupColumn?: number;
}

/**
 * "From country": when another column decides this one (each country has one region), each gap takes its own
 * row's value of that rule. Offered first, ahead of the most common value, which would put one region in every
 * country's gaps. Rows whose country has no known region stay empty.
 */
function fromSource(meta: ColumnMeta): FillChoice | null {
  const from = meta.fillFrom;
  if (from === null || from === undefined) return null;
  const gaps = meta.stats.nulls;
  const reach = from.fillable >= gaps ? `all ${gaps.toLocaleString()} gaps` : `${from.fillable.toLocaleString()} of ${gaps.toLocaleString()} gaps`;
  return {
    id: "fromSource",
    short: `From “${from.name}” (each has one ${meta.name})`,
    menu: `Fill from “${from.name}” (each has one ${meta.name})`,
    strategy: { kind: "mode" },
    groupColumn: from.column,
    clean: true,
    phrase: `the ${meta.name} of the row's ${from.name}`,
    note: `In the rows that have both, each ${from.name} always has the same ${meta.name} (${from.groups.toLocaleString()} ${from.groups === 1 ? "value" : "values"}), so ${reach} get their own ${from.name}'s ${meta.name}. Rows whose ${from.name} has no known ${meta.name} stay empty.`,
  };
}

const KNN_TYPES = new Set(["integer", "number", "string", "category", "boolean"]);

/** The fills that suit one column's type, most usual first; a column that decides this one leads. Identifiers get none. */
export function fillChoices(meta: ColumnMeta): FillChoice[] {
  if (meta.type === "identifier") return [];
  const source = fromSource(meta);
  const byType = typeFillChoices(meta);
  return source === null ? byType : [source, ...byType];
}

function typeFillChoices(meta: ColumnMeta): FillChoice[] {
  const above: FillChoice = { id: "forward", short: "Row above", menu: null, strategy: { kind: "forward" }, clean: true, phrase: "the row above", note: "Each gap copies the value in the row above: sort first if the order matters." };
  const below: FillChoice = { id: "backward", short: "Row below", menu: null, strategy: { kind: "backward" }, clean: true, phrase: "the row below", note: "Each gap copies the value in the row below." };
  const knn: FillChoice = {
    id: "knn",
    short: "Estimate from similar rows (KNN)…",
    menu: null,
    strategy: null,
    clean: true,
    phrase: "an estimate from similar rows",
    note: "Estimated from the most similar rows: you pick the columns to compare and see how well it does before anything changes.",
  };
  if (isNumericLikeType(meta.type)) {
    return [
      { id: "median", short: "Median", menu: "Fill with median", strategy: { kind: "median" }, clean: true, phrase: "the median", note: "The column's median fills every gap; outliers do not pull it." },
      { id: "mean", short: "Mean", menu: "Fill with mean", strategy: { kind: "mean" }, clean: true, phrase: "the mean", note: "The column's average fills every gap." },
      { id: "zero", short: "0", menu: "Fill with 0", strategy: { kind: "constant", value: "0" }, clean: true, phrase: "0", note: "Every gap becomes 0: right when an empty cell means none." },
      above,
      below,
      ...(KNN_TYPES.has(meta.type) ? [knn] : []),
    ];
  }
  if (meta.type === "date" || meta.type === "datetime") {
    return [
      { ...above, menu: "Fill with the previous value" },
      { ...below, menu: "Fill with the next value" },
    ];
  }
  const top = meta.stats.topValues[0]?.label;
  const shortTop = top === undefined ? undefined : top.length > 20 ? `${top.slice(0, 19)}…` : top;
  const free = meta.type === "string";
  return [
    {
      id: "mode",
      short: shortTop === undefined ? "Most common" : `Most common (“${shortTop}”)`,
      menu: shortTop === undefined ? "Fill with the most common value" : `Fill with the most common (“${shortTop}”)`,
      strategy: { kind: "mode" },
      clean: !free,
      phrase: "the most common value",
      note: "The most common value fills every gap, so that value grows in pivots and charts.",
    },
    {
      id: "unknown",
      short: "Unknown",
      menu: "Fill with “Unknown”",
      strategy: { kind: "constant", value: "Unknown" },
      clean: true,
      phrase: "“Unknown”",
      note: free ? "Free text: only fills that set or copy a value are offered, since a typical value or an estimate would invent data." : "A fixed “Unknown” keeps the gaps visible as their own group in pivots.",
    },
    above,
    below,
    { ...knn, clean: !free },
  ];
}

/** The fill that opens the full Fill missing step: within groups, or a value you type. */
export const MORE_FILLS = { id: "more", label: "Within a group, or a value you type…", note: "Opens Fill missing: for example the median for each region, or a value of your own." } as const;

/** The Clean page's fill choices for one column; empty for an identifier. */
export function cleanFillOptions(meta: ColumnMeta): { id: string; label: string; note: string }[] {
  const choices = fillChoices(meta).filter((choice) => choice.clean);
  return choices.length === 0 ? [] : [...choices.map((choice) => ({ id: choice.id, label: choice.short, note: choice.note })), { ...MORE_FILLS }];
}

export interface FillMenuContext {
  metas: readonly ColumnMeta[];
  /** `groupColumn`: fill each gap only from its own row's group of that column (a lookup rule). */
  confirmFill(columns: number[], strategy: ImputeStrategy, label: string, groupColumn?: number): void;
  /** The full Fill missing transform, on one column. */
  openImpute(column: number | undefined): void;
  openKnn(column: number): void;
}

/** Runs one Clean-page fill on one column: a previewed impute step, the KNN dialog, or the full Fill missing step. */
export function runFill(ctx: FillMenuContext, column: number, id: string): void {
  const meta = ctx.metas[column];
  if (meta === undefined) return;
  if (id === MORE_FILLS.id) {
    ctx.openImpute(column);
    return;
  }
  const choice = fillChoices(meta).find((entry) => entry.id === id);
  if (choice === undefined) return;
  if (choice.strategy === null) ctx.openKnn(column);
  else ctx.confirmFill([column], choice.strategy, `Fill “${meta.name}” with ${choice.phrase}`, choice.groupColumn);
}

/**
 * One-click fills for the "empty cells" chip. Each column gets the choices
 * that suit its type (median/mean for numbers, most common value or
 * "Unknown" for text, carry-forward for dates); everything is a recorded
 * `impute` step, so it shows in the Recipe and can be undone. Clean stays
 * available as the last entry for null markers and finer control.
 */
export function fillMenuItems(ctx: FillMenuContext, candidates: number[]): MenuItem[] {
  const items: MenuItem[] = [];
  const ranked = candidates
    .map((index) => ({ index, meta: ctx.metas[index] as ColumnMeta }))
    .filter((entry) => entry.meta !== undefined && entry.meta.stats.nulls > 0)
    .sort((a, b) => b.meta.stats.nulls - a.meta.stats.nulls);
  const numeric: number[] = [];
  const textual: number[] = [];
  for (const { index, meta } of ranked) {
    // A column another one decides (each country, one region) is filled by that rule, its own first item; one
    // typical value for every gap would be wrong for most of its rows.
    if (meta.type === "identifier" || (meta.fillFrom !== null && meta.fillFrom !== undefined)) continue;
    if (isNumericLikeType(meta.type)) numeric.push(index);
    else if (meta.type === "string" || meta.type === "category" || meta.type === "boolean") textual.push(index);
  }
  for (const { index, meta } of ranked.slice(0, 6)) {
    items.push({ label: `${meta.name} · ${meta.stats.nulls.toLocaleString()} empty`, disabled: true, action: () => undefined });
    if (meta.type === "identifier") {
      items.push({ label: "Identifiers shouldn’t be filled — see Fill missing…", action: () => ctx.openImpute(index) });
      continue;
    }
    for (const choice of fillChoices(meta)) {
      const label = choice.menu;
      const strategy = choice.strategy;
      if (label === null || strategy === null) continue;
      items.push({ label, title: `${label} — recorded in the Recipe and can be undone`, action: () => ctx.confirmFill([index], strategy, label, choice.groupColumn) });
    }
  }
  if (ranked.length > 6) {
    items.push({
      label: `${(ranked.length - 6).toLocaleString()} more columns — choose in Fill missing…`,
      action: () => ctx.openImpute(ranked[6]?.index),
    });
  }
  if (numeric.length > 1) {
    items.push({
      label: `Fill all ${numeric.length} numeric columns with median`,
      action: () => ctx.confirmFill(numeric, { kind: "median" }, `Fill ${numeric.length} numeric columns with median`),
    });
  }
  if (textual.length > 1) {
    items.push({
      label: `Fill all ${textual.length} text columns with the most common value`,
      action: () => ctx.confirmFill(textual, { kind: "mode" }, `Fill ${textual.length} text columns with the most common value`),
    });
  }
  const knnTarget = ranked.find((entry) => entry.meta.type !== "identifier" && entry.meta.type !== "date" && entry.meta.type !== "datetime");
  if (knnTarget !== undefined) {
    items.push({
      label: `Fill from similar rows (k nearest neighbours)${ranked.length > 1 ? "…" : ` — “${knnTarget.meta.name}”…`}`,
      title: "Fill empty cells from the most similar rows, on columns you choose, with a test of how well it does",
      action: () => ctx.openKnn(knnTarget.index),
    });
  }
  items.push({
    label: "More fill methods…",
    title: "Most common value, previous/next, a constant, KNN, or fill by group",
    action: () => ctx.openImpute(ranked[0]?.index),
  });
  return items;
}
