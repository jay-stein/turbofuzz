import { readSettings } from "./settings.js";
import type { DatasetStats } from "../data/stats.js";
import { parseNumber } from "../parse/numbers.js";
import {
  ARCHETYPE_LABELS,
  detectArchetypes,
  type ArchetypeGuess,
  type ArchetypeId,
} from "../data/archetype.js";
import { autoCombineParts, type CombineDateOp } from "../data/date-combine.js";
import type {
  ColumnMeta,
  LoadedMessage,
  MissingnessMessage,
  TransformedMessage,
} from "../worker/protocol.js";
import { isCategoryType, isNumericType } from "./chart-utils.js";
import { clear, el, svgIcon } from "./dom.js";
import { excelLogo } from "./excel-box.js";
import { openMenu, type MenuItem } from "./menu.js";
import { MissingnessChart } from "./missingness.js";
import { buildColumnCard, middleEllipsis } from "./summary-band.js";

export interface OverviewCallbacks {
  onOpenTable(): void;
  onOpenChart(column: number | null): void;
  onFilterColumn(column: number): void;
  onCleanColumn(column: number): void;
  onOpenCleanNulls(): void;
  onDedupe(anchor: HTMLElement): void;
  onOpenMerge(column: number): void;
  onReviewColumn(column: number): void;
  onDropColumn(column: number): void;
  onOpenStats(): void;
  /** Applies the detected Year/Month/Day combine in one click. */
  onCombineDate?(op: CombineDateOp): void;
  /** Blanks placeholder tokens ("NA", "TBD") that are read as missing. */
  onBlankTokens?(tokens: string[]): void;
  /** The user corrected the detected table archetype. */
  onArchetypeChange?(id: ArchetypeId): void;
  /** Open the triage queue from the health area. */
  onOpenTriage?(): void;
  /** The Quality page's issue counts, so the Overview and the Quality page always agree. */
  issueSummary?(): { fix: number; review: number } | null;
  /** Open the Clean page, where the issues are listed. */
  onOpenQuality?(): void;
  /** Ask how to read dates that fit both orders; the answer is saved in Settings and the file is read again with it. */
  onChooseDateOrder?(anchor: HTMLElement): void;
  /** Open the import settings (header row, rows to skip, where the data ends). */
  onImportSettings?(): void;
  /** Open the Outliers page. */
  onOpenOutliers?(): void;
  /** Drop columns that are empty in every row (one undoable step). */
  onDropColumns?(columns: number[]): void;
  /** Build and save the formatted Excel data-quality report; resolves with a note to show, or "". */
  onExcelReport?(includeRaw: boolean): Promise<string>;
  /** How many columns the Excel report masks as sensitive (the raw-values switch shows only when some are). */
  maskedColumnCount?(): number;
  /** Open what the score is made of: dimensions, checks, weights and bands. */
  onScoreDetails?(): void;
}

/** The data-quality score as the Overview shows it. */
export interface OverviewScore {
  overall: number | null;
  band: "good" | "fair" | "poor" | null;
  bandWord: string;
  bandReason: string | null;
  /** The band is held down by failing rows, not by one column: the number and the band can look at odds. */
  bandCapRows?: boolean;
}

/** Sections a person can minimise; the choice is remembered in this browser. */
type FoldId = "missing" | "columns";
const FOLD_KEY = "turbofuzz.overview.folded";

function readFolds(): Set<FoldId> {
  if (typeof localStorage === "undefined") return new Set();
  try {
    const raw = JSON.parse(localStorage.getItem(FOLD_KEY) ?? "[]") as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((id): id is FoldId => id === "missing" || id === "columns") : []);
  } catch {
    return new Set();
  }
}

function saveFolds(folds: ReadonlySet<FoldId>): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify([...folds]));
  } catch {
    // Best effort: the page still folds for this session.
  }
}

/** One line for a minimised Missing values section: the overall share, then the worst columns. */
export function missingSummary(columns: readonly ColumnMeta[], rowCount: number): string {
  const cells = columns.length * rowCount;
  if (cells === 0) return "No cells";
  let missing = 0;
  for (const meta of columns) missing += meta.stats.nulls;
  if (missing === 0) return "No missing values";
  const share = (missing / cells) * 100;
  const worst = columns
    .filter((meta) => meta.stats.nulls > 0)
    .sort((a, b) => b.stats.nulls - a.stats.nulls)
    .slice(0, 3)
    .map((meta) => `${meta.name} ${((meta.stats.nulls / rowCount) * 100).toFixed(1)}%`);
  return `${share < 0.1 ? "<0.1" : share.toFixed(1)}% of cells missing · worst: ${worst.join(", ")}`;
}

/** One line for a minimised All columns section: the type mix and how many columns have gaps. */
export function columnsSummary(columns: readonly ColumnMeta[]): string {
  const gaps = columns.filter((meta) => meta.stats.nulls > 0).length;
  const parts = [`${columns.length.toLocaleString()} ${columns.length === 1 ? "column" : "columns"}`];
  const types = typeMix(columns);
  if (types !== "") parts.push(types);
  parts.push(gaps === 0 ? "none with empty cells" : `${gaps.toLocaleString()} with empty cells`);
  return parts.join(" · ");
}

export type NextStepAction =
  | { kind: "cleanNulls" }
  | { kind: "dedupe" }
  | { kind: "tableFixes" }
  | { kind: "merge"; column: number }
  | { kind: "review"; column: number }
  | { kind: "chart"; column: number | null }
  | { kind: "combineDate"; op: CombineDateOp }
  | { kind: "blankTokens"; tokens: string[] }
  | { kind: "chooseDateOrder" }
  | { kind: "dropEmpty"; columns: number[] }
  | { kind: "openClean" };

export interface NextStep {
  id:
    | "empties"
    | "nullTokens"
    | "sentinels"
    | "scale"
    | "dateOrder"
    | "emptyColumns"
    | "duplicates"
    | "fixes"
    | "nearDuplicates"
    | "constant"
    | "combineDate"
    | "chart";
  text: string;
  button: string;
  /** Higher first. The chart slot is appended after ranking. */
  score: number;
  action: NextStepAction;
}

export interface HealthTile {
  id: "complete" | "duplicates" | "empties" | "outliers";
  label: string;
  value: string;
  warn: boolean;
}

/** Facts the UI already knows from the load path (not part of the worker message). */
export interface DatasetSourceInfo {
  /** Preformatted input size, e.g. "529 KB". */
  sizeLabel: string | null;
}

export const STATS_ICON =
  '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 12v6"/><path d="M13 10v8"/><path d="M16 14v4"/>';

/**
 * How urgent each next step is, so the cards can be read at a glance: red for something wrong in the data,
 * amber for something worth checking, neutral for a suggestion.
 */
const NEXT_STEP_TONE: Record<NextStep["id"], { tone: "fix" | "check" | "idea"; tag: string; icon: string }> = {
  sentinels: { tone: "fix", tag: "Needs fixing", icon: "!" },
  scale: { tone: "fix", tag: "Needs fixing", icon: "!" },
  emptyColumns: { tone: "fix", tag: "Needs fixing", icon: "!" },
  duplicates: { tone: "fix", tag: "Needs fixing", icon: "!" },
  empties: { tone: "fix", tag: "Needs fixing", icon: "!" },
  nullTokens: { tone: "fix", tag: "Needs fixing", icon: "!" },
  dateOrder: { tone: "check", tag: "Worth a look", icon: "?" },
  fixes: { tone: "check", tag: "Worth a look", icon: "?" },
  nearDuplicates: { tone: "check", tag: "Worth a look", icon: "?" },
  constant: { tone: "check", tag: "Worth a look", icon: "?" },
  combineDate: { tone: "idea", tag: "Suggestion", icon: "→" },
  chart: { tone: "idea", tag: "Suggestion", icon: "→" },
};

function plural(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? singular : plural;
}

/** Rough count of fixable issues, for the "Review all" entry point. */
export function countIssues(columns: readonly ColumnMeta[], stats: DatasetStats): number {
  let count = 0;
  for (const column of columns) {
    count += column.suggestions.length;
    if (column.nullTokens.some((token) => token.label !== "" && token.count > 0)) count++;
    if (column.stats.nulls > 0) count++;
    if (column.similarGroups > 0) count++;
    if (column.stats.distinct === 1) count++;
  }
  if (stats.duplicateGroups > 0) count++;
  return count;
}

/** Short format label from the file extension, for the dataset badges. */
export function formatLabelFor(name: string): string | null {
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf(".");
  const extension = dot === -1 ? "" : lower.slice(dot);
  switch (extension) {
    case ".csv":
      return "CSV";
    case ".tsv":
      return "TSV";
    case ".psv":
      return "PSV";
    case ".txt":
    case ".dat":
      return "Text";
    case ".json":
    case ".jsonl":
    case ".ndjson":
      return "JSON";
    case ".parquet":
      return "Parquet";
    case ".xlsx":
      return "Excel";
    case ".xls":
      return "Excel 97–2003";
    default:
      return null;
  }
}

/** “4 numeric · 3 date · 5 text” — the column type mix at a glance. */
export function typeMix(columns: readonly ColumnMeta[]): string {
  const counts = new Map<string, number>();
  for (const column of columns) {
    const key =
      column.type === "integer" || column.type === "number"
        ? "numeric"
        : column.type === "string"
          ? "text"
          : column.type === "identifier"
            ? "ID"
            : column.type;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const order = ["numeric", "date", "category", "text", "boolean", "ID"];
  return order
    .filter((key) => (counts.get(key) ?? 0) > 0)
    .map((key) => `${(counts.get(key) ?? 0).toLocaleString()} ${key}`)
    .join(" · ");
}

/** Short delimiter name for badges and tooltips. */
export function delimiterLabel(delimiter: string | null | undefined): string | null {
  switch (delimiter) {
    case ",":
      return "comma";
    case "\t":
      return "tab";
    case ";":
      return "semicolon";
    case "|":
      return "pipe";
    default:
      return null;
  }
}

/** Four tiles at most: complete %, duplicates, columns with empties, outliers. */
export function healthTiles(columns: readonly ColumnMeta[], stats: DatasetStats): HealthTile[] {
  const columnsWithNulls = columns.filter((column) => column.stats.nulls > 0).length;
  const complete =
    stats.totalCells > 0 ? 1 - stats.totalNullCells / stats.totalCells : 1;
  const completePct = complete >= 1 ? "100%" : `${(complete * 100).toFixed(1)}%`;
  return [
    {
      id: "complete",
      label: "Complete cells",
      value: completePct,
      // Amber means "needs action": a 99.x% complete column grid does not.
      warn: complete < 0.99,
    },
    {
      id: "duplicates",
      label: "Duplicate rows",
      value: stats.duplicateRows.toLocaleString(),
      warn: stats.duplicateRows > 0,
    },
    {
      id: "empties",
      label: "Columns with empty cells",
      value: `${columnsWithNulls.toLocaleString()} of ${columns.length.toLocaleString()}`,
      warn: columnsWithNulls > 0,
    },
    {
      id: "outliers",
      label: "Outlier rows",
      value: stats.valueAnomalyRows.toLocaleString(),
      warn: stats.valueAnomalyRows > 0,
    },
  ];
}

/**
 * Ranked next-step cards. Rules fire from column metadata and dataset stats;
 * the list always ends with one chart slot. When more than three rules fire,
 * only the top two are kept so the section stays short.
 */
export function pickNextSteps(
  columns: readonly ColumnMeta[],
  stats: DatasetStats,
  rowCount: number,
  archetype: ArchetypeId = "general",
  /** Codes the file's own notes say mean "missing". */
  statedCodes: readonly string[] = [],
  /** Whether the person has chosen how to read ambiguous dates in Settings. */
  dateOrderSet = true,
): NextStep[] {
  const rules: NextStep[] = [];

  // Dates that fit day-first and month-first alike: nothing in the data settles it, and nothing in Settings does either, so the
  // page says it guessed and asks, instead of choosing silently.
  const ambiguous = columns.filter((column) => column.dateAmbiguous === true);
  if (ambiguous.length > 0 && !dateOrderSet) {
    const names = ambiguous.length <= 2 ? ambiguous.map((c) => `“${c.name}”`).join(" and ") : `${ambiguous.length} date columns`;
    const read = ambiguous[0]!.dateOrder === "mdy" ? "month-first" : "day-first";
    rules.push({
      id: "dateOrder",
      text: `${names} could be day-first or month-first: every value, like 01/02/2025, fits both. It was read ${read}, which nothing in the file confirms.`,
      button: "Choose how to read them",
      score: Number.MAX_SAFE_INTEGER - 1,
      action: { kind: "chooseDateOrder" },
    });
  }

  // A column with no value in any row: nothing to clean, so the offer is to drop it.
  const blank = columns
    .map((column, index) => ({ column, index }))
    .filter(({ column }) => column.role !== "provenance" && rowCount > 0 && column.stats.nulls >= rowCount);
  if (blank.length > 0) {
    const names = blank.length <= 2 ? blank.map(({ column }) => `“${column.name}”`).join(" and ") : `${blank.length} columns`;
    rules.push({
      id: "emptyColumns",
      text: `${names} ${blank.length === 1 ? "is" : "are"} empty in every row. ${blank.length === 1 ? "It adds" : "They add"} nothing and ${blank.length === 1 ? "counts" : "count"} against completeness.`,
      button: blank.length === 1 ? "Drop it" : "Drop them",
      score: Number.MAX_SAFE_INTEGER - 2,
      action: { kind: "dropEmpty", columns: blank.map(({ index }) => index) },
    });
  }

  // A number the data's author used for "missing" (-9, 999): it is a value in every column that has it, so it skews means and
  // ranges everywhere. Offered once for the whole table, by value.
  const codes = new Map<string, { names: string[]; cells: number }>();
  for (const column of columns) {
    for (const suggestion of column.suggestions) {
      if (suggestion.kind !== "sentinel" || !Number.isFinite(Number(suggestion.value))) continue;
      const entry = codes.get(suggestion.value) ?? { names: [], cells: 0 };
      entry.names.push(column.name);
      entry.cells += suggestion.count;
      codes.set(suggestion.value, entry);
    }
  }
  const topCode = [...codes.entries()].sort((a, b) => Number(statedCodes.includes(b[0])) - Number(statedCodes.includes(a[0])) || b[1].cells - a[1].cells)[0];
  if (topCode !== undefined) {
    const [value, { names, cells }] = topCode;
    const where = names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
    rules.push({
      id: "sentinels",
      text: statedCodes.includes(value)
        ? `The file's own notes say ${value} means missing: ${cells.toLocaleString()} ${plural(cells, "cell")} in ${where}`
        : `${value} looks like a missing-value code, not a measurement: ${cells.toLocaleString()} ${plural(cells, "cell")} in ${where}`,
      button: `Blank ${value}`,
      score: Number.MAX_SAFE_INTEGER,
      action: { kind: "blankTokens", tokens: [value] },
    });
  }

  // Percentages among fractions (10% beside 0.05): every average of the column is wrong. Of this and a missing-value code,
  // the one touching more cells leads; the other follows the date and empty-column steps.
  const scaled = columns.filter((column) => column.stats.percentMix !== undefined).sort((a, b) => (b.stats.percentMix?.percent ?? 0) - (a.stats.percentMix?.percent ?? 0));
  const worst = scaled[0]?.stats.percentMix;
  if (worst !== undefined) {
    const name = scaled.length === 1 ? `“${scaled[0]!.name}”` : `${scaled.length} columns`;
    const quoted = worst.examples[0] ?? "10%";
    const step: NextStep = {
      id: "scale",
      text: `${name} mixes percentages with fractions: ${worst.percent.toLocaleString()} ${plural(worst.percent, "value")} like “${quoted}” read as ${parseNumber(quoted, scaled[0]!.numberLocale)}, beside fractions like “${worst.plainExample}”`,
      button: "Choose a scale",
      score: Number.MAX_SAFE_INTEGER,
      action: { kind: "openClean" },
    };
    const sentinel = rules.find((rule) => rule.id === "sentinels");
    const sentinelCells = topCode?.[1].cells ?? 0;
    if (sentinel !== undefined) {
      if (worst.percent >= sentinelCells) sentinel.score = Number.MAX_SAFE_INTEGER - 3;
      else step.score = Number.MAX_SAFE_INTEGER - 3;
    }
    rules.push(step);
  }

  const withNulls = columns.filter((column) => column.stats.nulls > 0 && !(rowCount > 0 && column.stats.nulls >= rowCount));
  if (withNulls.length > 0) {
    // Placeholder tokens ("NA", "TBD") get a one-click convert action; plain
    // empty cells keep the review-first rule.
    const placeholderTotals = new Map<string, number>();
    for (const column of withNulls) {
      for (const token of column.nullTokens) {
        if (token.label !== "" && token.count > 0) {
          placeholderTotals.set(
            token.label,
            (placeholderTotals.get(token.label) ?? 0) + token.count,
          );
        }
      }
    }
    const ranked = [...placeholderTotals.entries()].sort((a, b) => b[1] - a[1]);
    if (ranked.length > 0) {
      const cells = ranked.reduce((sum, [, count]) => sum + count, 0);
      const examples = ranked
        .slice(0, 2)
        .map(([label]) => `“${label}”`)
        .join(", ");
      rules.push({
        id: "nullTokens",
        text: `${cells.toLocaleString()} cells hold junk text like ${examples}`,
        button: "Convert to nulls",
        score: stats.rowsWithNulls,
        action: { kind: "blankTokens", tokens: ranked.map(([label]) => label) },
      });
    } else {
      const count = withNulls.length;
      rules.push({
        id: "empties",
        text: `${count} ${plural(count, "column")} ${
          count === 1 ? "has" : "have"
        } empty cells`,
        button: "Open Clean",
        score: stats.rowsWithNulls,
        action: { kind: "cleanNulls" },
      });
    }
  }

  if (stats.duplicateRows > 0) {
    rules.push({
      id: "duplicates",
      text: `${stats.duplicateRows.toLocaleString()} duplicate rows`,
      button: "Review duplicates",
      score: stats.duplicateRows,
      action: { kind: "dedupe" },
    });
  }

  const withSuggestions = columns.filter((column) => column.suggestions.length > 0);
  if (withSuggestions.length > 0) {
    const count = withSuggestions.length;
    rules.push({
      id: "fixes",
      text: `${count} ${plural(count, "column")} ${
        count === 1 ? "has" : "have"
      } one-click fixes`,
      button: "Open Table",
      score: withSuggestions.reduce(
        (sum, column) => sum + Math.max(1, column.stats.nulls),
        0,
      ),
      action: { kind: "tableFixes" },
    });
  }

  const withSimilar = columns
    .map((column, index) => ({ column, index }))
    .filter((entry) => entry.column.similarGroups > 0);
  if (withSimilar.length > 0) {
    const count = withSimilar.length;
    rules.push({
      id: "nearDuplicates",
      text: `${count} ${plural(count, "column")} ${
        count === 1 ? "has" : "have"
      } near-identical values`,
      button: "Merge values",
      score: withSimilar.reduce((sum, entry) => sum + entry.column.similarGroups, 0),
      action: { kind: "merge", column: withSimilar[0].index },
    });
  }

  const constants = columns
    .map((column, index) => ({ column, index }))
    .filter((entry) => rowCount > 0 && entry.column.stats.distinct === 1);
  if (constants.length > 0) {
    const count = constants.length;
    rules.push({
      id: "constant",
      text: `${count} ${plural(count, "column")} ${
        count === 1 ? "holds" : "hold"
      } a single value`,
      button: "Review",
      score: count,
      action: { kind: "review", column: constants[0].index },
    });
  }

  // Split date parts are a shape problem, so the fix ranks with the row count.
  const combine = autoCombineParts(columns);
  if (combine !== null) {
    const names = combine.parts
      .map((part) => columns[part.column]?.name)
      .filter((name): name is string => name !== undefined);
    rules.push({
      id: "combineDate",
      text: `Combine ${names.join(", ")} into a ${combine.outputName}`,
      button: "Combine",
      score: rowCount,
      action: {
        kind: "combineDate",
        op: {
          kind: "combineDate",
          parts: combine.parts,
          output: combine.output,
          outputName: combine.outputName,
          order: "auto",
          timeZone: "naive",
          dropParts: false,
        },
      },
    });
  }

  // The detected archetype re-ranks the rule list: a messy file leads with
  // repairs, customer records lead with entity-level checks.
  const boosts: Partial<Record<ArchetypeId, Partial<Record<NextStep["id"], number>>>> = {
    messy: { fixes: 1.6, empties: 1.3, duplicates: 1.2 },
    customer: { nearDuplicates: 1.5, fixes: 1.2 },
    orders: { duplicates: 1.2, fixes: 1.2 },
    survey: { nearDuplicates: 1.2 },
    inventory: { duplicates: 1.1 },
  };
  const boost = archetype === "general" ? undefined : boosts[archetype];
  if (boost !== undefined) {
    for (const rule of rules) {
      const factor = boost[rule.id];
      if (factor !== undefined) rule.score = rule.score * factor + 1;
    }
  }

  rules.sort((a, b) => b.score - a.score);
  const shown = rules.length > 3 ? rules.slice(0, 2) : rules.slice(0, 3);

  return [...shown, chartStep(columns)];
}

/** The always-present chart slot, preferring dates, then categories, then numerics. */
export function chartStep(columns: readonly ColumnMeta[]): NextStep {
  const date = columns.findIndex(
    (column) =>
      column.role !== "provenance" && (column.type === "date" || column.type === "datetime"),
  );
  const category = columns.findIndex(
    (column) =>
      column.role !== "provenance" && isCategoryType(column.type) && column.stats.distinct >= 2,
  );
  const numeric = columns.findIndex(
    (column) => column.role !== "provenance" && isNumericType(column.type),
  );
  if (date >= 0) {
    return {
      id: "chart",
      text: `Chart ${columns[date].name} over time`,
      button: "Open Chart",
      score: -1,
      action: { kind: "chart", column: date },
    };
  }
  if (category >= 0) {
    return {
      id: "chart",
      text: `Chart rows by ${columns[category].name}`,
      button: "Open Chart",
      score: -1,
      action: { kind: "chart", column: category },
    };
  }
  if (numeric >= 0) {
    return {
      id: "chart",
      text: `Distribution of ${columns[numeric].name}`,
      button: "Open Chart",
      score: -1,
      action: { kind: "chart", column: numeric },
    };
  }
  return {
    id: "chart",
    text: "Chart the data",
    button: "Open Chart",
    score: -1,
    action: { kind: "chart", column: null },
  };
}

/**
 * Landing view after a load: what the file is, its health, the top next steps
 * and every column at a glance. Everything is derived from the LoadedMessage,
 * so the Overview needs no worker round trip.
 */
export class Overview {
  private columns: readonly ColumnMeta[] = [];
  private rowCount = 0;
  private archetype: ArchetypeId = "general";
  private missingnessChart: MissingnessChart | null = null;
  private missingnessData: MissingnessMessage | null = null;
  private score: OverviewScore | null = null;
  /** One Excel build at a time; kept here because the card is rebuilt when the score moves. */
  private excelBusy = false;
  private excelNote = "";
  private readonly folds: Set<FoldId> = readFolds();
  /** Redraws each fold's state and summary line, e.g. after a fix changed the counts. */
  private readonly foldSyncs = new Map<FoldId, () => void>();

  constructor(
    private readonly root: HTMLElement,
    private readonly callbacks: OverviewCallbacks,
  ) {
    this.root.classList.add("overview");
  }

  render(
    loaded: LoadedMessage | TransformedMessage,
    source?: DatasetSourceInfo,
    archetypeOverride?: ArchetypeId | null,
  ): void {
    this.columns = loaded.columns;
    this.rowCount = loaded.rowCount;
    this.lastStats = loaded.stats;
    this.missingnessChart?.dispose();
    this.missingnessChart = null;
    this.foldSyncs.clear();
    clear(this.root);

    const guesses = detectArchetypes(loaded.columns, loaded.stats, loaded.rowCount);
    const chosen: ArchetypeGuess =
      archetypeOverride != null
        ? {
            id: archetypeOverride,
            label: ARCHETYPE_LABELS[archetypeOverride],
            confidence: 1,
            evidence: ["your override"],
          }
        : (guesses[0] ?? {
            id: "general",
            label: ARCHETYPE_LABELS.general,
            confidence: 0.5,
            evidence: [],
          });
    this.archetype = chosen.id;
    const datasetLine = this.buildDatasetLine(loaded, source);
    (datasetLine.querySelector(".overview-read") ?? datasetLine).append(this.buildArchetypeLine(guesses, chosen));

    // The file and its score share one hero card, as on Clean. Next steps lead the body: they are
    // the most actionable thing on the screen. The missing-values map sits above the column cards,
    // and either can be minimised to one line.
    const top = el("div", { class: "overview-top" }, [datasetLine, this.buildScoreCard()]);
    this.root.append(
      top,
      this.buildHealthTiles(loaded.columns, loaded.stats),
      this.buildNextSteps(loaded),
      this.buildMissingness(),
      this.buildColumns(loaded),
      this.buildActions(),
    );
  }

  /** Shows the data-quality score in the top card (null hides the card until a score exists). */
  setScore(score: OverviewScore | null): void {
    this.score = score;
    this.root.querySelector(".overview-score")?.replaceWith(this.buildScoreCard());
  }

  /** The score ring, its band and the Excel report. */
  private buildScoreCard(): HTMLElement {
    const score = this.score;
    const card = el("section", { class: "overview-score", "aria-label": "Data quality score" });
    if (score === null || score.overall === null) {
      card.hidden = true;
      return card;
    }
    const band = score.band ?? "na";
    const value = Math.round(score.overall * 10) / 10;
    const ring = el("div", { class: `qp-ring overview-score-ring band-${band}`, role: "img", "aria-label": `Data quality ${value.toFixed(1)} out of 100, ${score.bandWord}` });
    ring.style.setProperty("--qp-fill", `${(score.overall / 100) * 360}deg`);
    ring.append(
      el("div", { class: "qp-ring-inner" }, [
        el("span", { class: "qp-ring-value" }, [value.toFixed(1)]),
        el("span", { class: "qp-ring-label" }, ["/ 100"]),
      ]),
    );

    const body = el("div", { class: "overview-score-body" });
    body.append(
      el("div", { class: "overview-score-title" }, [
        "Data quality",
        el("span", { class: `qp-band-chip band-${band}` }, [score.bandWord]),
      ]),
    );
    const line = el("div", { class: "overview-score-line" });
    if (score.bandReason !== null && score.bandReason !== "") {
      // A high number in a poor band reads as a contradiction unless it is said why.
      const why = score.bandCapRows === true ? ". The number counts cells; the band counts rows" : "";
      line.append(el("span", {}, [`${score.bandReason}${why}`]));
    }
    if (this.callbacks.onScoreDetails !== undefined) {
      const details = el("button", { class: "link overview-score-details", type: "button", title: "The dimensions, checks, weights and bands behind the score, on the Clean page" }, ["How it's scored"]);
      details.addEventListener("click", () => this.callbacks.onScoreDetails?.());
      line.append(details);
    }
    if (line.childNodes.length > 0) body.append(line);

    const run = this.callbacks.onExcelReport;
    if (run !== undefined) {
      const actions = el("div", { class: "overview-score-actions" });
      const excel = el(
        "button",
        {
          class: "overview-excel",
          type: "button",
          "data-qp": "excel-report",
          "aria-busy": this.excelBusy ? "true" : "false",
          title: this.excelBusy
            ? "Building the workbook: it waits for the sensitive-data scan and the repeated-rows count, then downloads"
            : "A formatted workbook of the whole file: score and dimensions, every column profiled, findings, checks and rules, failing cells, relationships and sensitive columns",
        },
        this.excelBusy
          ? [excelLogo(), el("span", {}, ["Building Excel report…"])]
          : [excelLogo(), el("span", {}, ["Excel report ", el("span", { class: "overview-excel-arrow" }, ["↓"])])],
      ) as HTMLButtonElement;
      excel.disabled = this.excelBusy;
      const raw = el("input", { type: "checkbox", class: "qp-raw-switch" }) as HTMLInputElement;
      excel.addEventListener("click", () => void this.runExcel(raw.checked));
      actions.append(excel);
      const masked = this.callbacks.maskedColumnCount?.() ?? 0;
      if (masked > 0) {
        actions.append(
          el("label", { class: "qp-raw-label" }, [
            raw,
            ` Include raw values (${masked.toLocaleString()} sensitive ${masked === 1 ? "column is" : "columns are"} masked)`,
          ]),
        );
      }
      body.append(actions);
      if (this.excelNote !== "") body.append(el("div", { class: "overview-score-note", role: "status" }, [this.excelNote]));
    }
    card.append(ring, body);
    return card;
  }

  private async runExcel(includeRaw: boolean): Promise<void> {
    const run = this.callbacks.onExcelReport;
    if (run === undefined || this.excelBusy) return;
    this.excelBusy = true;
    this.excelNote = "";
    this.setScore(this.score);
    try {
      const note = await run(includeRaw);
      this.excelNote = note === "" ? "Saved. Check your downloads." : note;
    } catch (error) {
      this.excelNote = error instanceof Error ? error.message : "Export failed.";
    } finally {
      this.excelBusy = false;
      this.setScore(this.score);
    }
  }

  /**
   * Turns a section's heading into a fold control: the heading itself and a Minimise / Expand
   * button both toggle it, and a minimised section shows one summary line instead of its body.
   * Both start open; a choice is remembered in this browser.
   */
  private makeFoldable(section: HTMLElement, id: FoldId, summary: () => string): void {
    const head = section.querySelector<HTMLElement>(":scope > .overview-heading-row");
    const heading = head?.querySelector<HTMLElement>(".overview-heading");
    if (head === null || head === undefined || heading === null || heading === undefined) return;
    section.classList.add("overview-foldable");
    const label = heading.textContent ?? "";
    const toggle = el("button", { class: "overview-fold", type: "button" }, [
      svgIcon('<path d="M6 9l6 6 6-6"/>', "overview-fold-chevron"),
      label,
    ]) as HTMLButtonElement;
    clear(heading);
    heading.append(toggle);
    const note = el("span", { class: "overview-fold-summary" });
    const button = el("button", { class: "ghost small overview-fold-button", type: "button" }) as HTMLButtonElement;
    head.append(note, button);
    const sync = (): void => {
      const folded = this.folds.has(id);
      section.classList.toggle("is-folded", folded);
      toggle.setAttribute("aria-expanded", folded ? "false" : "true");
      toggle.title = folded ? `Show ${label}` : `Minimise ${label}`;
      button.textContent = folded ? "Expand" : "Minimise";
      button.setAttribute("aria-label", `${folded ? "Expand" : "Minimise"} ${label}`);
      note.textContent = folded ? summary() : "";
    };
    const flip = (): void => {
      if (this.folds.has(id)) this.folds.delete(id);
      else this.folds.add(id);
      saveFolds(this.folds);
      sync();
    };
    toggle.addEventListener("click", flip);
    button.addEventListener("click", flip);
    this.foldSyncs.set(id, sync);
    sync();
  }

  /** "Looks like: Event log · 78% — 2 timestamps, 224k rows … [wrong? change]" */
  private buildArchetypeLine(
    guesses: readonly ArchetypeGuess[],
    chosen: ArchetypeGuess,
  ): HTMLElement {
    const line = el("div", { class: "overview-read-row overview-archetype" });
    const value = el("span", { class: "overview-read-value" });
    line.append(el("span", { class: "overview-read-label" }, ["Looks like"]), value);
    const confidence = chosen.confidence >= 0.99 ? "" : ` · ${Math.round(chosen.confidence * 100)}%`;
    const evidence = chosen.evidence.length > 0 ? ` — ${chosen.evidence.join(", ")}` : "";
    value.append(
      el("span", { class: "overview-archetype-text", title: evidence.trim() }, [
        el("strong", { class: "overview-archetype-name" }, [chosen.label]),
        `${confidence}${evidence}`,
      ]),
    );
    const change = el(
      "button",
      { class: "link overview-archetype-change", type: "button" },
      [guesses[0]?.id === chosen.id && chosen.confidence >= 0.5 ? "wrong? change" : "change"],
    ) as HTMLButtonElement;
    change.addEventListener("click", () => {
      const items = (Object.keys(ARCHETYPE_LABELS) as ArchetypeId[]).map((id) => ({
        label: `${id === chosen.id ? "● " : ""}${ARCHETYPE_LABELS[id]}`,
        action: () => this.callbacks.onArchetypeChange?.(id),
      }));
      openMenu(change, items);
    });
    value.append(change);
    return line;
  }

  /** Fills in the Missing values map once the worker payload arrives. */
  setMissingness(message: MissingnessMessage): void {
    this.missingnessData = message;
    this.missingnessChart?.setData(message);
  }

  /** Refreshes one column card in place after its data changed. */
  updateColumn(index: number, meta: ColumnMeta): void {
    const existing = this.root.querySelector<HTMLElement>(
      `.overview-column-grid .stat-card[data-column="${index}"]`,
    );
    if (existing === null) return;
    let card: HTMLElement;
    card = buildColumnCard(meta, index, () => this.openColumnMenu(index, card));
    existing.replaceWith(card);
  }

  /** Refreshes column names in place after a header rename. */
  updateNames(names: readonly string[]): void {
    const cards = this.root.querySelectorAll<HTMLElement>(".overview-column-grid .stat-card");
    cards.forEach((card, index) => {
      const name = names[index];
      if (name === undefined) return;
      const nameEl = card.querySelector<HTMLElement>(".stat-name");
      if (nameEl !== null) {
        nameEl.textContent = middleEllipsis(name);
        nameEl.title = name;
      }
    });
  }

  private headerNote: string | null = null;
  private statedCodes: string[] = [];
  private lastStats: DatasetStats | null = null;

  /** Builds the next steps again, e.g. after a setting changed. */
  refreshNextSteps(): void {
    const steps = this.root.querySelector<HTMLElement>(".overview-next-steps");
    if (steps !== null && this.lastStats !== null) steps.replaceWith(this.buildNextStepsFor(this.columns, this.lastStats, this.rowCount));
  }

  /** Codes the file's own notes say mean missing; the next steps name them as such. */
  setStatedCodes(codes: string[]): void {
    if (codes.join("|") === this.statedCodes.join("|")) return;
    this.statedCodes = codes;
    const steps = this.root.querySelector<HTMLElement>(".overview-next-steps");
    if (steps !== null && this.lastStats !== null) steps.replaceWith(this.buildNextStepsFor(this.columns, this.lastStats, this.rowCount));
  }

  /** How the header row and the table's edges were found, in a line under the title (null hides it). */
  setHeaderNote(text: string | null): void {
    this.headerNote = text;
    const note = this.root.querySelector<HTMLElement>(".overview-header-note");
    if (note === null) return;
    note.hidden = text === null;
    const span = note.querySelector<HTMLElement>(".overview-header-note-text");
    if (span !== null) span.textContent = text ?? "";
  }

  /** Refreshes the health tiles after a worker reported new dataset stats. */
  updateHealth(columns: readonly ColumnMeta[], stats: DatasetStats): void {
    // Either the tiles, or the all-clear line that stands in for them when nothing warned: a fix can end either state.
    const tiles = this.root.querySelector<HTMLElement>(".health-tiles, .overview-clear");
    if (tiles === null) return;
    this.columns = columns;
    this.lastStats = stats;
    tiles.replaceWith(this.buildHealthTiles(columns, stats));
    // What the next steps offer follows what was just fixed (a code blanked, duplicates dropped).
    const steps = this.root.querySelector<HTMLElement>(".overview-next-steps");
    if (steps !== null) steps.replaceWith(this.buildNextStepsFor(columns, stats, this.rowCount));
    for (const sync of this.foldSyncs.values()) sync();
  }

  private buildDatasetLine(
    loaded: LoadedMessage | TransformedMessage,
    source?: DatasetSourceInfo,
  ): HTMLElement {
    const line = el("div", { class: "overview-dataset" });
    const facts = [
      `${loaded.rowCount.toLocaleString()} rows × ${loaded.columnCount.toLocaleString()} columns`,
    ];
    if (source !== undefined && source.sizeLabel !== null) facts.push(source.sizeLabel);
    facts.push(`${Math.round(loaded.ingestMs)} ms`);
    // The file name is the page's title, front-page style; the facts sit under it and the stats report
    // sits level with it. Badges follow, then how the file was read as labelled rows.
    const head = el("div", { class: "overview-dataset-head" }, [
      el("div", { class: "overview-facts" }, [
        el("h1", { class: "overview-title", title: loaded.name }, [loaded.name]),
        el("span", { class: "overview-facts-line" }, [facts.join(" · ")]),
      ]),
    ]);
    line.append(head);
    const badges = el("div", { class: "overview-badges" });
    line.append(badges);

    const format = formatLabelFor(loaded.name);
    if (format !== null) {
      badges.append(el("span", { class: "overview-badge" }, [format]));
    }
    const delimiter = delimiterLabel(loaded.delimiter);
    if (delimiter !== null) {
      badges.append(el("span", { class: "overview-badge" }, [delimiter]));
    }
    if (loaded.encoding === "utf-8") {
      badges.append(el("span", { class: "overview-badge" }, ["UTF-8"]));
    } else if (loaded.encoding === "utf-8-repaired") {
      badges.append(
        el("span", { class: "overview-badge warn", title: "Mostly valid UTF-8, but some bytes could not be read as text. Each shows as the replacement character (�). The rest of the file is read correctly." }, ["UTF-8 · bad bytes replaced"]),
      );
    } else if (loaded.encoding === "windows-1252") {
      badges.append(
        el("span", { class: "overview-badge", title: "Not valid UTF-8, so it was read as windows-1252, the usual legacy encoding. If accents look wrong, the file may use another encoding." }, ["windows-1252"]),
      );
    } else if (loaded.encoding === "utf-16le" || loaded.encoding === "utf-16be") {
      badges.append(el("span", { class: "overview-badge", title: "Read as UTF-16 (the layout Excel calls Unicode Text)." }, [loaded.encoding === "utf-16le" ? "UTF-16 LE" : "UTF-16 BE"]));
    } else if (loaded.encoding === "utf-32le" || loaded.encoding === "utf-32be") {
      badges.append(el("span", { class: "overview-badge", title: "Read as UTF-32, announced by the byte-order mark at the start of the file." }, [loaded.encoding === "utf-32le" ? "UTF-32 LE" : "UTF-32 BE"]));
    }
    const replaced = loaded.type === "loaded" ? loaded.ragged?.replaced : undefined;
    if (replaced !== undefined) {
      const many = replaced.count === 1 ? "1 character" : `${replaced.count.toLocaleString()} characters`;
      badges.append(
        el(
          "span",
          { class: "overview-badge warn", title: `${many} in the file could not be read as text and show as the replacement character (�). The first is on line ${replaced.line.toLocaleString()}. The rest of the file is read correctly; look at those rows, or check how the file was saved.` },
          [`${many} unreadable · first on line ${replaced.line.toLocaleString()}`],
        ),
      );
    }
    const stats = el(
      "button",
      {
        class: "ghost small stats-report-button",
        type: "button",
        title: "Open the per-column stats report",
      },
      [svgIcon(STATS_ICON, "stats-report-icon"), "Stats report"],
    ) as HTMLButtonElement;
    stats.addEventListener("click", () => this.callbacks.onOpenStats());
    head.append(stats);
    if (badges.childNodes.length === 0) badges.remove();

    // How the file was read: one labelled row each for the import guess, the column types and the
    // table's kind (the archetype row is added by render).
    const read = el("div", { class: "overview-read" });
    const note = el("div", { class: "overview-read-row overview-header-note" });
    note.append(
      el("span", { class: "overview-read-label" }, ["Read as"]),
      el("span", { class: "overview-read-value" }, [
        el("span", { class: "overview-header-note-text" }, [this.headerNote ?? ""]),
      ]),
    );
    const change = el(
      "button",
      { class: "small overview-read-fix", type: "button", title: "Change what the columns are split on, where the header row is, which rows to skip, and where the data ends" },
      ["Not right? Change how it was read…"],
    );
    change.addEventListener("click", () => this.callbacks.onImportSettings?.());
    note.lastElementChild?.append(change);
    note.hidden = this.headerNote === null;
    read.append(note);

    const types = typeMix(loaded.columns);
    if (types !== "") {
      read.append(
        el("div", { class: "overview-read-row" }, [
          el("span", { class: "overview-read-label" }, ["Columns"]),
          el("span", { class: "overview-read-value overview-types" }, [types]),
        ]),
      );
    }
    line.append(read);
    return line;
  }

  /** Zoomed-out missingness map; populated by `setMissingness` after the fetch. */
  private buildMissingness(): HTMLElement {
    const section = el("section", { class: "overview-section" });
    this.missingnessChart = new MissingnessChart(section);
    if (this.missingnessData !== null) this.missingnessChart.setData(this.missingnessData);
    this.makeFoldable(section, "missing", () => missingSummary(this.columns, this.rowCount));
    return section;
  }

  private buildHealthTiles(columns: readonly ColumnMeta[], stats: DatasetStats): HTMLElement {
    const tiles = healthTiles(columns, stats);
    if (tiles.every((tile) => !tile.warn)) {
      return el("div", { class: "overview-clear" }, [
        el("span", { class: "overview-clear-icon", "aria-hidden": "true" }, ["✓"]),
        "No duplicates, no empty cells, no outliers",
      ]);
    }
    const wrap = el("div", { class: "health-tiles" });
    // A tile that warns is also the way to fix what it counts: it opens the tool for that problem.
    const fixes: Record<string, { text: string; title: string; run: (node: HTMLElement) => void } | undefined> = {
      complete: { text: "Fill or blank…", title: "Open Nulls: fill missing cells, or turn a code such as -9 into a blank", run: () => this.callbacks.onOpenCleanNulls() },
      empties: { text: "Fill or blank…", title: "Open Nulls: fill missing cells, or turn a code such as -9 into a blank", run: () => this.callbacks.onOpenCleanNulls() },
      duplicates: { text: "Remove…", title: "Choose which copy of each duplicate row to keep", run: (node) => this.callbacks.onDedupe(node) },
      outliers: { text: "Review…", title: "Open the Outliers page", run: () => this.callbacks.onOpenOutliers?.() },
    };
    for (const tile of tiles) {
      const fix = tile.warn ? fixes[tile.id] : undefined;
      const node = el(fix === undefined ? "div" : "button", {
        class: `health-tile${tile.warn ? " warn" : ""}${fix === undefined ? "" : " health-tile-fix"}`,
        "data-kind": tile.id,
        ...(fix === undefined ? {} : { type: "button", title: fix.title }),
      });
      node.append(
        el("span", { class: "health-value" }, [tile.value]),
        el("span", { class: "health-label" }, [tile.label]),
      );
      if (fix !== undefined) {
        node.append(el("span", { class: "health-fix" }, [fix.text]));
        node.addEventListener("click", () => fix.run(node));
      }
      wrap.append(node);
    }
    const unified = this.callbacks.issueSummary?.() ?? null;
    if (unified !== null) {
      const total = unified.fix + unified.review;
      if (total > 0) {
        // Built like the tiles beside it: the number, what it counts, and the way to act on it.
        const review = el(
          "button",
          {
            class: `health-tile health-tile-fix triage-open${unified.fix > 0 ? " warn" : ""}`,
            "data-kind": "issues",
            type: "button",
            title: "Open the Clean page — the same list, with previews and undo",
          },
          [
            el("span", { class: "health-value" }, [String(unified.fix)]),
            el("span", { class: "health-label" }, [`${plural(unified.fix, "Issue needs", "Issues need")} fixing · ${unified.review} worth reviewing`]),
            el("span", { class: "health-fix" }, ["Review all…"]),
          ],
        ) as HTMLButtonElement;
        review.addEventListener("click", () => this.callbacks.onOpenQuality?.());
        wrap.append(review);
      }
      return wrap;
    }
    const issues = countIssues(columns, stats);
    if (issues > 0) {
      const review = el(
        "button",
        {
          class: "ghost small triage-open",
          type: "button",
          title: "Open the review checklist — every fix is undoable",
        },
        [`${issues} issue${issues === 1 ? "" : "s"} found — Review all`],
      ) as HTMLButtonElement;
      review.addEventListener("click", () => this.callbacks.onOpenTriage?.());
      wrap.append(review);
    }
    return wrap;
  }

  private buildNextSteps(loaded: LoadedMessage | TransformedMessage): HTMLElement {
    return this.buildNextStepsFor(loaded.columns, loaded.stats, loaded.rowCount);
  }

  private buildNextStepsFor(columns: readonly ColumnMeta[], stats: DatasetStats, rowCount: number): HTMLElement {
    const section = el("section", { class: "overview-section overview-next-steps" });
    section.append(el("h2", { class: "overview-heading" }, ["Next steps"]));
    const list = el("div", { class: "next-step-list" });
    for (const step of pickNextSteps(columns, stats, rowCount, this.archetype, this.statedCodes, readSettings().dateOrder !== "")) {
      const tone = NEXT_STEP_TONE[step.id];
      const card = el("div", { class: "next-step-card", "data-tone": tone.tone });
      card.append(
        el("span", { class: "next-step-icon", "aria-hidden": "true" }, [tone.icon]),
        el("div", { class: "next-step-body" }, [
          el("span", { class: "next-step-tag" }, [tone.tag]),
          el("span", { class: "next-step-text" }, [step.text]),
        ]),
      );
      const button = el(
        "button",
        { class: "ghost small", type: "button" },
        [step.button],
      ) as HTMLButtonElement;
      button.addEventListener("click", () => this.runStep(step, button));
      card.append(button);
      list.append(card);
    }
    section.append(list);
    return section;
  }

  private buildColumns(loaded: LoadedMessage | TransformedMessage): HTMLElement {
    const section = el("section", { class: "overview-section overview-columns" });
    section.append(el("div", { class: "overview-heading-row" }, [el("h2", { class: "overview-heading" }, ["All columns"])]));
    const grid = el("div", { class: "overview-column-grid" });
    loaded.columns.forEach((meta, index) => {
      let card: HTMLElement;
      card = buildColumnCard(meta, index, () => this.openColumnMenu(index, card));
      grid.append(card);
    });
    section.append(grid);
    this.makeFoldable(section, "columns", () => columnsSummary(this.columns));
    return section;
  }

  private buildActions(): HTMLElement {
    const row = el("div", { class: "overview-actions" });
    const explore = el(
      "button",
      { class: "primary", type: "button" },
      ["Explore the table →"],
    ) as HTMLButtonElement;
    explore.addEventListener("click", () => this.callbacks.onOpenTable());

    row.append(explore);
    return row;
  }

  private runStep(step: NextStep, anchor: HTMLElement): void {
    switch (step.action.kind) {
      case "cleanNulls":
        this.callbacks.onOpenCleanNulls();
        break;
      case "dedupe":
        this.callbacks.onDedupe(anchor);
        break;
      case "tableFixes":
        this.callbacks.onOpenTable();
        break;
      case "merge":
        this.callbacks.onOpenMerge(step.action.column);
        break;
      case "review":
        this.callbacks.onReviewColumn(step.action.column);
        break;
      case "chart":
        this.callbacks.onOpenChart(step.action.column);
        break;
      case "combineDate":
        this.callbacks.onCombineDate?.(step.action.op);
        break;
      case "blankTokens":
        this.callbacks.onBlankTokens?.(step.action.tokens);
        break;
      case "chooseDateOrder":
        this.callbacks.onChooseDateOrder?.(anchor);
        break;
      case "dropEmpty":
        this.callbacks.onDropColumns?.(step.action.columns);
        break;
      case "openClean":
        this.callbacks.onOpenQuality?.();
        break;
    }
  }

  /** Small per-column menu: Filter · Chart · Clean (plus Drop for empty columns). */
  private openColumnMenu(column: number, anchor: HTMLElement): void {
    const meta = this.columns[column];
    const items: MenuItem[] = [
      { label: "Filter", action: () => this.callbacks.onFilterColumn(column) },
      { label: "Chart", action: () => this.callbacks.onOpenChart(column) },
      { label: "Clean", action: () => this.callbacks.onCleanColumn(column) },
    ];
    if (meta !== undefined && this.rowCount > 0 && meta.stats.nulls === this.rowCount) {
      items.push({
        label: "Drop empty column",
        title: "Remove this column — it is empty in every row, tracked as a transform step",
        action: () => this.callbacks.onDropColumn(column),
      });
    }
    openMenu(anchor, items);
  }
}
