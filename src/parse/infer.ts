import {
  classifyDateValue,
  detectDateOrder,
  parseDuration,
  parseTimeOfDay,
  type DateOrder,
} from "./dates.js";
import { nameHas } from "../data/name-hints.js";
import { isNullToken } from "./null-tokens.js";
import { parseNumber, type NumberLocale } from "./numbers.js";

/**
 * True when the value is a number under either decimal convention. Typing a
 * column only needs the shape; which convention the column uses is settled
 * separately by detectNumberLocale, and values that disagree with it are left
 * unparsed for the user to decide.
 */
function isNumberEitherWay(value: string): boolean {
  return Number.isFinite(parseNumber(value, "dot")) || Number.isFinite(parseNumber(value, "comma"));
}
import type { ColumnType } from "../types.js";

export interface InferredType {
  type: ColumnType;
  dateOrder?: DateOrder;
  numberLocale?: NumberLocale;
  /** True when at least one datetime value carried an explicit zone offset. */
  timeZoneAware?: boolean;
  /** Set when a richer type was blocked by a minority of values (text fallback). */
  downgrade?: TypeDowngrade;
}

/**
 * A text column whose values mostly fit a richer type: the type inference
 * threshold (95%) was missed, so the column silently fell back to Text. The
 * counts come from the inference sample; share carries the ratio.
 */
export interface TypeDowngrade {
  candidate: "boolean" | "integer" | "number" | "date" | "datetime";
  /** Fraction of sampled non-null values that fit the candidate. */
  share: number;
  ok: number;
  total: number;
  /** Up to three values that block the candidate type. */
  examples: string[];
  /** Every value fits, but the decimal mark is unknown: 119,942 is 119.942 or 119942, and only the person can say. */
  ambiguous?: boolean;
}

export interface TopValue {
  label: string;
  count: number;
}

export interface ColumnStats {
  nulls: number;
  distinct: number;
  samples: string[];
  topValues: TopValue[];
  min: number | null;
  max: number | null;
  mean: number | null;
  stddev: number | null;
  minLength: number | null;
  maxLength: number | null;
  avgLength: number | null;
  /** Near-unique columns only (98%+ distinct, not unique): rows sharing their value with another row, and how many values repeat. */
  repeats?: { rows: number; values: number };
  /** Share-named columns written as fractions (0.15) with a few percentages (15) among them. */
  scaleMix?: { above: number; checked: number; examples: string[] };
  /** Any number column: values written "10%" beside plain fractions (0.05); see checkPercentMix. */
  percentMix?: {
    percent: number;
    plain: number;
    examples: string[];
    plainExample: string;
    pairs: { from: string; to: string; count: number }[] | null;
  };
  /** Latitude columns only: points at (0,0) and likely swapped pairs, against the paired longitude column. */
  coordinates?: { lonColumn: number; checked: number; zeroPair: number; swapped: number };
}

const TRUE_VALUES = new Set(["true", "yes", "y", "t", "1"]);
const FALSE_VALUES = new Set(["false", "no", "n", "f", "0"]);
const INTEGER = /^[+-]?\d{1,15}$/;
/** An integer written with a redundant zero tail ("202.0" from pandas floats). */
const INTEGER_ZERO_TAIL = /^[+-]?\d+\.0+$/;
const ALL_DIGITS = /^\d+$/;
/** Upper bound for "small code" integers that default to a category list. */
const CATEGORY_CODE_MAX = 12;
const CATEGORY_CODE_DISTINCT = 12;
/** Share of non-integer numbers that turns an integer column into a number column. */
const DECIMAL_SHARE = 0.01;
const DECIMAL_MIN_COUNT = 3;

/** Column-name hints that resolve ambiguous `HH:MM` values as wall clock. */
const CLOCK_NAME_HINT = /(^|[^a-z0-9])(time|times|clock|meridiem)($|[^a-z0-9])/i;
const MERIDIEM = /[ap]\.?m\.?\s*$/i;
const DURATION_CLOCK_FORM = /^\d{1,9}:[0-5]\d:[0-5]\d(?:\.\d{1,3})?$/;

/** A text fallback needs this share of values before it reads as a downgrade. */
const DOWNGRADE_MIN_SHARE = 0.6;
const DOWNGRADE_MIN_VALUES = 5;

type DowngradeCandidate = TypeDowngrade["candidate"];

function matchesCandidate(
  value: string,
  candidate: DowngradeCandidate,
  dateOrder: DateOrder,
): boolean {
  switch (candidate) {
    case "boolean":
      return (
        TRUE_VALUES.has(value.toLowerCase()) || FALSE_VALUES.has(value.toLowerCase())
      );
    case "integer":
      return INTEGER.test(value) || INTEGER_ZERO_TAIL.test(value);
    case "number":
      return isNumberEitherWay(value);
    case "date":
    case "datetime":
      return classifyDateValue(value, dateOrder) !== null;
  }
}

/**
 * Near-miss type detection for a text fallback: which richer type would the
 * column have been if a minority of values did not block it? Highest share
 * wins; ties prefer the more specific type (boolean > integer > number >
 * datetime > date) — matching how type inference itself ranks candidates.
 */
function detectDowngrade(
  values: readonly string[],
  counts: { boolOk: number; integerOk: number; numberOk: number; dateOk: number; anyTime: boolean },
  dateOrder: DateOrder,
): TypeDowngrade | undefined {
  const total = values.length;
  if (total < DOWNGRADE_MIN_VALUES) return undefined;
  const precedence: DowngradeCandidate[] = ["boolean", "integer", "number", "datetime", "date"];
  const candidates: { candidate: DowngradeCandidate; ok: number }[] = [
    { candidate: "boolean", ok: counts.boolOk },
    { candidate: "integer", ok: counts.integerOk },
    { candidate: "number", ok: counts.numberOk },
    { candidate: counts.anyTime ? "datetime" : "date", ok: counts.dateOk },
  ];
  let best: { candidate: DowngradeCandidate; ok: number; share: number } | null = null;
  for (const entry of candidates) {
    const share = entry.ok / total;
    if (share < DOWNGRADE_MIN_SHARE) continue;
    if (
      best === null ||
      share > best.share + 1e-9 ||
      (Math.abs(share - best.share) <= 1e-9 &&
        precedence.indexOf(entry.candidate) < precedence.indexOf(best.candidate))
    ) {
      best = { candidate: entry.candidate, ok: entry.ok, share };
    }
  }
  if (best === null) return undefined;
  const examples: string[] = [];
  for (const value of values) {
    if (!matchesCandidate(value, best.candidate, dateOrder)) {
      examples.push(value);
      if (examples.length >= 3) break;
    }
  }
  return {
    candidate: best.candidate,
    share: best.share,
    ok: best.ok,
    total,
    examples,
  };
}

/**
 * Time-of-day and duration are both conservative: an ambiguous `HH:MM` or
 * `HH:MM:SS` may be either, so it stays text unless the column name says
 * clock, an am/pm suffix is present, or some hour exceeds 23 (unambiguous
 * elapsed time). Explicit unit durations (`1h 30m`) always infer duration.
 */
function inferClockOrDuration(
  nonNull: readonly string[],
  name: string,
): InferredType | null {
  let timeOk = 0;
  let durationClockOk = 0;
  let durationUnitOk = 0;
  let meridiem = false;
  let hoursOver23 = false;
  for (const value of nonNull) {
    if (Number.isFinite(parseTimeOfDay(value))) {
      timeOk++;
      if (MERIDIEM.test(value.trim())) meridiem = true;
    }
    if (DURATION_CLOCK_FORM.test(value.trim())) {
      durationClockOk++;
      if (Number(value.trim().split(":")[0]) > 23) hoursOver23 = true;
    }
    if (/[a-z]/i.test(value) && Number.isFinite(parseDuration(value))) durationUnitOk++;
  }
  const total = nonNull.length;
  if (durationUnitOk === total) return { type: "duration" };
  if (durationClockOk === total && hoursOver23) return { type: "duration" };
  if (timeOk === total && (meridiem || CLOCK_NAME_HINT.test(name))) return { type: "time" };
  return null;
}

export function stratifiedSample(values: readonly string[], max: number): string[] {
  if (values.length <= max) return values.slice();
  const out: string[] = new Array(max);
  const step = values.length / max;
  for (let i = 0; i < max; i++) out[i] = values[Math.floor(i * step)];
  return out;
}

/**
 * Votes on the decimal mark for a numeric column. Firm evidence: a comma
 * followed by one, two or four-plus digits (198,72), or a dot-grouped number
 * ending in a comma (1.234,56), or 1.234.567, votes for the European
 * convention; two or more comma groups (1,234,567), a dot with one, two or
 * four-plus trailing digits votes for the English one. A single three-digit
 * group (119,942 or 124.665) is the one genuinely ambiguous shape: it can be a
 * thousands group or three decimals. In a file whose delimiter or encoding says
 * European, a column with only that evidence returns null: nobody knows, so
 * the app does not pick (the column stays text and the user chooses). Elsewhere
 * a lone comma group reads as English thousands, as it always has. A tie falls
 * back to the prior derived from the file's delimiter/encoding.
 */
export function detectNumberLocale(
  values: readonly string[],
  prior: NumberLocale = "dot",
): NumberLocale | null {
  let comma = 0;
  let dot = 0;
  let ambiguousComma = 0;
  let ambiguousDot = 0;
  for (const value of values) {
    const s = value.replace(/[$€£¥\s%]/g, "");
    if (/\d,\d{1,2}$/.test(s) || /\d,\d{4,}$/.test(s)) {
      comma++;
    } else if (/\d\.\d{3},\d+$/.test(s) || /^[+-]?\d{1,3}(\.\d{3}){2,}$/.test(s)) {
      comma++;
    } else if (/\d(,\d{3}){2,}$/.test(s)) {
      dot++;
    } else if (/^[+-]?\d{1,3},\d{3}$/.test(s)) {
      // A symbol in front (€343,000) is English layout: European writes the symbol after the number.
      if (/^[+-]?[$€£¥]/.test(value.trim())) dot++;
      else ambiguousComma++;
    } else if (/\d\.\d{4,}$/.test(s)) {
      dot++;
    } else if (/^[+-]?\d{1,3}\.\d{3}$/.test(s)) {
      ambiguousDot++;
    } else if (/\d\.\d{1,2}$/.test(s) && !/^\d{1,3}(\.\d{3})+$/.test(s)) {
      dot++;
    }
  }
  if (prior !== "comma") dot += ambiguousComma;
  if (comma !== dot) return comma > dot ? "comma" : "dot";
  if (comma === 0 && prior === "comma" && ambiguousComma + ambiguousDot > 0) return null;
  return prior;
}

/**
 * Long, (nearly) all-different whole numbers read as an ID (order and customer numbers) — but not when they are amounts:
 * a measure-like name (budget, revenue, gross), mostly round values (18000000, 237000000), or lengths that vary by more
 * than a digit. Read as IDs, money columns lost their thousands separators and their charts.
 */
function looksLikeLongId(values: readonly string[], present: number, distinct: number, name: string): boolean {
  if (present === 0 || distinct / present <= 0.9) return false;
  const digits = values.map((value) => value.replace(/^[+-]/, "").replace(/\.0+$/, ""));
  if (!digits.every((value) => value.length >= 7)) return false;
  if (nameHas(name, "identifierMeasure")) return false;
  let shortest = Infinity;
  let longest = 0;
  let round = 0;
  for (const value of digits) {
    if (value.length < shortest) shortest = value.length;
    if (value.length > longest) longest = value.length;
    if (value.endsWith("000")) round++;
  }
  if (longest - shortest > 1) return false;
  return round / digits.length < 0.5;
}

export function inferColumnType(
  sample: readonly string[],
  stats: ColumnStats,
  rowCount: number,
  isNull: (value: string) => boolean = isNullToken,
  numberPrior: NumberLocale = "dot",
  name = "",
): InferredType {
  const nonNull: string[] = [];
  for (const value of sample) {
    if (!isNull(value)) nonNull.push(value.trim());
  }
  if (nonNull.length === 0) return { type: "string" };

  const present = rowCount - stats.nulls;
  const distinct = stats.distinct;

  const boolValues = new Set(nonNull.map((value) => value.toLowerCase()));
  if (
    boolValues.size <= 2 &&
    [...boolValues].every((value) => TRUE_VALUES.has(value) || FALSE_VALUES.has(value))
  ) {
    return { type: "boolean" };
  }

  if (nonNull.every((value) => ALL_DIGITS.test(value))) {
    if (nonNull.some((value) => value.length > 1 && value.startsWith("0"))) {
      return { type: "identifier" };
    }
    if (nonNull.some((value) => value.length > 15)) {
      return { type: "identifier" };
    }
  }

  let integerOk = 0;
  let numberOk = 0;
  let boolOk = 0;
  let zeroTail = false;
  for (const value of nonNull) {
    if (INTEGER.test(value)) integerOk++;
    else if (INTEGER_ZERO_TAIL.test(value)) {
      integerOk++;
      zeroTail = true;
    }
    if (isNumberEitherWay(value)) numberOk++;
    const lower = value.toLowerCase();
    if (TRUE_VALUES.has(lower) || FALSE_VALUES.has(lower)) boolOk++;
  }
  const total = nonNull.length;

  // Real decimals mixed into whole numbers (tons: 0, 1, 1.5, 0.25) are values,
  // not junk: a column with 1%+ of them is a number column, not an integer one.
  const fractional = numberOk - integerOk;
  const integerLike = integerOk / total >= 0.95 && (fractional < DECIMAL_MIN_COUNT || fractional / total < DECIMAL_SHARE);
  if (integerLike) {
    if (looksLikeLongId(nonNull, present, distinct, name)) return { type: "identifier" };
    // Small non-negative code columns (Pclass, ratings, weekday numbers) are
    // far more useful as a value list than as a numeric range — but only when
    // written as plain integers; ".0" tails read as measures, not codes, so a
    // float-written column like Excel's Car/Bedroom2 prefers integer.
    if (
      !zeroTail &&
      distinct <= CATEGORY_CODE_DISTINCT &&
      present >= distinct * 5 &&
      nonNull.every((value) => {
        const numeric = Number(value);
        return Number.isInteger(numeric) && numeric >= 0 && numeric <= CATEGORY_CODE_MAX;
      })
    ) {
      return { type: "category" };
    }
    return { type: "integer" };
  }
  if (numberOk / total >= 0.95) {
    const numberLocale = detectNumberLocale(nonNull, numberPrior);
    if (numberLocale !== null) return { type: "number", numberLocale };
    // 119,942 or 124.665 with nothing to say which mark is the decimal: stay text and let the person choose.
    return {
      type: "string",
      downgrade: { candidate: "number", share: numberOk / total, ok: numberOk, total, examples: nonNull.slice(0, 3), ambiguous: true },
    };
  }

  const dateOrder = detectDateOrder(nonNull);
  let dateOk = 0;
  let anyTime = false;
  let anyOffset = false;
  for (const value of nonNull) {
    const parsed = classifyDateValue(value, dateOrder);
    if (parsed !== null) {
      dateOk++;
      if (parsed.hasTime) anyTime = true;
      if (parsed.hasOffset) anyOffset = true;
    }
  }
  if (dateOk / total >= 0.95) {
    // Mixed date-only and timestamp strings read as datetime; a timestamp at
    // midnight is still a datetime because the source carried a time.
    return {
      type: anyTime ? "datetime" : "date",
      dateOrder,
      ...(anyOffset ? { timeZoneAware: true } : {}),
    };
  }

  const temporal = inferClockOrDuration(nonNull, name);
  if (temporal !== null) return temporal;

  if (distinct <= 12) return { type: "category" };
  if (distinct <= 200 && present >= distinct * 5) return { type: "category" };

  // Text fallback: remember which richer type a minority of values blocked, so
  // the DQ report can flag a column that is text only because of a few cells.
  const downgrade = detectDowngrade(
    nonNull,
    { boolOk, integerOk, numberOk, dateOk, anyTime },
    dateOrder,
  );
  return { type: "string", ...(downgrade === undefined ? {} : { downgrade }) };
}
