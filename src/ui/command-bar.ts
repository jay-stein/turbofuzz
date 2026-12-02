import type { ColumnMeta } from "../worker/protocol.js";
import type { DateOrder } from "../parse/dates.js";
import type { NumberLocale } from "../parse/numbers.js";
import type { CleanOp } from "../data/clean-ops.js";
import { autoCombineParts } from "../data/date-combine.js";
import type { HeaderCaseStyle } from "../data/headers.js";
import type { TransformOp } from "../data/transform-ops.js";
import type { ColumnFilter } from "../search/query-engine.js";
import type { ColumnType } from "../types.js";
import type { ThemePreference } from "./theme.js";
import type { ViewId } from "./view-tabs.js";
import { openConfirm } from "./dialog.js";
import { el } from "./dom.js";
import { columnBenefit, fitNote, rankColumns } from "./command-columns.js";
import { isNullToken } from "../parse/null-tokens.js";

/** What a typed command means, or a friendly parse error. */
export type ParsedCommand =
  | { kind: "clean"; column: number; op: CleanOp; label: string }
  | { kind: "cleanAll"; op: CleanOp; label: string }
  | { kind: "headerCase"; style: HeaderCaseStyle; label: string }
  | { kind: "keyDuplicates"; columns: number[]; label: string; blanksMatch?: boolean }
  | { kind: "transform"; ops: TransformOp[]; label: string }
  | { kind: "dedupe"; keep: "first" | "last" | "none"; label: string }
  | {
      kind: "prepareTimeSeries";
      dateColumn: number;
      dateOrder: DateOrder;
      valueColumn: number;
      valueLocale: NumberLocale;
      label: string;
    }
  | { kind: "openClean"; column?: number; tab?: "values" | "nulls"; label: string }
  | { kind: "openTransform"; label: string }
  | { kind: "filter"; column: number; filter: ColumnFilter; label: string }
  | { kind: "clearFilters"; label: string }
  | { kind: "sort"; column: number; dir: 1 | -1 | 0; label: string }
  | { kind: "type"; column: number; type: ColumnType; label: string }
  | { kind: "rename"; column: number; name: string; label: string }
  | { kind: "merge"; column: number; label: string }
  | { kind: "chart"; column?: number; label: string }
  | { kind: "openView"; view: ViewId; label: string }
  | { kind: "shuffle"; label: string }
  | { kind: "copy"; label: string }
  | { kind: "tiles"; label: string }
  | { kind: "stats"; label: string }
  | { kind: "recipe"; label: string }
  | { kind: "help"; label: string }
  | { kind: "theme"; preference: ThemePreference; label: string }
  | { kind: "goto"; target: string; label: string }
  | { kind: "reverse"; label: string }
  | { kind: "addColumn"; name?: string; formula?: string; label: string }
  | { kind: "rowLimit"; limit: { from: "head" | "tail"; n: number } | null; label: string }
  | { kind: "export"; label: string }
  | { kind: "views"; label: string }
  | { kind: "quality"; label: string }
  | { kind: "qualityReport"; label: string }
  | { kind: "error"; message: string };

export interface CommandSuggestion {
  /** Text filled into the input when chosen. */
  usage: string;
  /** One-line explanation under the usage. */
  hint: string;
  command: ParsedCommand;
}

const VERBS: readonly { name: string; aliases: readonly string[]; hint: string }[] = [
  { name: "upper", aliases: ["uppercase"], hint: "UPPERCASE a column (or “upper all” for every column)" },
  { name: "lower", aliases: ["lowercase"], hint: "lowercase a column (or “lower all”)" },
  { name: "title", aliases: ["titlecase"], hint: "Title Case a column (or “title all”)" },
  { name: "trim", aliases: ["strip"], hint: "Trim whitespace (or “trim all”)" },
  { name: "snakecase", aliases: ["snake case", "snake"], hint: "Snake_case every column name" },
  { name: "camelcase", aliases: ["camel case", "camel"], hint: "camelCase every column name" },
  {
    name: "keydup",
    aliases: ["duplicate key", "key duplicates"],
    hint: "Duplicate rows on a key — “keydup order_id, customer_id”",
  },
  { name: "number", aliases: ["tonumber", "convert number"], hint: "Convert a column to numbers" },
  { name: "date", aliases: ["todate", "convert date"], hint: "Convert a column to dates (date only)" },
  {
    name: "datetime",
    aliases: ["todatetime", "convert datetime", "convert date time"],
    hint: "Convert a column to date & time (keeps the clock)",
  },
  { name: "escape", aliases: ["escape formulas"], hint: "Escape formula-like cells" },
  { name: "round", aliases: [], hint: "Round a column to N decimals" },
  { name: "fill", aliases: ["impute"], hint: "Fill missing values (mean/median/mode/constant)" },
  { name: "split", aliases: [], hint: "Split a column on a delimiter" },
  { name: "explode", aliases: [], hint: "One row per value in a cell — “explode sports on ;”" },
  { name: "group", aliases: ["aggregate", "groupby", "group by"], hint: "Aggregate rows into a dataset" },
  { name: "dedupe", aliases: ["deduplicate"], hint: "Remove duplicate rows (keep first)" },
  { name: "drop", aliases: [], hint: "Delete a column" },
  { name: "clean", aliases: ["clean values"], hint: "Open the Clean panel" },
  { name: "nulls", aliases: ["missing"], hint: "Open the missing-value review" },
  { name: "transform", aliases: [], hint: "Open the Transform panel" },
  { name: "export", aliases: ["download"], hint: "Open the Export dialog" },
  { name: "views", aliases: ["view", "pivot", "pivot view", "aggregate view"], hint: "Open Pivot View" },
  {
    name: "quality",
    aliases: ["score", "dq", "data quality"],
    hint: "Open the score details: every check, weights and bands",
  },
  {
    name: "dqreport",
    aliases: ["data quality report", "quality report", "excel report", "dq report"],
    hint: "Download the Excel data-quality report of the whole file",
  },
  {
    name: "forecast",
    aliases: ["series", "decompose", "seasonality", "trend"],
    hint: "Open Time Series (Research): trend, season, forecast and typical day or week",
  },
  {
    name: "map",
    aliases: ["maps", "markers", "geo"],
    hint: "Open the Map (Research): points on a world map, your own offline map picture and markers",
  },
  {
    name: "timeseries",
    aliases: ["time series", "prepare time series"],
    hint: "One step: parse the date and measure, ready for sorting, filtering and charting",
  },
  {
    name: "melt",
    aliases: ["unpivot", "wide to long"],
    hint: "Melt columns into variable/value rows — “melt” or “melt keep region, year”",
  },
  {
    name: "combine",
    aliases: ["combine dates", "combine date"],
    hint: "Combine split date/time columns into one sortable date or datetime",
  },
  {
    name: "knn",
    aliases: ["knn impute"],
    hint: "Fill a numeric column from its nearest complete numeric rows — “knn amount 5”",
  },
  {
    name: "splitregex",
    aliases: ["split regex"],
    hint: "Split a column on a regular expression — “splitregex notes on \\d+”",
  },
  { name: "repair", aliases: ["repair decimals"], hint: "Repair mixed decimal conventions in a numeric column" },
  {
    name: "replace",
    aliases: [],
    hint: "Find and replace text — “replace notes \"old\" with \"new\"”",
  },
  { name: "type", aliases: ["cast"], hint: "Change a column's type — “type amount number”" },
  { name: "rename", aliases: [], hint: "Rename a column — “rename notes memo”" },
  { name: "sort", aliases: ["order"], hint: "Sort rows — “sort amount desc” or “sort none”" },
  {
    name: "filter",
    aliases: ["where"],
    hint: "Filter rows — “filter region active”, “filter amount 10..20” or “filter notes exact refund”",
  },
  {
    name: "winsorize",
    aliases: ["winsorise", "clip outliers"],
    hint: "Clamp extreme values at a percentile — “winsorize amount 1”",
  },
  {
    name: "limit",
    aliases: ["clip", "cap", "clamp"],
    hint: "Cap a number column at your own limits — “limit age max 79”, “limit age min 0” or “limit age 0 79” (add “empty” to empty them instead)",
  },
  {
    name: "flag",
    aliases: ["flag outliers"],
    hint: "Add a Yes/No outlier column — “flag amount”",
  },
  { name: "clear", aliases: ["clear filters", "reset filters"], hint: "Clear every active filter" },
  { name: "merge", aliases: ["merge similar"], hint: "Open the near-duplicate merge tool for a category column" },
  { name: "chart", aliases: ["plot"], hint: "Open Chart, or add a chart for a column — “chart region”" },
  { name: "table", aliases: [], hint: "Open the Table lens" },
  { name: "overview", aliases: [], hint: "Open the Overview lens" },
  {
    name: "outliers",
    aliases: ["outlier", "anomalies"],
    hint: "Open the Outliers lens (Research) - anomaly landscape and method agreement",
  },
  {
    name: "relationships",
    aliases: ["correlations", "associations", "network"],
    hint: "Open the Relationships lens (Research) - text-aware column network, correlations, associations and dependencies",
  },
  { name: "shuffle", aliases: ["randomise", "randomize"], hint: "Show every row in a random order" },
  { name: "copy", aliases: ["copy rows"], hint: "Copy the filtered rows as CSV" },
  { name: "tiles", aliases: ["info tiles"], hint: "Toggle the column summary strip above the table" },
  { name: "dropempty", aliases: ["drop empty columns", "remove empty columns"], hint: "Drop columns that are empty in every row" },
  { name: "headercase", aliases: ["header case", "headers"], hint: "Normalise column names — “headercase snake”" },
  { name: "stats", aliases: ["statistics"], hint: "Open the full Stats Report" },
  { name: "recipe", aliases: ["steps", "undo"], hint: "Open Recipe to inspect, undo or reuse applied steps" },
  { name: "help", aliases: ["guide"], hint: "Open the in-app help guide" },
  { name: "theme", aliases: [], hint: "Set the theme — “theme dark”, “theme light” or “theme auto”" },
  {
    name: "goto",
    aliases: ["go to", "jump to", "jump"],
    hint: "Go to a row or column in the Table — “goto 250”, “goto -1”, “goto 50%”, “goto file 1234”, “goto amount”",
  },
  { name: "reverse", aliases: ["reverse order", "reverse rows"], hint: "Reverse the Table's order: the last row comes first" },
  {
    name: "addcolumn",
    aliases: ["add column", "new column", "insert column", "calculated column", "formula"],
    hint: "Add a column from a formula or one value — “add column total = [price] * [qty]”",
  },
  { name: "head", aliases: ["first rows"], hint: "Keep only the first rows — “head 100”; “head all” shows every row again" },
  { name: "tail", aliases: ["last rows"], hint: "Keep only the last rows — “tail 100”; “tail all” shows every row again" },
];

function normalise(value: string): string {
  return value.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Columns are written in square brackets, as in formulas: “trim [city]”, “sort [start station id] desc”. A
 * bracketed real column name is unwrapped before parsing, so brackets are optional and names with spaces are
 * unambiguous. Brackets around anything else (a regex such as [a-z]+) are left alone.
 */
export function unbracketColumns(text: string, columns: readonly ColumnMeta[]): string {
  if (!text.includes("[")) return text;
  const names = new Set(columns.map((column) => column.name.trim().toLowerCase()));
  return text.replace(/\[([^\]]+)\]/g, (whole, name: string) => (names.has(name.trim().toLowerCase()) ? name.trim() : whole));
}

/** A column as the palette writes it: in square brackets. */
export function bracket(name: string): string {
  return `[${name}]`;
}

/** Best column match for the remaining query, by name prefix/contains. */
function findColumn(text: string, columns: readonly ColumnMeta[]): number {
  const needle = normalise(text);
  if (needle === "") return -1;
  let best = -1;
  let bestScore = -1;
  columns.forEach((column, index) => {
    const name = normalise(column.name);
    let score = -1;
    if (name === needle) score = 100;
    else if (name.startsWith(needle)) score = 80 - name.length * 0.01;
    else if (name.includes(needle)) score = 60 - name.length * 0.01;
    else if (needle.split(" ").every((part) => name.includes(part))) score = 40;
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  });
  return bestScore >= 40 ? best : -1;
}

/** Column verbs whose example picks a text column its own way (pickTextColumn), not by the ranking. */
const TEXT_PICKED = new Set(["type", "filter", "chart"]);

/** Verbs that take a column argument. */
const ALL_VERBS = new Set(["upper", "lower", "title", "trim"]);

const COLUMN_VERBS = new Set([
  "upper",
  "lower",
  "title",
  "trim",
  "number",
  "date",
  "datetime",
  "escape",
  "round",
  "fill",
  "split",
  "splitregex",
  "explode",
  "drop",
  "repair",
  "replace",
  "type",
  "rename",
  "sort",
  "filter",
  "merge",
  "chart",
  "knn",
  "winsorize",
  "limit",
  "flag",
]);

/**
 * "limit age max 79", "limit age min 0", "limit age 0 79", "limit age 0..79", and "… empty" to
 * empty the values outside instead of moving them to the limit. The limits are read from the end,
 * so a column name with spaces or numbers in it still works.
 */
function parseLimit(rest: string, columns: readonly ColumnMeta[]): ParsedCommand {
  const example = "e.g. “limit age max 79”, “limit age min 0” or “limit age 0 79”";
  const words = rest.split(/\s+/).filter((word) => word !== "");
  const isNumber = (word: string): boolean => /^-?\d[\d,]*(?:\.\d+)?$|^-?\.\d+$/.test(word);
  const toNumber = (word: string): number => Number(word.replace(/,/g, ""));
  const tail: string[] = [];
  while (words.length > 0) {
    const word = words[words.length - 1]!.toLowerCase();
    if (isNumber(word) || /^-?[\d.,]+\.\.-?[\d.,]+$/.test(word) || ["min", "max", "to", "empty", "blank"].includes(word)) tail.unshift(words.pop()!.toLowerCase());
    else break;
  }
  const target = splitColumnPrefix(words.join(" "), columns);
  if (target === null) return { kind: "error", message: `Limit needs a number column, ${example}.` };
  if (columns[target.index]?.type !== "integer" && columns[target.index]?.type !== "number") {
    return { kind: "error", message: `“${target.name}” is not numeric — limit works on number columns.` };
  }
  const outside: "limit" | "blank" = tail.some((word) => word === "empty" || word === "blank") ? "blank" : "limit";
  const parts = tail.filter((word) => word !== "empty" && word !== "blank" && word !== "to").flatMap((word) => (word.includes("..") ? word.split("..") : [word]));
  let min: number | null = null;
  let max: number | null = null;
  if (parts.includes("min") || parts.includes("max")) {
    for (let i = 0; i < parts.length; i++) {
      const next = parts[i + 1];
      if ((parts[i] === "min" || parts[i] === "max") && next !== undefined && isNumber(next)) {
        if (parts[i] === "min") min = toNumber(next);
        else max = toNumber(next);
        i++;
      } else {
        return { kind: "error", message: `Say a number after min or max, ${example}.` };
      }
    }
  } else if (parts.length === 2 && parts.every(isNumber)) {
    min = toNumber(parts[0]!);
    max = toNumber(parts[1]!);
  } else {
    return { kind: "error", message: `Say which limit: ${example}.` };
  }
  if (min !== null && max !== null && min > max) return { kind: "error", message: `The lowest (${min}) is above the highest (${max}).` };
  // "Limited age to at most 79" / "Emptied age values below 0".
  const label =
    outside === "limit"
      ? `Limited ${target.name} to ${min !== null && max !== null ? `${min} … ${max}` : min !== null ? `at least ${min}` : `at most ${max}`}`
      : `Emptied ${target.name} values ${min !== null && max !== null ? `outside ${min} … ${max}` : min !== null ? `below ${min}` : `above ${max}`}`;
  return { kind: "transform", ops: [{ kind: "clip", column: target.index, min, max, outside }], label };
}

/** Splits a command tail into the longest matching column prefix and its args. */
function splitColumnPrefix(
  text: string,
  columns: readonly ColumnMeta[],
): { index: number; rest: string; name: string } | null {
  const words = text.trim().split(" ").filter((word) => word !== "");
  for (let take = words.length; take >= 1; take--) {
    const candidate = words.slice(0, take).join(" ");
    const index = findColumn(candidate, columns);
    if (index >= 0) {
      return {
        index,
        rest: words.slice(take).join(" "),
        name: columns[index]?.name ?? candidate,
      };
    }
  }
  return null;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/** The longest verb (name or alias) matched at the start of the input. */
function longestVerbPrefix(input: string): { verb: string; length: number } | null {
  const text = normalise(input);
  let best: { verb: string; length: number } | null = null;
  for (const entry of VERBS) {
    for (const candidate of [entry.name, ...entry.aliases]) {
      const form = normalise(candidate);
      if (text === form || text.startsWith(`${form} `)) {
        if (best === null || form.length > best.length) {
          best = { verb: entry.name, length: form.length };
        }
      }
    }
  }
  return best;
}

/** Does this verb apply to this column? Drives examples and completions. */
function columnFitsVerb(verb: string, meta: ColumnMeta): boolean {
  const numeric = meta.type === "integer" || meta.type === "number";
  const textish = meta.type === "string" || meta.type === "category" || meta.type === "identifier";
  const dateish = meta.type === "date" || meta.type === "datetime";
  switch (verb) {
    case "number":
    case "round":
    case "repair":
    case "knn":
    case "winsorize":
    case "limit":
    case "flag":
      return numeric;
    case "date":
    case "datetime":
      // Date conversion applies to real dates and to any text column the user
      // knows holds dates (the whole point of converting).
      return dateish || textish;
    case "upper":
    case "lower":
    case "title":
    case "trim":
    case "split":
    case "splitregex":
    case "explode":
    case "escape":
    case "replace":
      return textish;
    case "merge":
      return meta.type === "category";
    default:
      return true;
  }
}

function columnMatchScore(name: string, rest: string): number {
  if (rest === "") return 1;
  if (name === rest) return 100;
  if (name.startsWith(rest)) return 80 - name.length * 0.01;
  if (name.includes(rest)) return 60;
  if (rest.split(" ").every((part) => name.includes(part))) return 40;
  return -1;
}

/**
 * Live input state for the palette: "verb" when a verb is recognised but the
 * command is incomplete (shown light blue), "ready" when the full command
 * parses (bold blue), "empty" otherwise.
 */
export function commandState(
  input: string,
  columns: readonly ColumnMeta[],
): "empty" | "verb" | "ready" {
  const text = input.trim();
  if (text === "") return "empty";
  if (parseCommand(text, columns).kind !== "error") return "ready";
  return longestVerbPrefix(text) !== null ? "verb" : "empty";
}

/** Splits "round amount -1" into a verb and the rest, longest verb first. */
function splitVerb(input: string): { verb: string; rest: string } | null {
  const text = normalise(input);
  const originalWords = input.trim().split(/\s+/).filter((word) => word !== "");
  const ordered = [...VERBS].sort(
    (a, b) => Math.max(b.name.length, ...b.aliases.map((alias) => alias.length)) -
      Math.max(a.name.length, ...a.aliases.map((alias) => alias.length)),
  );
  for (const verb of ordered) {
    for (const candidate of [verb.name, ...verb.aliases]) {
      const form = normalise(candidate);
      if (text === form) return { verb: verb.name, rest: "" };
      if (text.startsWith(`${form} `)) {
        const words = form.split(" ").length;
        return { verb: verb.name, rest: originalWords.slice(words).join(" ") };
      }
    }
  }
  return null;
}

/**
 * Parses one command-bar line: "upper amount", "round amount 2",
 * "fill amount median", "split name on space", "group region sum amount",
 * "drop notes", "clean", "views".
 */
export function parseCommand(input: string, columns: readonly ColumnMeta[]): ParsedCommand {
  // A formula keeps its [column] references as written: they are the formula's own syntax.
  const raw = input.trim();
  const text = splitVerb(raw)?.verb === "addcolumn" ? raw : unbracketColumns(raw, columns).trim();
  if (text === "") return { kind: "error", message: "Type a command, e.g. “upper amount”." };
  const split = splitVerb(text);
  if (split === null) {
    return {
      kind: "error",
      message: `Unrecognised command — try “trim”, “round”, “fill”, “group” or “views”.`,
    };
  }
  const { verb, rest } = split;
  const columnIndex = findColumn(rest, columns);
  const columnName = columnIndex >= 0 ? columns[columnIndex].name : "";
  const column = columnIndex; // -1 when no column matched
  const needsColumn = (): ParsedCommand | null =>
    columnIndex < 0
      ? {
          kind: "error",
          message: `Which column? ${verb} needs a column name, e.g. “${verb} ${columns[0]?.name ?? "amount"}”.`,
        }
      : null;

  switch (verb) {
    case "upper":
    case "lower":
    case "title": {
      if (normalise(rest) === "all") {
        return {
          kind: "cleanAll",
          op: { kind: "case", style: verb },
          label: `${verb === "upper" ? "UPPERCASED" : verb === "lower" ? "lowercased" : "Title Cased"} every column's values`,
        };
      }
      const missing = needsColumn();
      if (missing !== null) return missing;
      return {
        kind: "clean",
        column,
        op: { kind: "case", style: verb },
        label: `${verb === "upper" ? "UPPERCASED" : verb === "lower" ? "lowercased" : "Title Cased"} ${columnName}`,
      };
    }
    case "trim": {
      if (normalise(rest) === "all") {
        return {
          kind: "cleanAll",
          op: { kind: "trim" },
          label: "Trimmed every column's values",
        };
      }
      const missing = needsColumn();
      if (missing !== null) return missing;
      return { kind: "clean", column, op: { kind: "trim" }, label: `Trimmed ${columnName}` };
    }
    case "snakecase":
    case "camelcase": {
      return {
        kind: "headerCase",
        style: verb === "snakecase" ? "snake" : "camel",
        label:
          verb === "snakecase"
            ? "Snake-cased all column names"
            : "Camel-cased all column names",
      };
    }
    case "quality": {
      return { kind: "quality", label: "Opened the score details" };
    }
    case "dqreport":
      return { kind: "qualityReport", label: "Building the Excel data-quality report" };
    case "keydup": {
      const parts = rest
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part !== "");
      const indexes: number[] = [];
      const names: string[] = [];
      for (const part of parts) {
        const index = findColumn(part, columns);
        if (index < 0) {
          return {
            kind: "error",
            message: `No column matches “${part}” — separate the key columns with commas, e.g. “keydup order_id, customer_id”.`,
          };
        }
        if (!indexes.includes(index)) {
          indexes.push(index);
          names.push(columns[index]?.name ?? part);
        }
      }
      if (indexes.length === 0) {
        return {
          kind: "error",
          message: "“keydup” needs at least one column, e.g. “keydup order_id, customer_id”.",
        };
      }
      return {
        kind: "keyDuplicates",
        columns: indexes,
        label: `Duplicate rows on (${names.join(", ")})`,
      };
    }
    case "number": {
      const missing = needsColumn();
      if (missing !== null) return missing;
      return {
        kind: "clean",
        column,
        op: { kind: "toNumber", locale: columns[column]?.numberLocale ?? "dot" },
        label: `Converted ${columnName} to numbers`,
      };
    }
    case "date": {
      const missing = needsColumn();
      if (missing !== null) return missing;
      return {
        kind: "clean",
        column,
        op: { kind: "toDate", order: columns[column]?.dateOrder ?? "dmy" },
        label: `Converted ${columnName} to dates`,
      };
    }
    case "datetime": {
      const missing = needsColumn();
      if (missing !== null) return missing;
      return {
        kind: "clean",
        column,
        op: { kind: "toDateTime", order: columns[column]?.dateOrder ?? "dmy" },
        label: `Converted ${columnName} to date & time`,
      };
    }
    case "escape": {
      const missing = needsColumn();
      if (missing !== null) return missing;
      return {
        kind: "clean",
        column,
        op: { kind: "escapeFormulas" },
        label: `Escaped formula-like cells in ${columnName}`,
      };
    }
    case "round": {
      const parts = rest.split(" ").filter((part) => part !== "");
      let decimals = 0;
      if (parts.length > 1 && /^-?\d+$/.test(parts[parts.length - 1] ?? "")) {
        decimals = Number(parts.pop());
      }
      const index = findColumn(parts.join(" "), columns);
      if (index < 0) {
        return { kind: "error", message: "Round needs a column, e.g. “round amount 2”." };
      }
      if (!Number.isFinite(decimals) || Math.abs(decimals) > 12) {
        return { kind: "error", message: "Round needs a decimal count between -12 and 12." };
      }
      return {
        kind: "transform",
        ops: [{ kind: "round", column: index, decimals }],
        label: `Rounded ${columns[index]?.name ?? "column"} to ${decimals} decimal${decimals === 1 ? "" : "s"}`,
      };
    }
    case "fill": {
      const parts = rest.split(" ").filter((part) => part !== "");
      // The column may be several words; try the longest prefix first.
      let index = -1;
      let tail: string[] = [];
      for (let take = parts.length; take >= 1; take--) {
        const candidate = findColumn(parts.slice(0, take).join(" "), columns);
        if (candidate >= 0) {
          index = candidate;
          tail = parts.slice(take);
          break;
        }
      }
      if (index < 0) {
        return { kind: "error", message: "Fill needs a column, e.g. “fill amount median”." };
      }
      const strategy = normalise(tail[0] ?? "median");
      const knownStrategy = ["mean", "median", "mode", "forward", "backward"].includes(strategy);
      const constantValue =
        strategy === "constant" ? (tail[1] ?? "") : (tail[0] ?? "median");
      const op: TransformOp =
        strategy === "mean"
          ? { kind: "impute", column: index, strategy: { kind: "mean" }, groupColumn: null }
          : strategy === "median"
            ? { kind: "impute", column: index, strategy: { kind: "median" }, groupColumn: null }
            : strategy === "mode"
              ? { kind: "impute", column: index, strategy: { kind: "mode" }, groupColumn: null }
              : strategy === "forward"
                ? { kind: "impute", column: index, strategy: { kind: "forward" }, groupColumn: null }
                : strategy === "backward"
                  ? { kind: "impute", column: index, strategy: { kind: "backward" }, groupColumn: null }
                  : {
                      kind: "impute",
                      column: index,
                      strategy: { kind: "constant", value: constantValue },
                      groupColumn: null,
                    };
      return {
        kind: "transform",
        ops: [op],
        label: `Filled missing values in ${columns[index]?.name ?? "column"} (${
          knownStrategy ? strategy : `constant ${constantValue}`
        })`,
      };
    }
    case "split": {
      const onIndex = rest.toLowerCase().indexOf(" on ");
      const columnText = onIndex >= 0 ? rest.slice(0, onIndex).trim() : rest;
      const rawPattern = onIndex >= 0 ? rest.slice(onIndex + 4).trim() : "";
      const pattern =
        rawPattern === "space"
          ? " "
          : rawPattern === "comma"
            ? ","
            : rawPattern === "tab"
              ? "\t"
              : rawPattern;
      const index = findColumn(columnText, columns);
      if (index < 0) {
        return { kind: "error", message: "Split needs a column, e.g. “split name on space”." };
      }
      if (pattern === "") {
        return { kind: "error", message: "Split needs a delimiter, e.g. “split name on ,”." };
      }
      return {
        kind: "transform",
        ops: [
          {
            kind: "splitColumn",
            column: index,
            pattern,
            regex: false,
            dropEmpty: true,
            dropOriginal: false,
            prefix: columns[index]?.name ?? "",
          },
        ],
        label: `Split ${columns[index]?.name ?? "column"} on “${pattern}”`,
      };
    }
    case "explode": {
      const onIndex = rest.toLowerCase().indexOf(" on ");
      const columnText = onIndex >= 0 ? rest.slice(0, onIndex).trim() : rest;
      const rawPattern = onIndex >= 0 ? rest.slice(onIndex + 4).trim() : "";
      const pattern =
        rawPattern === "space" ? " " : rawPattern === "comma" ? "," : rawPattern === "tab" ? "	" : rawPattern === "semicolon" ? ";" : rawPattern;
      const index = findColumn(columnText, columns);
      if (index < 0) {
        return { kind: "error", message: "Explode needs a column, e.g. “explode sports on ;”." };
      }
      if (pattern === "") {
        return { kind: "error", message: "Explode needs a delimiter, e.g. “explode sports on ;”." };
      }
      return {
        kind: "transform",
        ops: [{ kind: "explodeColumn", column: index, pattern, regex: false, trim: true, dropEmpty: true }],
        label: `Explode ${columns[index]?.name ?? "column"} on “${pattern}” into one row per value`,
      };
    }
    case "group": {
      // "group <dimension> sum <measure>" or "group <dimension> count"
      const words = rest.split(" ").filter((word) => word !== "");
      let dimText = words[0] ?? "";
      let aggWord = words[1] ?? "count";
      let measureText = words.slice(2).join(" ");
      // Try longer dimension names first ("start station" + "count").
      if (words.length >= 3 && /^(count|sum|mean|min|max|median)$/.test(words[words.length - 1])) {
        measureText = "";
        aggWord = words[words.length - 1];
        dimText = words.slice(0, -1).join(" ");
      }
      const dimension = Math.max(findColumn(dimText, columns), columnIndex);
      if (dimension < 0) {
        return { kind: "error", message: "Group needs a dimension column, e.g. “group region sum amount”." };
      }
      const aggregates = ["count", "sum", "mean", "min", "max", "median"] as const;
      const aggKey = normalise(aggWord);
      const agg = (aggregates as readonly string[]).includes(aggKey)
        ? (aggKey as (typeof aggregates)[number])
        : "count";
      let measure: number | null = null;
      if (agg !== "count" || measureText !== "") {
        measure = findColumn(measureText, columns);
        if (measure < 0 && columns[dimension] !== undefined) {
          // Default the measure to the first numeric column.
          measure = columns.findIndex(
            (meta, index) => index !== dimension && (meta.type === "integer" || meta.type === "number"),
          );
        }
        if (measure < 0) {
          return { kind: "error", message: `No measure column found for “${agg}”.` };
        }
      }
      const measureName =
        measure !== null && measure >= 0 ? columns[measure]?.name ?? "" : "rows";
      return {
        kind: "transform",
        ops: [{ kind: "groupBy", dimension, measure, aggregate: agg }],
        label: `Grouped by ${columns[dimension]?.name ?? "?"}: ${agg} of ${measureName}`,
      };
    }
    case "dedupe": {
      const dedupeRest = normalise(rest);
      const keep = dedupeRest.includes("last")
        ? "last"
        : dedupeRest.includes("all")
          ? "none"
          : "first";
      return {
        kind: "dedupe",
        keep,
        label: `Removed duplicate rows (${keep === "first" ? "keep first" : keep === "last" ? "keep last" : "all copies"})`,
      };
    }
    case "drop": {
      const missing = needsColumn();
      if (missing !== null) return missing;
      return {
        kind: "transform",
        ops: [{ kind: "drop", column }],
        label: `Dropped ${columnName}`,
      };
    }
    case "clean":
      return { kind: "openClean", column: columnIndex >= 0 ? columnIndex : undefined, label: "Opened Clean" };
    case "nulls":
      return { kind: "openClean", tab: "nulls", column: columnIndex >= 0 ? columnIndex : undefined, label: "Opened the missing-value review" };
    case "transform":
      return { kind: "openTransform", label: "Opened Transform" };
    case "export":
      return { kind: "export", label: "Opened Export" };
    case "views":
      return { kind: "views", label: "Opened Pivot View" };
    case "timeseries": {
      const dateType = columns.findIndex(
        (meta) => meta.type === "date" || meta.type === "datetime",
      );
      const dateIndex =
        dateType >= 0
          ? dateType
          : columns.findIndex((meta) =>
              meta.suggestions.some((suggestion) => suggestion.kind === "date"),
            );
      const valueType = columns.findIndex(
        (meta) => meta.type === "integer" || meta.type === "number",
      );
      const valueIndex =
        valueType >= 0
          ? valueType
          : columns.findIndex((meta) =>
              meta.suggestions.some((suggestion) => suggestion.kind === "number"),
            );
      if (dateIndex < 0) {
        return {
          kind: "error",
          message: "No date-like column found — convert the time column to dates first.",
        };
      }
      if (valueIndex < 0) {
        return {
          kind: "error",
          message: "No numeric measure found — convert the measure column to numbers first.",
        };
      }
      return {
        kind: "prepareTimeSeries",
        dateColumn: dateIndex,
        dateOrder: columns[dateIndex].dateOrder ?? "dmy",
        valueColumn: valueIndex,
        valueLocale: columns[valueIndex].numberLocale ?? "dot",
        label: `Prepared time series: ${columns[dateIndex].name} × ${columns[valueIndex].name}`,
      };
    }
    case "melt": {
      const keepMatch = rest.match(/^keep\s+(.+)$/i);
      const ids: number[] = [];
      if (keepMatch !== null) {
        for (const part of keepMatch[1].split(",").map((value) => value.trim())) {
          if (part === "") continue;
          const index = findColumn(part, columns);
          if (index < 0) {
            return {
              kind: "error",
              message: `No column matches “${part}” — use “melt keep region, year”.`,
            };
          }
          if (!ids.includes(index)) ids.push(index);
        }
        if (ids.length === 0) {
          return { kind: "error", message: "Melt needs at least one ID column after “keep”." };
        }
      } else if (rest !== "" && rest !== "all") {
        return {
          kind: "error",
          message: "Use “melt” for every column or “melt keep region, year”.",
        };
      }
      return {
        kind: "transform",
        ops: [
          {
            kind: "melt",
            idVars: ids,
            valueVars: [],
            varName: "variable",
            valueName: "value",
          },
        ],
        label:
          ids.length === 0
            ? "Melted every column into variable/value rows"
            : `Melted the remaining columns, keeping ${ids
                .map((index) => columns[index]?.name ?? "?")
                .join(", ")} as IDs`,
      };
    }
    case "combine": {
      const detected = autoCombineParts(columns);
      if (detected === null) {
        return {
          kind: "error",
          message: "No split date parts found — name them Year, Month and Day (and optionally Hour/Minute).",
        };
      }
      return {
        kind: "transform",
        ops: [
          {
            kind: "combineDate",
            parts: detected.parts,
            output: detected.output,
            outputName: detected.outputName,
            order: "auto",
            timeZone: "naive",
            dropParts: false,
          },
        ],
        label: `Combined ${detected.parts.length} date/time parts into ${detected.outputName}`,
      };
    }
    case "knn": {
      const words = rest.split(" ").filter((word) => word !== "");
      let k = 5;
      if (words.length > 1 && /^\d+$/.test(words[words.length - 1] ?? "")) {
        k = Number(words.pop());
      }
      const target = splitColumnPrefix(words.join(" "), columns);
      if (target === null) {
        return { kind: "error", message: "KNN needs a numeric column, e.g. “knn amount 5”." };
      }
      if (
        columns[target.index]?.type !== "integer" &&
        columns[target.index]?.type !== "number"
      ) {
        return { kind: "error", message: `“${target.name}” is not numeric — KNN fills numeric columns.` };
      }
      const predictors = columns
        .map((meta, index) => ({ meta, index }))
        .filter(
          (entry) =>
            entry.index !== target.index &&
            (entry.meta.type === "integer" || entry.meta.type === "number"),
        )
        .map((entry) => entry.index);
      if (predictors.length === 0) {
        return { kind: "error", message: "KNN needs at least one other numeric predictor column." };
      }
      if (!Number.isFinite(k) || k < 1 || k > 100) {
        return { kind: "error", message: "KNN neighbours must be between 1 and 100." };
      }
      return {
        kind: "transform",
        ops: [{ kind: "knn", fill: [target.index], predictors, k }],
        label: `KNN-filled ${target.name} from ${predictors.length} numeric predictor${predictors.length === 1 ? "" : "s"} (k=${k})`,
      };
    }
    case "splitregex": {
      const onIndex = rest.toLowerCase().indexOf(" on ");
      const columnText = onIndex >= 0 ? rest.slice(0, onIndex).trim() : rest;
      const pattern = onIndex >= 0 ? rest.slice(onIndex + 4).trim() : "";
      const index = findColumn(columnText, columns);
      if (index < 0 || pattern === "") {
        return {
          kind: "error",
          message: "Use “splitregex notes on \\d+” (a column and a regex pattern).",
        };
      }
      return {
        kind: "transform",
        ops: [
          {
            kind: "splitColumn",
            column: index,
            pattern,
            regex: true,
            dropEmpty: true,
            dropOriginal: false,
            prefix: columns[index]?.name ?? "",
          },
        ],
        label: `Split ${columns[index]?.name ?? "column"} on regex /${pattern}/`,
      };
    }
    case "repair": {
      const missing = needsColumn();
      if (missing !== null) return missing;
      if (
        columns[column]?.type !== "integer" &&
        columns[column]?.type !== "number"
      ) {
        return { kind: "error", message: `“${columnName}” is not numeric — repair works on numeric columns.` };
      }
      return {
        kind: "clean",
        column,
        op: { kind: "repairDecimal", locale: columns[column]?.numberLocale ?? "dot" },
        label: `Repaired mixed decimal conventions in ${columnName}`,
      };
    }
    case "replace": {
      const withIndex = rest.toLowerCase().lastIndexOf(" with ");
      if (withIndex < 0) {
        return {
          kind: "error",
          message: "Use “replace notes \"old\" with \"new\"”.",
        };
      }
      const left = rest.slice(0, withIndex).trim();
      const replacement = unquote(rest.slice(withIndex + 6).trim());
      const target = splitColumnPrefix(left, columns);
      if (target === null) {
        return { kind: "error", message: "Replace needs a column, e.g. “replace notes \"old\" with \"new\"”." };
      }
      const find = unquote(target.rest);
      if (find === "") {
        return { kind: "error", message: "Replace needs text to find, e.g. “replace notes \"old\" with \"new\"”." };
      }
      return {
        kind: "clean",
        column: target.index,
        op: { kind: "replace", find, replacement, ignoreCase: false },
        label: `Replaced “${find}” in ${target.name}`,
      };
    }
    case "type": {
      const target = splitColumnPrefix(rest, columns);
      if (target === null) {
        return { kind: "error", message: "Type needs a column and a type, e.g. “type amount number”." };
      }
      const aliases: Record<string, ColumnType> = {
        text: "string",
        string: "string",
        category: "category",
        integer: "integer",
        int: "integer",
        number: "number",
        numeric: "number",
        date: "date",
        datetime: "datetime",
        "date time": "datetime",
        time: "time",
        duration: "duration",
        boolean: "boolean",
        bool: "boolean",
        identifier: "identifier",
        id: "identifier",
      };
      const type = aliases[normalise(target.rest)];
      if (type === undefined) {
        return { kind: "error", message: `Unknown type “${target.rest}”. Try text, number, date, datetime, category, boolean or identifier.` };
      }
      return { kind: "type", column: target.index, type, label: `Changed ${target.name} to ${type}` };
    }
    case "rename": {
      const toIndex = rest.toLowerCase().lastIndexOf(" to ");
      if (toIndex >= 0) {
        const left = rest.slice(0, toIndex).trim();
        const name = unquote(rest.slice(toIndex + 4).trim());
        const target = splitColumnPrefix(left, columns);
        if (target !== null && name !== "") {
          return { kind: "rename", column: target.index, name, label: `Renamed ${target.name} to ${name}` };
        }
      }
      const target = splitColumnPrefix(rest, columns);
      const name = target === null ? "" : unquote(target.rest);
      if (target === null || name === "") {
        return { kind: "error", message: "Use “rename notes memo”." };
      }
      return { kind: "rename", column: target.index, name, label: `Renamed ${target.name} to ${name}` };
    }
    case "sort": {
      if (normalise(rest) === "none") {
        return { kind: "sort", column: -1, dir: 0, label: "Cleared the sort order" };
      }
      const target = splitColumnPrefix(rest, columns);
      if (target === null) {
        return { kind: "error", message: "Sort needs a column, e.g. “sort amount desc” or “sort none”." };
      }
      const direction = normalise(target.rest);
      if (direction !== "" && direction !== "asc" && direction !== "ascending" && direction !== "desc" && direction !== "descending") {
        return { kind: "error", message: "Sort direction must be asc or desc." };
      }
      const dir = direction === "desc" || direction === "descending" ? -1 : 1;
      return { kind: "sort", column: target.index, dir, label: `Sorted ${target.name} ${dir === -1 ? "descending" : "ascending"}` };
    }
    case "filter": {
      const target = splitColumnPrefix(rest, columns);
      if (target === null) {
        return { kind: "error", message: "Filter needs a column, e.g. “filter region active”." };
      }
      let mode: "contains" | "exact" | "fuzzy" | "phonetic" = "contains";
      let query = target.rest;
      const modeMatch = query.match(/^(exact|contains|fuzzy|phonetic|sounds like)\s+([\s\S]+)$/i);
      if (modeMatch !== null) {
        mode = modeMatch[1].toLowerCase() === "sounds like" ? "phonetic" : (modeMatch[1].toLowerCase() as typeof mode);
        query = modeMatch[2];
      }
      query = unquote(query);
      if (query === "") {
        return { kind: "error", message: "Filter needs a value, e.g. “filter region active”." };
      }
      const range = query.match(/^(-?\d+(?:\.\d+)?)?\.\.(-?\d+(?:\.\d+)?)?$/);
      if (
        range !== null &&
        (range[1] !== undefined || range[2] !== undefined) &&
        (columns[target.index]?.type === "integer" || columns[target.index]?.type === "number")
      ) {
        const min = range[1] === undefined ? null : Number(range[1]);
        const max = range[2] === undefined ? null : Number(range[2]);
        return {
          kind: "filter",
          column: target.index,
          filter: { kind: "range", min, max },
          label: `Filtered ${target.name} to ${range[1] ?? "…"}..${range[2] ?? "…"}`,
        };
      }
      return {
        kind: "filter",
        column: target.index,
        filter: { kind: "text", mode, query },
        label: `Filtered ${target.name} — ${mode} “${query}”`,
      };
    }
    case "clear":
      if (rest !== "" && normalise(rest) !== "filters") {
        return { kind: "error", message: "Use “clear filters”." };
      }
      return { kind: "clearFilters", label: "Cleared every filter" };
    case "merge": {
      const target = splitColumnPrefix(rest, columns);
      if (target === null) {
        return { kind: "error", message: "Merge needs a category column, e.g. “merge region”." };
      }
      if (columns[target.index]?.type !== "category") {
        return { kind: "error", message: `“${target.name}” is not a category column.` };
      }
      return { kind: "merge", column: target.index, label: `Opened merge for ${target.name}` };
    }
    case "chart": {
      if (rest === "") return { kind: "chart", label: "Opened Chart" };
      const target = splitColumnPrefix(rest, columns);
      if (target === null) {
        return { kind: "error", message: "Chart needs a column, e.g. “chart region”." };
      }
      return { kind: "chart", column: target.index, label: `Added a chart for ${target.name}` };
    }
    case "table":
      return { kind: "openView", view: "table", label: "Opened Table" };
    case "overview":
      return { kind: "openView", view: "overview", label: "Opened Overview" };
    case "outliers":
      return { kind: "openView", view: "outliers", label: "Opened Outliers" };
    case "relationships":
      return { kind: "openView", view: "relationships", label: "Opened Relationships" };
    case "map":
      return { kind: "openView", view: "map", label: "Opened Map" };
    case "forecast":
      return { kind: "openView", view: "timeseries", label: "Opened Time Series" };
    case "shuffle":
      return { kind: "shuffle", label: "Shuffled the rows" };
    case "copy":
      return { kind: "copy", label: "Copied the filtered rows" };
    case "tiles":
      return { kind: "tiles", label: "Toggled Info Tiles" };
    case "dropempty": {
      const emptyColumns = columns
        .map((meta, index) => ({ meta, index }))
        .filter((entry) => entry.meta.stats.distinct === 0 && entry.meta.stats.nulls > 0)
        .map((entry) => entry.index)
        .sort((a, b) => b - a);
      if (emptyColumns.length === 0) {
        return { kind: "error", message: "No columns are empty in every row." };
      }
      return {
        kind: "transform",
        ops: emptyColumns.map((column) => ({ kind: "drop" as const, column })),
        label: `Dropped ${emptyColumns.length} empty column${emptyColumns.length === 1 ? "" : "s"}`,
      };
    }
    case "headercase": {
      const styles: Record<string, HeaderCaseStyle> = {
        snake: "snake",
        "snake case": "snake",
        camel: "camel",
        "camel case": "camel",
        title: "title",
        lower: "lower",
        upper: "upper",
        keep: "keep",
      };
      const style = styles[normalise(rest)];
      if (style === undefined) {
        return { kind: "error", message: "Header case needs snake, camel, title, lower or upper." };
      }
      return { kind: "headerCase", style, label: `Normalised column names (${style})` };
    }
    case "stats":
      return { kind: "stats", label: "Opened the Stats Report" };
    case "recipe":
      return { kind: "recipe", label: "Opened Recipe" };
    case "winsorize": {
      const words = rest.split(" ").filter((word) => word !== "");
      let percent = 1;
      if (words.length > 1 && /^\d+(?:\.\d+)?$/.test(words[words.length - 1] ?? "")) {
        percent = Number(words.pop());
      }
      const target = splitColumnPrefix(words.join(" "), columns);
      if (target === null) {
        return { kind: "error", message: "Winsorize needs a numeric column, e.g. “winsorize amount 1”." };
      }
      if (
        columns[target.index]?.type !== "integer" &&
        columns[target.index]?.type !== "number"
      ) {
        return { kind: "error", message: `“${target.name}” is not numeric — winsorize works on numeric columns.` };
      }
      if (percent <= 0 || percent >= 50) {
        return { kind: "error", message: "Winsorize percentile must be between 0 and 50." };
      }
      return {
        kind: "transform",
        ops: [{ kind: "winsorize", column: target.index, percent }],
        label: `Winsorised ${target.name} at ${percent}% / ${100 - percent}%`,
      };
    }
    case "limit":
      return parseLimit(rest, columns);
    case "flag": {
      const target = splitColumnPrefix(rest, columns);
      if (target === null) {
        return { kind: "error", message: "Flag needs a numeric column, e.g. “flag amount”." };
      }
      if (
        columns[target.index]?.type !== "integer" &&
        columns[target.index]?.type !== "number"
      ) {
        return { kind: "error", message: `“${target.name}” is not numeric — flag works on numeric columns.` };
      }
      return {
        kind: "transform",
        ops: [{ kind: "flagAnomalies", column: target.index }],
        label: `Added an outlier flag for ${target.name}`,
      };
    }
    case "help":
      return { kind: "help", label: "Opened Help" };
    case "theme": {
      const preference = normalise(rest);
      if (preference !== "auto" && preference !== "light" && preference !== "dark") {
        return { kind: "error", message: "Theme needs auto, light or dark — “theme dark”." };
      }
      return { kind: "theme", preference, label: `Set theme to ${preference}` };
    }
    case "goto":
      if (rest.trim() === "") return { kind: "error", message: "Go to where? “goto 250”, “goto -1”, “goto file 1234” or a column name." };
      return { kind: "goto", target: rest.trim(), label: `Went to ${rest.trim()}` };
    case "reverse":
      return { kind: "reverse", label: "Reversed the Table's order" };
    case "addcolumn": {
      // "total = [Price] * [Qty]", "= [Price] * [Qty]" or just a name.
      const text = rest.trim();
      const eq = text.indexOf("=");
      const name = (eq >= 0 ? text.slice(0, eq) : text).trim();
      const formula = eq >= 0 ? text.slice(eq + 1).trim() : "";
      return { kind: "addColumn", name: name || undefined, formula: formula || undefined, label: "Opened New column" };
    }
    case "head":
    case "tail": {
      const arg = normalise(rest);
      if (arg === "all" || arg === "off" || arg === "none") return { kind: "rowLimit", limit: null, label: "Showing all rows" };
      const n = arg === "" ? 10 : Number(arg.replace(/[,_ ]/g, ""));
      if (!Number.isFinite(n) || n < 1) return { kind: "error", message: `How many rows? “${verb} 100”, or “${verb} all” for every row.` };
      return { kind: "rowLimit", limit: { from: verb, n: Math.floor(n) }, label: `Kept the ${verb === "head" ? "first" : "last"} ${Math.floor(n)} rows` };
    }
    default:
      return { kind: "error", message: `Unrecognised command “${verb}”.` };
  }
}

/** Commands that take something after the column, which the palette suggests once the column is written. */
const ARG_VERBS = new Set(["round", "sort", "fill", "filter", "type"]);

/** The words after a column that name it exactly (case and _ ignored), longest first, and what follows. */
function exactColumnPrefix(text: string, columns: readonly ColumnMeta[]): { index: number; rest: string } | null {
  const words = text.trim().split(/\s+/).filter((word) => word !== "");
  for (let take = words.length; take >= 1; take--) {
    const candidate = normalise(words.slice(0, take).join(" "));
    const index = columns.findIndex((meta) => normalise(meta.name) === candidate);
    if (index >= 0) return { index, rest: words.slice(take).join(" ") };
  }
  return null;
}

const shortNumber = (value: number): string => value.toLocaleString(undefined, { maximumFractionDigits: 6 });

/** What can follow “verb [column] ”, worked out from the column itself, each with a one-line why. */
function argumentOptions(verb: string, meta: ColumnMeta): { arg: string; hint: string }[] {
  const numeric = meta.type === "integer" || meta.type === "number";
  switch (verb) {
    case "round": {
      const sample = meta.stats.mean ?? meta.stats.max;
      return [0, 1, 2].map((decimals) => ({
        arg: String(decimals),
        hint:
          sample === null
            ? `${decimals} decimal${decimals === 1 ? "" : "s"}`
            : `${decimals} decimal${decimals === 1 ? "" : "s"} — ${shortNumber(sample)} → ${sample.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`,
      }));
    }
    case "sort":
      return [
        { arg: "asc", hint: numeric ? "Smallest first" : meta.type === "date" || meta.type === "datetime" ? "Oldest first" : "A to Z" },
        { arg: "desc", hint: numeric ? "Largest first" : meta.type === "date" || meta.type === "datetime" ? "Newest first" : "Z to A" },
      ];
    case "fill": {
      const common = meta.stats.topValues[0]?.label;
      const mode = { arg: "mode", hint: common === undefined ? "The most common value" : `The most common value — “${common}”` };
      const fromRows = [
        { arg: "forward", hint: "The value above (for ordered data)" },
        { arg: "backward", hint: "The value below" },
        { arg: "constant", hint: "One value you type — “fill … constant 0”" },
      ];
      return numeric
        ? [
            { arg: "median", hint: "The middle value — not pulled by outliers" },
            { arg: "mean", hint: meta.stats.mean === null ? "The average" : `The average — ${shortNumber(meta.stats.mean)}` },
            mode,
            ...fromRows,
          ]
        : [mode, ...fromRows];
    }
    case "filter": {
      if (numeric && meta.stats.min !== null && meta.stats.max !== null) {
        return [{ arg: `${meta.stats.min}..${meta.stats.max}`, hint: "A range — edit either end; leave one out for open-ended" }];
      }
      const labels = meta.categories?.labels ?? meta.stats.topValues.map((top) => top.label);
      const counts = meta.categories?.counts ?? meta.stats.topValues.map((top) => top.count);
      return labels
        .map((label, index) => ({ label, count: counts[index] ?? 0 }))
        // Blank cells are not a value to type; “filter … blank” lives in the filter panel.
        .filter((entry) => entry.label !== "" && entry.label !== "(empty)" && !isNullToken(entry.label))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8)
        .map((entry) => ({
          arg: /\s/.test(entry.label) ? `"${entry.label}"` : entry.label,
          hint: `${entry.count.toLocaleString()} ${entry.count === 1 ? "row" : "rows"}`,
        }));
    }
    case "type":
      return (["number", "integer", "date", "datetime", "category", "text", "boolean"] as const)
        .filter((type) => !(type === "text" ? meta.type === "string" : meta.type === type))
        .map((type) => ({ arg: type, hint: `Change “${meta.name}” to ${type === "text" ? "text" : type}` }));
    default:
      return [];
  }
}

/** What a column name typed on its own offers, in this order; the ones with something to act on rise to the top. */
const COLUMN_FIRST = [
  "fill", "flag", "winsorize", "limit", "merge", "sort", "filter", "chart", "round", "trim", "upper", "lower", "title",
  "date", "number", "rename", "type", "split", "replace", "drop",
];

/** Whether a suggestion still wants something after its column (taking it adds a space so those show next). */
export function takesArgument(usage: string): boolean {
  const verb = usage.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  return ARG_VERBS.has(verb) && usage.trimEnd().endsWith("]");
}

/** Suggestions for the palette: every command, best prefix match first. */
export function commandSuggestions(
  input: string,
  columns: readonly ColumnMeta[],
  limit = 8,
  context: { cursorColumn?: number | null } = {},
): CommandSuggestion[] {
  const text = input.trim();
  const cursor = context.cursorColumn ?? null;
  // Examples pick the column a verb would do most for: the selected one, then one with something to act on
  // (missing cells for "fill", outliers for "flag"), never an ID for maths, then the file's order.
  const ranked = (verb: string) => rankColumns(verb, columns, columnFitsVerb, cursor);
  const pickColumn = (verb: string): string => ranked(verb)[0]?.meta.name ?? columns[0]?.name ?? "amount";
  const pickTextColumn = (): string => {
    const textish = (meta: ColumnMeta): boolean =>
      meta.type === "string" || meta.type === "category" || meta.type === "identifier";
    const selected = cursor === null ? undefined : columns[cursor];
    if (selected !== undefined && textish(selected)) return selected.name;
    return columns.find(textish)?.name ?? columns[0]?.name ?? "notes";
  };
  const specialExample = (name: string): string | null => {
    switch (name) {
      case "keydup":
        return `keydup ${bracket(columns[0]?.name ?? "order_id")}, ${bracket(columns[1]?.name ?? "customer_id")}`;
      case "melt":
        return `melt keep ${bracket(columns[0]?.name ?? "region")}`;
      case "combine":
        return "combine dates";
      case "knn":
        return `knn ${bracket(pickColumn("knn"))} 5`;
      case "splitregex":
        return `splitregex ${bracket(pickColumn("splitregex"))} on \\d+`;
      case "replace":
        return `replace ${bracket(pickColumn("replace"))} "old" with "new"`;
      case "type":
        return `type ${bracket(pickTextColumn())} number`;
      case "rename":
        return `rename ${bracket(pickColumn("rename"))} renamed`;
      case "sort":
        return `sort ${bracket(pickColumn("sort"))} desc`;
      case "filter":
        return `filter ${bracket(pickTextColumn())} active`;
      case "clear":
        return "clear filters";
      case "merge":
        return `merge ${bracket(pickColumn("merge"))}`;
      case "chart":
        return `chart ${bracket(pickTextColumn())}`;
      case "headercase":
        return "headercase snake";
      case "dropempty":
        return "dropempty";
      case "winsorize":
        return `winsorize ${bracket(pickColumn("winsorize"))} 1`;
      case "limit":
        return `limit ${bracket(pickColumn("limit"))} max 100`;
      case "flag":
        return `flag ${bracket(pickColumn("flag"))}`;
      case "theme":
        return "theme dark";
      case "goto":
        return "goto -1";
      default:
        return null;
    }
  };
  const example = (name: string): string =>
    specialExample(name) ?? (COLUMN_VERBS.has(name) ? `${name} ${bracket(pickColumn(name))}` : name);
  // A column command's hint ends with why its example column was picked ("45 missing", "selected column").
  const noted: { suggestion: CommandSuggestion; acts: boolean }[] = VERBS.map((verb) => {
    const usage = example(verb.name);
    const top = COLUMN_VERBS.has(verb.name) && !TEXT_PICKED.has(verb.name) ? ranked(verb.name)[0] : undefined;
    const note = top === undefined ? "" : fitNote(top);
    return {
      suggestion: { usage, hint: note === "" ? verb.hint : `${verb.hint} · ${note}`, command: parseCommand(usage, columns) },
      acts: top !== undefined && top.fit.score > 0,
    };
  });
  const base = noted.map((entry) => entry.suggestion);
  const text2 = normalise(text);
  // Opened empty, the commands with something real to act on in this table come first.
  if (text2 === "") return [...noted.filter((e) => e.acts), ...noted.filter((e) => !e.acts)].map((e) => e.suggestion).slice(0, limit);

  // Verb + column + space: suggest what comes next (decimals, direction, method, values, type).
  const head = splitVerb(unbracketColumns(input, columns));
  if (head !== null && ARG_VERBS.has(head.verb)) {
    const target = exactColumnPrefix(head.rest, columns);
    const meta = target === null ? undefined : columns[target.index];
    if (target !== null && meta !== undefined && (target.rest !== "" || /\s$/.test(input))) {
      const typed = normalise(target.rest.replace(/"/g, ""));
      const args = argumentOptions(head.verb, meta)
        .filter((option) => normalise(option.arg.replace(/"/g, "")).startsWith(typed))
        .slice(0, limit)
        .map((option) => {
          const usage = `${head.verb} ${bracket(meta.name)} ${option.arg}`;
          return { usage, hint: option.hint, command: parseCommand(usage, columns) };
        });
      if (args.length > 0) return args;
    }
  }

  // Verb + partial column: complete against every matching column of the
  // right type, so any column name can be finished from the palette.
  const prefix = longestVerbPrefix(text);
  if (prefix !== null && COLUMN_VERBS.has(prefix.verb)) {
    const rest = text2.slice(prefix.length).replace(/[[\]]/g, "").trim();
    const hint = VERBS.find((verb) => verb.name === prefix.verb)?.hint ?? "";
    // "<verb> all" applies a value clean to every column at once.
    if (rest === "all" && ALL_VERBS.has(prefix.verb)) {
      const usage = `${prefix.verb} all`;
      return [
        {
          usage,
          hint: `${hint} · every column`,
          command: parseCommand(usage, columns),
        },
      ];
    }
    // Name match first (what was typed), then the ranking: selected, something to act on, file order.
    const completions = ranked(prefix.verb)
      .map((entry, order) => ({ entry, order, score: columnMatchScore(normalise(entry.meta.name), rest) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => (rest === "" ? 0 : b.score - a.score) || a.order - b.order)
      .slice(0, limit)
      .map(({ entry }) => {
        const usage = `${prefix.verb} ${bracket(entry.meta.name)}`;
        const note = fitNote(entry);
        return {
          usage,
          hint: note === "" ? hint : `${hint} · ${note}`,
          command: parseCommand(usage, columns),
        };
      });
    if (completions.length > 0) return completions;
  }

  // A column name on its own lists what can be done to it: the commands with something to act on first, and
  // none that would change nothing (“fill” on a column with nothing missing).
  const columnActions: CommandSuggestion[] = [];
  if (prefix === null) {
    const needle = text2.replace(/[[\]]/g, "").trim();
    const hits = columns
      .map((meta, index) => ({ meta, index, score: columnMatchScore(normalise(meta.name), needle) }))
      .filter((hit) => hit.score >= 60 && hit.meta.role !== "provenance")
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, 2);
    for (const hit of hits) {
      const offers = COLUMN_FIRST.filter((verb) => columnFitsVerb(verb, hit.meta))
        .map((verb, order) => ({ verb, order, fit: columnBenefit(verb, hit.meta) }))
        .filter((offer) => offer.fit.score >= 0)
        .sort((a, b) => Number(b.fit.score > 0) - Number(a.fit.score > 0) || a.order - b.order);
      for (const offer of offers) {
        const usage = `${offer.verb} ${bracket(hit.meta.name)}`;
        const hint = VERBS.find((verb) => verb.name === offer.verb)?.hint ?? "";
        columnActions.push({
          usage,
          hint: offer.fit.reason === "" ? hint : `${hint} · ${offer.fit.reason}`,
          command: parseCommand(usage, columns),
        });
      }
    }
  }

  const scored = base
    .map((suggestion) => {
      const usage = normalise(suggestion.usage);
      const verb = normalise(suggestion.usage.split(" ")[0] ?? "");
      let score = -1;
      if (verb.startsWith(text2)) score = 100 - verb.length;
      else if (verb.includes(text2)) score = 60;
      else if (usage.includes(text2)) score = 40;
      return { suggestion, score };
    })
    // When the text names a column, its own list below says it better than examples that happen to mention it.
    .filter((entry) => entry.score >= (columnActions.length > 0 ? 60 : 0))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.suggestion);
  if (scored.length > 0 || columnActions.length > 0) {
    const seen = new Set<string>();
    return [...scored, ...columnActions].filter((s) => !seen.has(s.usage) && seen.add(s.usage) !== undefined).slice(0, limit);
  }
  const parsed = parseCommand(text, columns);
  return [{ usage: text, hint: parsed.kind === "error" ? parsed.message : "Run this command", command: parsed }];
}

/**
 * A suggestion's text with each bracketed column set apart from the action words: the brackets dimmed and the
 * name in the column colour, so “trim [city]” reads as an action and the column it acts on.
 */
export function usageParts(usage: string, columns: readonly ColumnMeta[]): (Node | string)[] {
  const names = new Set(columns.map((column) => column.name.trim().toLowerCase()));
  const parts: (Node | string)[] = [];
  let at = 0;
  for (const match of usage.matchAll(/\[([^\]]+)\]/g)) {
    const start = match.index ?? 0;
    if (!names.has((match[1] ?? "").trim().toLowerCase())) continue;
    if (start > at) parts.push(usage.slice(at, start));
    parts.push(
      el("span", { class: "command-col" }, [
        el("span", { class: "command-bracket", "aria-hidden": "true" }, ["["]),
        match[1] ?? "",
        el("span", { class: "command-bracket", "aria-hidden": "true" }, ["]"]),
      ]),
    );
    at = start + match[0].length;
  }
  if (at < usage.length) parts.push(usage.slice(at));
  return parts;
}

/**
 * The rest of the highlighted suggestion after what has been typed, shown in grey inside the input. Brackets
 * may be left out while typing (“trim nei” → “ghbourhood”); accepting writes the suggestion in full. Empty when
 * the suggestion does not continue the text.
 */
export function ghostRest(value: string, usage: string): string {
  if (value.trim() === "") return "";
  const typed = value.toLowerCase();
  if (usage.toLowerCase().startsWith(typed)) return usage.slice(value.length);
  const plain = usage.replace(/[[\]]/g, "");
  if (!value.includes("[") && plain.toLowerCase().startsWith(typed)) return plain.slice(value.length);
  return "";
}

/** The command the bar would suggest first for this table (a real column, something to act on when there is one). */
export function commandExample(columns: readonly ColumnMeta[]): string | null {
  return columns.length === 0 ? null : (commandSuggestions("", columns, 1)[0]?.usage ?? null);
}

export interface CommandBarOptions {
  columns(): readonly ColumnMeta[];
  /** The column the table's cursor is in, which suggestions put first; null when there is none. */
  cursorColumn?(): number | null;
  /** Text to open with, already typed (a page's fix button: “combine dates”). */
  initial?: string;
  onRun(command: ParsedCommand): void;
}

/**
 * Ctrl/Cmd+K palette: one input, live suggestions and Enter to run. Commands
 * apply immediately (with Undo in the Recipe) or open the matching panel.
 */
export function openCommandBar(options: CommandBarOptions): void {
  const overlay = el("div", { class: "modal-overlay command-overlay" });
  const modal = el("div", { class: "command-modal", role: "dialog", "aria-label": "Enter a command" });
  const input = el("input", {
    class: "command-input",
    type: "text",
    placeholder: "Type a command",
    spellcheck: "false",
    "aria-label": "Command",
  }) as HTMLInputElement;
  const list = el("div", { class: "command-list" });
  // The grey completion sits behind the input, in the same type and position, and never takes a click.
  const ghostTyped = el("span", { class: "command-ghost-typed" });
  const ghostRestEl = el("span", { class: "command-ghost-rest" });
  const ghost = el("div", { class: "command-ghost", "aria-hidden": "true" }, [ghostTyped, ghostRestEl]);
  modal.append(el("div", { class: "command-input-wrap" }, [ghost, input]), list);
  let ghostText = "";
  const syncGhost = (): void => {
    const top = suggestions[active];
    const atEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
    ghostText = top === undefined || !atEnd || input.scrollWidth > input.clientWidth ? "" : ghostRest(input.value, top.usage);
    const style = getComputedStyle(input);
    ghost.style.font = style.font;
    ghost.style.letterSpacing = style.letterSpacing;
    ghost.style.padding = style.padding;
    ghost.style.borderWidth = style.borderWidth;
    ghostTyped.textContent = input.value;
    ghostRestEl.textContent = ghostText;
  };
  /** Takes the highlighted suggestion into the input, as Tab always has. */
  const accept = (): void => {
    const usage = suggestions[active]?.usage;
    if (usage !== undefined) input.value = takesArgument(usage) ? `${usage} ` : usage;
    active = 0;
    render();
  };
  overlay.append(modal);

  let suggestions: CommandSuggestion[] = [];
  let active = 0;
  let confirming = false;

  const close = (): void => {
    overlay.remove();
    document.removeEventListener("keydown", onKey, true);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (confirming) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  const render = (): void => {
    const state = commandState(input.value, options.columns());
    input.classList.toggle("verb-ok", state === "verb");
    input.classList.toggle("ready", state === "ready");
    suggestions = commandSuggestions(
      input.value,
      options.columns(),
      input.value.trim() === "" ? 50 : 8,
      { cursorColumn: options.cursorColumn?.() ?? null },
    );
    active = Math.min(active, Math.max(0, suggestions.length - 1));
    list.replaceChildren();
    suggestions.forEach((suggestion, index) => {
      const row = el(
        "button",
        {
          class: `command-item${index === active ? " active" : ""}`,
          type: "button",
        },
        [],
      ) as HTMLButtonElement;
      row.append(
        el("span", { class: "command-usage" }, usageParts(suggestion.usage, options.columns())),
        el("span", { class: "command-hint" }, [suggestion.hint]),
      );
      row.addEventListener("click", () => {
        // An unfinished command (“filter [price]” needs a value) goes into the input to be finished.
        if (suggestion.command.kind === "error") {
          active = index;
          accept();
          input.focus();
        } else runConfirmed(suggestion.command);
      });
      list.append(row);
    });
    // Opened empty, the hint names a real command for this table.
    const first = suggestions[0]?.usage;
    input.placeholder = input.value === "" && first !== undefined ? `Type a command, e.g. ${first}` : "Type a command";
    syncGhost();
  };

  const run = (command: ParsedCommand): void => {
    close();
    options.onRun(command);
  };

  /**
   * Data-changing commands ask first ("did you mean…"), so a stray Enter can
   * never silently change the table; panels and exports open directly.
   */
  const runConfirmed = (command: ParsedCommand): void => {
    const changesData =
      command.kind === "clean" ||
      command.kind === "cleanAll" ||
      command.kind === "headerCase" ||
      command.kind === "keyDuplicates" ||
      command.kind === "transform" ||
      command.kind === "dedupe" ||
      command.kind === "prepareTimeSeries" ||
      command.kind === "type" ||
      command.kind === "rename";
    if (!changesData) {
      run(command);
      return;
    }
    confirming = true;
    void openConfirm({
      title: "Apply this step?",
      body: `“${input.value.trim()}” → ${command.label}. Every step is undoable from the Recipe.`,
      confirmLabel: "Apply",
    }).then((ok) => {
      confirming = false;
      if (ok) run(command);
      else input.focus();
    });
  };

  input.addEventListener("input", () => {
    active = 0;
    render();
  });
  // Moving the caret off the end hides the completion; back at the end it returns.
  input.addEventListener("keyup", syncGhost);
  input.addEventListener("click", syncGhost);
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      active = Math.min(active + 1, suggestions.length - 1);
      render();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      active = Math.max(active - 1, 0);
      render();
    } else if (event.key === "Tab" && suggestions.length > 0) {
      // Tab accepts the highlighted suggestion into the input.
      event.preventDefault();
      accept();
    } else if (event.key === "ArrowRight" && ghostText !== "") {
      // → at the end of the text takes the grey completion, as in a browser's address bar.
      event.preventDefault();
      accept();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const parsed = parseCommand(input.value, options.columns());
      const highlighted = suggestions[active];
      if (parsed.kind === "error" && highlighted !== undefined && highlighted.usage !== input.value.trim()) {
        // Enter picks the highlighted suggestion: runs it when it is complete, else takes it to be finished.
        if (highlighted.command.kind === "error") accept();
        else {
          input.value = highlighted.usage;
          runConfirmed(highlighted.command);
        }
        return;
      }
      if (parsed.kind === "error") {
        // Keep the palette open and show the message as the active hint.
        list.replaceChildren(
          el("div", { class: "command-error" }, [parsed.message]),
        );
        return;
      }
      runConfirmed(parsed);
    }
  });
  overlay.addEventListener("pointerdown", (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener("keydown", onKey, true);
  document.body.append(overlay);
  if (options.initial !== undefined) input.value = options.initial;
  input.focus();
  render();
}
