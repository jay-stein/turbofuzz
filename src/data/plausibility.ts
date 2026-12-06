import { parseNumber, type NumberLocale } from "../parse/numbers.js";
import { matchGeoName } from "./geo.js";
import { nameHas, nameTokens, type HintGroup } from "./name-hints.js";
import type { ColumnType } from "../types.js";

/**
 * Plausible-range rules keyed by whole-word column-name hints. A rule only ever
 * applies to a column whose name carries the hint and whose values look like the
 * thing the name claims (a percentage column is mostly within 0 to 100, a year
 * column mostly looks like years), so a column that merely contains the word is
 * left alone. Negative quantities and prices stay with the non-negative review
 * finding; this module covers ranges with an upper bound as well.
 */
export interface PlausibilityRule {
  id: string;
  group: HintGroup;
  min: number;
  /** null = the upper bound is the current year plus one. */
  max: number | null;
  /** The values must look like this before the rule applies. */
  looksLike: { min: number; max: number; share: number };
  /** Plain sentence shown to the user. */
  sentence: (max: number) => string;
}

/** Latitude and longitude by NAME: degrees outside +-90 / +-180 cannot be a place on Earth. */
const COORDINATE_RULES: Record<"lat" | "lon", PlausibilityRule> = {
  lat: {
    id: "latitude", group: "percent", min: -90, max: 90,
    looksLike: { min: -360, max: 360, share: 0.8 },
    sentence: () => "A latitude is between -90 and 90",
  },
  lon: {
    id: "longitude", group: "percent", min: -180, max: 180,
    looksLike: { min: -360, max: 360, share: 0.8 },
    sentence: () => "A longitude is between -180 and 180",
  },
};

export const PLAUSIBILITY_RULES: readonly PlausibilityRule[] = [
  {
    id: "age",
    group: "plausibleAge",
    min: 0,
    max: 120,
    looksLike: { min: 0, max: 120, share: 0.5 },
    sentence: () => "An age is between 0 and 120",
  },
  {
    id: "percent",
    group: "percent",
    min: 0,
    max: 100,
    looksLike: { min: 0, max: 100, share: 0.8 },
    sentence: () => "A percentage is between 0 and 100",
  },
  {
    id: "year",
    group: "year",
    min: 1900,
    max: null,
    looksLike: { min: 1000, max: 3000, share: 0.8 },
    sentence: (max) => `A year is between 1900 and ${max}`,
  },
];

export interface RangeViolation {
  rule: string;
  sentence: string;
  min: number;
  max: number;
  /** Populated numeric values outside the range. */
  count: number;
  /** Populated numeric values checked. */
  checked: number;
  examples: string[];
}

/**
 * Counts the values outside the plausible range of the first rule the column name
 * triggers, or returns null when no rule applies or nothing is out of range.
 * `year` is the current calendar year (a parameter so tests are stable).
 */
export function checkPlausibility(
  name: string,
  type: ColumnType,
  raw: readonly string[],
  isMissing: (value: string) => boolean,
  locale: NumberLocale,
  year: number = new Date().getFullYear(),
): RangeViolation | null {
  if (type !== "integer" && type !== "number") return null;
  const geo = matchGeoName(name);
  const rule = geo !== null ? COORDINATE_RULES[geo] : PLAUSIBILITY_RULES.find((candidate) => nameHas(name, candidate.group));
  if (rule === undefined) return null;
  const max = rule.max ?? year + 1;

  const values: { value: number; text: string }[] = [];
  for (let i = 0; i < raw.length; i++) {
    const text = (raw[i] ?? "").trim();
    if (text === "" || isMissing(text)) continue;
    const value = parseNumber(text, locale);
    if (Number.isFinite(value)) values.push({ value, text });
  }
  if (values.length === 0) return null;
  const { looksLike } = rule;
  const looks = values.filter((entry) => entry.value >= looksLike.min && entry.value <= looksLike.max);
  if (looks.length / values.length < looksLike.share) return null;

  const bad = values.filter((entry) => entry.value < rule.min || entry.value > max);
  if (bad.length === 0) return null;
  return {
    rule: rule.id,
    sentence: rule.sentence(max),
    min: rule.min,
    max,
    count: bad.length,
    checked: values.length,
    examples: [...new Set(bad.map((entry) => entry.text))].slice(0, 3),
  };
}

/** Names whose values are a share: a fraction 0 to 1 or a percentage 0 to 100. */
const SHARE_WORDS = new Set(["rate", "share", "ratio", "proportion", "fraction"]);
/** At least this share of values must sit in 0..1 before a few above 1 read as a scale mix. */
const FRACTION_SHARE = 0.95;

export interface ScaleMix {
  /** Values above 1 (and at most 100) in a column that is otherwise a fraction. */
  above: number;
  checked: number;
  examples: string[];
}

/**
 * A share column written as a fraction (0.15) with a few rows written as a
 * percentage (15): overwhelmingly 0..1, a handful in 1..100. Null otherwise. Counted
 * over every row; only runs for share-like names.
 */
export function checkScaleMix(
  name: string,
  type: ColumnType,
  raw: readonly string[],
  isMissing: (value: string) => boolean,
  locale: NumberLocale,
): ScaleMix | null {
  if (type !== "integer" && type !== "number") return null;
  if (!nameHas(name, "percent") && !nameTokens(name).some((token) => SHARE_WORDS.has(token))) return null;
  let checked = 0;
  let unit = 0;
  let above = 0;
  const examples = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const text = (raw[i] ?? "").trim();
    if (text === "" || isMissing(text)) continue;
    const value = parseNumber(text, locale);
    if (!Number.isFinite(value)) continue;
    checked++;
    if (value >= 0 && value <= 1) unit++;
    else if (value > 1 && value <= 100) {
      above++;
      if (examples.size < 3) examples.add(text);
    }
  }
  if (above === 0 || checked < 20 || unit / checked < FRACTION_SHARE) return null;
  return { above, checked, examples: [...examples] };
}

/** Distinct percentage spellings beyond which no one-click rewrite is offered (the rows can still be shown). */
const PERCENT_PAIRS_MAX = 2000;

export interface PercentMix {
  /** Values written with a percent sign ("10%"); they read as 10, not 0.10. */
  percent: number;
  /** Values written without one, mostly fractions (0.05). */
  plain: number;
  examples: string[];
  plainExample: string;
  /** Each percentage spelling, the same share written as a fraction, and how often it occurs; null past the cap. */
  pairs: { from: string; to: string; count: number }[] | null;
}

/**
 * A number column where some values carry a percent sign ("10%") and the plain ones
 * are fractions ("0.05"). Each value parses, so the column looks numeric, but "10%" is
 * read as 10: two hundred times a 0.05 beside it. Any column name; the sign is the
 * evidence. Returns null unless most plain values sit in -1..1 and most percentages
 * above 1, so a column written "10" and "10%" (the same scale) is left to the symbols check.
 */
export function checkPercentMix(
  type: ColumnType,
  raw: readonly string[],
  isMissing: (value: string) => boolean,
  locale: NumberLocale,
): PercentMix | null {
  if (type !== "integer" && type !== "number") return null;
  let percent = 0;
  let percentAbove = 0;
  let plain = 0;
  let plainUnit = 0;
  let plainExample = "";
  const spellings = new Map<string, number>();
  for (let i = 0; i < raw.length; i++) {
    const text = (raw[i] ?? "").trim();
    if (text === "" || isMissing(text)) continue;
    const value = parseNumber(text, locale);
    if (!Number.isFinite(value)) continue;
    if (text.endsWith("%")) {
      percent++;
      if (Math.abs(value) > 1) percentAbove++;
      spellings.set(text, (spellings.get(text) ?? 0) + 1);
    } else {
      plain++;
      if (Math.abs(value) <= 1) plainUnit++;
      if (plainExample === "") plainExample = text;
    }
  }
  if (percent === 0 || plain === 0 || plainUnit / plain < 0.9 || percentAbove / percent < 0.5) return null;
  const sorted = [...spellings].sort((a, b) => b[1] - a[1]);
  const asFraction = (text: string): string => {
    const share = String(Number((parseNumber(text, locale) / 100).toPrecision(12)));
    return locale === "comma" ? share.replace(".", ",") : share;
  };
  // Shown and quoted: percentages the scale changes (10%), not 0% or 1%, which read the same either way.
  const telling = sorted.filter(([text]) => Math.abs(parseNumber(text, locale)) > 1);
  return {
    percent,
    plain,
    examples: (telling.length > 0 ? telling : sorted).slice(0, 3).map(([text]) => text),
    plainExample,
    pairs: sorted.length > PERCENT_PAIRS_MAX ? null : sorted.map(([from, count]) => ({ from, to: asFraction(from), count })),
  };
}
