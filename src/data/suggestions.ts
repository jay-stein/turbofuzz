import { detectDateOrder, parseDate, parseDuration, parseTimeOfDay } from "../parse/dates.js";
import { rankFormats } from "../parse/date-format.js";
import { looksLikeFormula } from "./formula.js";
import { detectNumericDate, NUMERIC_DATE_LABELS, type NumericDateFormat } from "../parse/numeric-dates.js";
import { stratifiedSample } from "../parse/infer.js";
import { detectDecimalStyle, parseNumber, signSuffixOf, type NumberLocale } from "../parse/numbers.js";
import {
  NUMERIC_SENTINEL_VALUES,
  placeholderDateLabel,
  standsApartNumerically,
} from "./hidden-missing.js";
import { isNullWithPolicy, EMPTY_NULL_POLICY, type NullPolicy } from "../parse/null-tokens.js";

export type ColumnSuggestion =
  | {
      kind: "sentinel";
      value: string;
      count: number;
      ratio: number;
      sampled: number;
      /** Why this value looks like a missing-value code, when it is not obvious. */
      hint?: string;
    }
  | { kind: "boolean"; truthy: string[]; falsy: string[] }
  | { kind: "number"; locale: NumberLocale; ratio: number; hasSymbol: boolean }
  | { kind: "date"; ratio: number; sampled: number }
  /** Whole numbers named like dates (serial days, Unix time, yyyymmdd): offered with a preview, never converted silently. */
  | { kind: "numericDate"; format: NumericDateFormat; ratio: number; sampled: number; example: string; result: string }
  | { kind: "time"; ratio: number; sampled: number }
  | { kind: "duration"; ratio: number; sampled: number }
  | { kind: "mixedNumber"; locale: NumberLocale; count: number; ratio: number; sampled: number }
  /** Amounts with a DR/CR suffix ("19215.35 DR"); one suggestion per reading, so the user picks which suffix is negative. */
  | { kind: "signSuffix"; negative: "DR" | "CR"; dr: number; cr: number; sampled: number }
  | { kind: "typeConflict"; count: number; sampled: number; example: string; columnType: string }
  | { kind: "formula"; count: number; ratio: number; sampled: number; example: string };

const TRUTHY = new Set(["y", "yes", "t", "true"]);
const FALSY = new Set(["n", "no", "f", "false"]);
const MAX_SAMPLE = 2000;
const SENTINEL_MIN_RATIO = 0.01;
const SENTINEL_MIN_COUNT = 5;
const SENTINEL_CODE_MIN_COUNT = 3;
const MAX_SENTINELS = 3;
const NUMBER_MIN_RATIO = 0.8;
const DATE_MIN_RATIO = 0.8;
/** One explicit format (YYYY-MM) must read nearly every value before it is offered: it is a stricter claim. */
const FORMAT_MIN_RATIO = 0.95;
const MIXED_MIN_COUNT = 5;
const MIXED_MIN_RATIO = 0.005;
const TYPE_CONFLICT_MIN_COUNT = 5;
const TYPE_CONFLICT_MIN_RATIO = 0.01;
const FORMULA_MIN_COUNT = 5;
const FORMULA_MIN_RATIO = 0.01;
const SYMBOL = /[$€£¥%]/;
// Known placeholder words and all-zero date shapes that are not in the global
// null-token list, so they arrive as suggestions instead of silent nulls.
const PLACEHOLDER_WORDS = new Set(["tbc"]);
const ZERO_DATE = /^0{1,4}[/\-.]0{1,2}[/\-.]0{1,4}$/;
// Only runs of 9 (999, -9999) read as "unknown" codes; 111 or 555 are ordinary readings.
const REPEATED_DIGITS = /^[+-]?9{3,}$/;

/** Short button label for a suggestion chip. */
export function suggestionLabel(suggestion: ColumnSuggestion): string {
  switch (suggestion.kind) {
    case "sentinel":
      return `Treat “${suggestion.value}” as missing (${suggestion.count.toLocaleString()}×)`;
    case "boolean":
      return "Normalize to Boolean";
    case "number":
      return "Convert to number";
    case "date":
      return "Convert to date";
    case "numericDate":
      return `Convert ${NUMERIC_DATE_LABELS[suggestion.format]} to dates`;
    case "time":
      return "Convert to time of day";
    case "duration":
      return "Convert to duration";
    case "mixedNumber":
      return `Read ${suggestion.locale === "dot" ? "decimal-comma" : "decimal-point"} values as decimals`;
    case "signSuffix":
      return `Read ${suggestion.negative} amounts as negative`;
    case "typeConflict":
      return `Treat as text (${suggestion.count.toLocaleString()} don't parse)`;
    case "formula":
      return `Escape ${suggestion.count.toLocaleString()} formula-like cells`;
  }
}

/** Compact label for the same suggestion rendered as a chip in the table header. */
export function suggestionShortLabel(suggestion: ColumnSuggestion): string {
  switch (suggestion.kind) {
    case "sentinel":
      return `treat “${suggestion.value}” as missing`;
    case "boolean":
      return "normalize yes/no";
    case "number":
      return "convert to number";
    case "date":
      return "convert to date";
    case "numericDate":
      return "looks like dates";
    case "time":
      return "convert to time of day";
    case "duration":
      return "convert to duration";
    case "mixedNumber":
      return suggestion.locale === "dot" ? "decimal commas: decide" : "decimal points: decide";
    case "signSuffix":
      return `read ${suggestion.negative} as negative`;
    case "typeConflict":
      return `${suggestion.count.toLocaleString()} don't parse`;
    case "formula":
      return `escape ${suggestion.count.toLocaleString()} formulas`;
  }
}

/** Full explanation shown on hover. */
export function describeSuggestion(suggestion: ColumnSuggestion): string {
  switch (suggestion.kind) {
    case "sentinel":
      return `“${suggestion.value}” appears in ${suggestion.count.toLocaleString()} of ${suggestion.sampled.toLocaleString()} cells and may be a missing-value code${suggestion.hint === undefined ? "" : ` (${suggestion.hint})`}. Click to treat it as empty.`;
    case "boolean":
      return `Mixed yes/no spellings (${[...suggestion.truthy, ...suggestion.falsy].join(", ")}). Click to normalise them to true/false.`;
    case "number":
      return `About ${Math.round(suggestion.ratio * 100)}% of values look numeric${suggestion.hasSymbol ? " with currency or percent symbols" : ""}. Click to strip the formatting and convert.`;
    case "date":
      return `About ${Math.round(suggestion.ratio * 100)}% of values look like dates. Click to convert them to ISO dates.`;
    case "numericDate":
      return `The values look like ${NUMERIC_DATE_LABELS[suggestion.format]} (${suggestion.example} would be ${suggestion.result}). Nothing is converted until you choose: click to preview and convert.`;
    case "time":
      return `About ${Math.round(suggestion.ratio * 100)}% of values look like clock times (HH:MM). They may be times of day or elapsed durations, so they stay text until you choose: click to treat them as time of day.`;
    case "duration":
      return `About ${Math.round(suggestion.ratio * 100)}% of values look like elapsed durations (HH:MM:SS or 1h 30m). Click to treat them as durations.`;
    case "mixedNumber":
      return suggestion.locale === "dot"
        ? `${suggestion.count.toLocaleString()} of ${suggestion.sampled.toLocaleString()} sampled values look like decimal comma (e.g. 613,26) while this column reads 1,234.56. They are left out of totals until you decide; click to choose.`
        : `${suggestion.count.toLocaleString()} of ${suggestion.sampled.toLocaleString()} sampled values look like decimal point (e.g. 613.26) while this column reads 1.234,56. They are left out of totals until you decide; click to choose.`;
    case "signSuffix":
      return `${(suggestion.dr + suggestion.cr).toLocaleString()} of ${suggestion.sampled.toLocaleString()} sampled amounts end in DR or CR (${suggestion.dr.toLocaleString()} DR, ${suggestion.cr.toLocaleString()} CR). Which one is money out depends on whose books these are, so they are left out of totals until you choose. Click to read ${suggestion.negative} as negative and the other as positive.`;
    case "typeConflict":
      return `${suggestion.count.toLocaleString()} of ${suggestion.sampled.toLocaleString()} sampled cells don't parse as ${suggestion.columnType} (e.g. “${suggestion.example}”). Values are kept visible; click to treat the column as text instead of coercing.`;
    case "formula":
      return `${suggestion.count.toLocaleString()} of ${suggestion.sampled.toLocaleString()} sampled cells start like a spreadsheet formula (e.g. “${suggestion.example}”). Click to prefix them with ' so Excel and Sheets import them as text. Exports can also escape them on the fly.`;
  }
}

/**
 * Detects actionable per-column patterns from a sample: repeated negative
 * sentinels, mixed Y/N spellings, and text that is mostly formatted numbers
 * or dates. Suggestions are conservative so ordinary columns stay quiet.
 */
export function detectSuggestions(
  raw: readonly string[],
  type: string,
  policy: NullPolicy = EMPTY_NULL_POLICY,
  locale: NumberLocale = "dot",
  /** Identifier-like columns (ids, phones, codes) never get a conversion offer. */
  noConvert = false,
  /** The column name: numbers named like dates (order_date, created_at) can be offered as dates. */
  name = "",
): ColumnSuggestion[] {
  const nonNull = stratifiedSample(raw, MAX_SAMPLE)
    .map((value) => value.trim())
    .filter((value) => value !== "" && !isNullWithPolicy(value, policy));
  if (nonNull.length === 0) return [];

  const suggestions: ColumnSuggestion[] = [];
  const counts = new Map<string, number>();
  for (const value of nonNull) counts.set(value, (counts.get(value) ?? 0) + 1);

  // Sentinels: frequent placeholder shapes ("TBC", all-zero dates) or
  // repeated-digit codes (-999, 9999). These are suggestions the user
  // confirms, never silent nulls, and identifier columns are skipped because
  // digit strings are their normal content.
  if (type !== "identifier") {
    const candidates: { value: string; count: number; hint?: string }[] = [];
    for (const [value, count] of counts) {
      // A negative code such as -9 is set apart from the real values by the test below, so a handful of cells is enough; other
      // shapes need to be frequent before they are worth a suggestion.
      const explicit = NUMERIC_SENTINEL_VALUES.has(value) && Number(value) < 0;
      if (explicit ? count < SENTINEL_CODE_MIN_COUNT : count < SENTINEL_MIN_COUNT || count / nonNull.length < SENTINEL_MIN_RATIO) {
        continue;
      }
      const lower = value.toLowerCase();
      if (
        PLACEHOLDER_WORDS.has(lower) ||
        ZERO_DATE.test(lower) ||
        REPEATED_DIGITS.test(lower)
      ) {
        candidates.push({ value, count });
      } else if (NUMERIC_SENTINEL_VALUES.has(value)) {
        const others: number[] = [];
        for (const [other, otherCount] of counts) {
          const parsed = parseNumber(other, locale);
          if (other === value || !Number.isFinite(parsed)) continue;
          for (let n = 0; n < otherCount && n < 50; n++) others.push(parsed);
        }
        if (standsApartNumerically(value, others)) {
          candidates.push({ value, count, hint: "a code set apart from the real values" });
        }
      } else {
        const dateLabel = placeholderDateLabel(value);
        if (dateLabel !== null) {
          candidates.push({ value, count, hint: `${dateLabel} is a common “no date” placeholder` });
        }
      }
    }
    candidates.sort((a, b) => b.count - a.count);
    for (const candidate of candidates.slice(0, MAX_SENTINELS)) {
      suggestions.push({
        kind: "sentinel",
        value: candidate.value,
        count: candidate.count,
        ratio: candidate.count / nonNull.length,
        sampled: nonNull.length,
        ...(candidate.hint === undefined ? {} : { hint: candidate.hint }),
      });
    }
  }

  // Boolean: every distinct value is a yes/no spelling but they vary in form.
  if (type !== "boolean" && counts.size >= 2 && counts.size <= 8) {
    const truthy: string[] = [];
    const falsy: string[] = [];
    let allBooleanish = true;
    for (const value of counts.keys()) {
      const key = value.toLowerCase();
      if (TRUTHY.has(key)) truthy.push(value);
      else if (FALSY.has(key)) falsy.push(value);
      else {
        allBooleanish = false;
        break;
      }
    }
    if (allBooleanish && truthy.length > 0 && falsy.length > 0) {
      suggestions.push({ kind: "boolean", truthy, falsy });
    }
  }

  // Formatted text: only nudge text-ish columns, never IDs or typed columns.
  if (!noConvert && (type === "string" || type === "category")) {
    let numeric = 0;
    let symbol = false;
    for (const value of nonNull) {
      if (SYMBOL.test(value)) symbol = true;
      if (Number.isFinite(parseNumber(value, locale))) numeric++;
    }
    const ratio = numeric / nonNull.length;
    if (ratio >= NUMBER_MIN_RATIO && (symbol || ratio < 1)) {
      suggestions.push({ kind: "number", locale, ratio, hasSymbol: symbol });
    } else if (numeric / nonNull.length < NUMBER_MIN_RATIO) {
      const order = detectDateOrder(nonNull);
      let dates = 0;
      for (const value of nonNull) {
        if (Number.isFinite(parseDate(value, order))) dates++;
      }
      // Formats automatic reading does not try (2023-09, Mar 2024, 2024 Q1, 03072024) still make a date column
      // when nearly every value fits one: the window this opens picks that format.
      const best = dates / nonNull.length >= DATE_MIN_RATIO ? null : rankFormats(nonNull.slice(0, 500))[0];
      const formatRatio = best === undefined || best === null ? 0 : best.hits / Math.min(500, nonNull.length);
      const dateRatio = Math.max(dates / nonNull.length, formatRatio >= FORMAT_MIN_RATIO ? formatRatio : 0);
      if (dateRatio >= DATE_MIN_RATIO) {
        suggestions.push({ kind: "date", ratio: dateRatio, sampled: nonNull.length });
      } else {
        // Clock-like text stays text: HH:MM may be a wall clock or elapsed
        // time, so the user picks the interpretation from the suggestion.
        let clocks = 0;
        let durations = 0;
        for (const value of nonNull) {
          if (Number.isFinite(parseTimeOfDay(value))) clocks++;
          else if (Number.isFinite(parseDuration(value))) durations++;
        }
        const clockRatio = clocks / nonNull.length;
        if (clockRatio >= DATE_MIN_RATIO) {
          suggestions.push({ kind: "time", ratio: clockRatio, sampled: nonNull.length });
        } else if (durations / nonNull.length >= DATE_MIN_RATIO) {
          suggestions.push({
            kind: "duration",
            ratio: durations / nonNull.length,
            sampled: nonNull.length,
          });
        }
      }
    }
  }

  // Mixed decimal conventions: a numeric column where a meaningful slice of
  // values is written with the other decimal mark (e.g. "613,26" inside a
  // 1,234.56 column). Those values currently parse as thousands.
  if (type === "integer" || type === "number") {
    const other: NumberLocale = locale === "dot" ? "comma" : "dot";
    let otherStyle = 0;
    let unparsed = 0;
    let example = "";
    for (const value of nonNull) {
      if (detectDecimalStyle(value) === other) otherStyle++;
      if (!Number.isFinite(parseNumber(value, locale))) {
        unparsed++;
        if (example === "") example = value;
      }
    }
    if (otherStyle >= MIXED_MIN_COUNT && otherStyle / nonNull.length >= MIXED_MIN_RATIO) {
      suggestions.push({
        kind: "mixedNumber",
        locale,
        count: otherStyle,
        ratio: otherStyle / nonNull.length,
        sampled: nonNull.length,
      });
    }
    // Accounting suffixes ("19215.35 DR"): which one is negative depends on
    // whose books these are, so both readings are offered and none is assumed.
    let dr = 0;
    let cr = 0;
    for (const value of nonNull) {
      const suffix = signSuffixOf(value);
      if (suffix === "DR") dr++;
      else if (suffix === "CR") cr++;
    }
    if (dr + cr >= MIXED_MIN_COUNT) {
      for (const negative of ["DR", "CR"] as const) {
        suggestions.push({ kind: "signSuffix", negative, dr, cr, sampled: nonNull.length });
      }
    }
    // Type conflict: repeated values that do not parse as the column's type
    // (e.g. "high" inside an integer column). Never silently coerced; the
    // click switches the column to text so every value stays visible.
    if (
      unparsed >= TYPE_CONFLICT_MIN_COUNT &&
      unparsed / nonNull.length >= TYPE_CONFLICT_MIN_RATIO
    ) {
      suggestions.push({
        kind: "typeConflict",
        count: unparsed,
        sampled: nonNull.length,
        example,
        columnType: type,
      });
    }
  }

  // Formula-like cells: only text-ish columns export raw values, so a cell
  // starting with = or @ (or a signed expression) can execute on paste/import
  // into Excel or Sheets.
  if (type === "string" || type === "category") {
    let formulas = 0;
    let example = "";
    for (const value of nonNull) {
      if (looksLikeFormula(value)) {
        formulas++;
        if (example === "") example = value;
      }
    }
    if (formulas >= FORMULA_MIN_COUNT && formulas / nonNull.length >= FORMULA_MIN_RATIO) {
      suggestions.push({
        kind: "formula",
        count: formulas,
        ratio: formulas / nonNull.length,
        sampled: nonNull.length,
        example,
      });
    }
  }

  // Serial numbers, Unix time and yyyymmdd in a date-named number column.
  if (type === "integer" || type === "number" || type === "identifier") {
    const numeric = detectNumericDate(name, nonNull);
    if (numeric !== null) {
      suggestions.push({ kind: "numericDate", format: numeric.format, ratio: numeric.ratio, sampled: nonNull.length, example: numeric.example, result: numeric.result });
    }
  }

  return suggestions;
}
