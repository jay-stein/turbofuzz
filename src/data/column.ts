import { BitSet } from "../search/bitset.js";
import { FuzzyIndex } from "../search/fuzzy-index.js";
import { normalize } from "../search/normalize.js";
import {
  classifyDateValue,
  dateOrderIsAmbiguous,
  detectDateOrder,
  parseDate,
  parseDuration,
  parseTimeOfDay,
  type DateOrder,
} from "../parse/dates.js";
import {
  inferColumnType,
  stratifiedSample,
  type ColumnStats,
  type InferredType,
  type TypeDowngrade,
} from "../parse/infer.js";
import { isNullWithPolicy, EMPTY_NULL_POLICY, type NullPolicy } from "../parse/null-tokens.js";
import { parseNumber, type NumberLocale } from "../parse/numbers.js";
import { detectSuggestions, type ColumnSuggestion } from "./suggestions.js";
import { detectHiddenZeros, detectNegativeCodes, detectNinesCode } from "./hidden-missing.js";
import { spellingVariants, spellingVariantsFromRaw, type VariantSummary } from "./variants.js";
import { measureConformance, type Conformance } from "./conformance.js";
import { detectMojibake, type MojibakeSummary } from "./mojibake.js";
import { detectDateConflict, summariseDateFormats, type DateConflict, type DateFormatSummary } from "./date-formats.js";
import { summariseNumberSymbols, type NumberSymbolSummary } from "./number-symbols.js";
import { checkPercentMix, checkPlausibility, checkScaleMix, type RangeViolation } from "./plausibility.js";
import { blocksConversion, inferSemanticType, skipsSimilarity, type Semantic } from "./semantic-type.js";
import { looksLikeRowIndex } from "./identifier.js";
import { KEY_MIN_DISTINCT_SHARE, looksLikeKeyName, valueRepeats } from "./key-duplicates.js";
import { symlog } from "./symlog.js";
import { valueLength } from "../parse/value-length.js";
import { isNumericLikeType, type ColumnType } from "../types.js";

export interface NullTokenCount {
  label: string;
  count: number;
}

/** Baseline histogram shape sent to the UI (sidebar chart + range slider). */
export interface HistogramData {
  bins: number[];
  min: number;
  max: number;
  /** Heavy-tailed columns use a signed-log axis; min/max stay the data range. */
  symlog: boolean;
  /** Values outside the linear p1–p99 chart range (0 when symlog). */
  below: number;
  above: number;
  /** Data percentiles, used for sensible defaults (e.g. chart bin ranges). */
  p05: number;
  p95: number;
}

export interface CategorySet {
  labels: string[];
  counts: number[];
  bits: BitSet[];
}

const TOP_VALUES = 5;

/** Columns larger than this get their chart range/axis decided from a sample. */
const MIN_CHART_SAMPLE = 100;
const CHART_SAMPLE_MAX = 50_000;
/** Span/IQR above this switches the histogram to a signed-log axis. */
const HEAVY_TAIL_FACTOR = 200;

function sampleNumbers(numbers: Float64Array): number[] {
  const step = Math.max(1, Math.floor(numbers.length / CHART_SAMPLE_MAX));
  const sample: number[] = [];
  for (let i = 0; i < numbers.length; i += step) {
    const value = numbers[i];
    if (Number.isFinite(value)) sample.push(value);
  }
  return sample;
}

function sampleQuantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 1) return sorted[0];
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  const weight = position - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

function clampBin(position: number, binCount: number): number {
  const bin = Math.floor(position);
  if (bin < 0) return 0;
  if (bin >= binCount) return binCount - 1;
  return bin;
}

function countFinite(numbers: Float64Array, bins: number[], bin: number): void {
  for (let i = 0; i < numbers.length; i++) {
    if (Number.isFinite(numbers[i])) bins[bin]++;
  }
}

export interface ColumnCreateOptions {
  /** Known target type from a cast or a type-preserving clean. */
  type?: ColumnType;
  /** Skip suggestion detection when the clean cannot change the type. */
  skipSuggestions?: boolean;
  dateOrder?: DateOrder;
  numberLocale?: NumberLocale;
}

/** Above this many distinct values a text column is not checked for spelling variants. */
const MAX_VARIANT_DISTINCT = 50_000;

export class ColumnData {
  type: ColumnType;
  /** Non-data columns such as multi-file provenance are excluded from row stats. */
  role: "provenance" | null = null;
  dateOrder: DateOrder;
  /** Every date in the column fits day-first and month-first alike, so the order was a tie-break, not read from the data. */
  dateAmbiguous = false;
  numberLocale: NumberLocale;
  /** A datetime column whose source values carried explicit zone offsets. */
  timeZoneAware = false;
  suggestions: ColumnSuggestion[] = [];
  /** Near-miss richer type for a text fallback (null once typed manually). */
  typeDowngrade: TypeDowngrade | null = null;
  /** Exact conformance against the majority-intended type (null when none). */
  conformance: Conformance | null = null;
  /** Text formats inside a date column when it mixes more than one; otherwise null. */
  dateFormats: DateFormatSummary | null = null;
  /** A text column of slashed dates that is day-first in some rows and month-first in others; otherwise null. */
  dateConflict: DateConflict | null = null;
  /** Text decoded with the wrong encoding ("Ã©" for "é") in 2%+ of the values; otherwise null. */
  mojibake: MojibakeSummary | null = null;
  /** Currency symbols or thousands separators on only part of a numeric column; otherwise null. */
  numberSymbols: NumberSymbolSummary | null = null;
  /** Values outside the plausible range the column name implies (age, percent, year); otherwise null. */
  rangeViolation: RangeViolation | null = null;
  /** One semantic type shared by every detector (null until inferred). */
  semantic: Semantic | null = null;
  private variantMemo: { value: VariantSummary | null } | null = null;
  /** Exact counts of the untrimmed values from create(), held only until the variants are first computed. */
  private rawCounts: Map<string, number> | null = null;
  readonly stats: ColumnStats;
  readonly nullMask: BitSet;

  private norm: string[] | null = null;
  private fuzzy: FuzzyIndex | null = null;
  private nums: Float64Array | null = null;
  private cats: CategorySet | null = null;
  private summary: { labels: string[]; counts: number[] } | null = null;
  private medianValue: number | null = null;
  private medianComputed = false;
  private histCache: HistogramData | null = null;
  private typeLocked = false;

  constructor(
    public name: string,
    readonly raw: string[],
    type: ColumnType,
    dateOrder: DateOrder,
    stats: ColumnStats,
    nullMask: BitSet,
    readonly nullPolicy: NullPolicy,
    readonly nullTokens: readonly NullTokenCount[],
    numberLocale: NumberLocale = "dot",
  ) {
    this.type = type;
    this.dateOrder = dateOrder;
    this.numberLocale = numberLocale;
    this.stats = stats;
    this.nullMask = nullMask;
  }

  static create(
    name: string,
    raw: string[],
    nullPolicy: NullPolicy = EMPTY_NULL_POLICY,
    numberPrior: NumberLocale = "dot",
    options: ColumnCreateOptions = {},
  ): ColumnData {
    const stats: ColumnStats = {
      nulls: 0,
      distinct: 0,
      samples: [],
      topValues: [],
      min: null,
      max: null,
      mean: null,
      stddev: null,
      minLength: null,
      maxLength: null,
      avgLength: null,
    };
    const nullMask = new BitSet(raw.length);
    const sample = stratifiedSample(raw, 1000);

    // A cheap sample-only inference decides whether exact counts are needed:
    // numeric/temporal columns display a histogram, not top values, so a plain
    // distinct Set is enough and saves two hash lookups per cell.
    const pre = options.type === undefined ? preInfer(sample, nullPolicy, numberPrior, name) : null;
    const collectCounts = !isNumericLikeType(options.type ?? pre?.type ?? "string");

    const counts = collectCounts ? new Map<string, number>() : null;
    const distinct = counts === null ? new Set<string>() : null;
    const top: { label: string; count: number }[] = [];
    const nullCounts = new Map<string, number>();
    let presentCount = 0;
    let lengthSum = 0;
    let minLength = Infinity;
    let maxLength = -Infinity;

    for (let i = 0; i < raw.length; i++) {
      const value = raw[i];
      if (isNullWithPolicy(value, nullPolicy)) {
        stats.nulls++;
        nullMask.set(i);
        nullCounts.set(value, (nullCounts.get(value) ?? 0) + 1);
        continue;
      }
      if (counts !== null) counts.set(value, (counts.get(value) ?? 0) + 1);
      else distinct?.add(value);
      if (stats.samples.length < 5) stats.samples.push(value);
      presentCount++;
      const length = valueLength(value);
      lengthSum += length;
      if (length < minLength) minLength = length;
      if (length > maxLength) maxLength = length;
    }
    stats.distinct = counts !== null ? counts.size : (distinct?.size ?? 0);
    // A nearly unique column (an order id with a few repeats): count the repeats once, here.
    const repeats =
      counts !== null
        ? valueRepeats(counts, presentCount)
        : stats.distinct < presentCount && stats.distinct >= presentCount * KEY_MIN_DISTINCT_SHARE && looksLikeKeyName(name)
          ? valueRepeats(countValues(raw, nullMask), presentCount)
          : null;
    if (repeats !== null) stats.repeats = repeats;
    if (presentCount > 0) {
      stats.minLength = minLength;
      stats.maxLength = maxLength;
      stats.avgLength = lengthSum / presentCount;
    }

    // Bounded top-N selection: no full sort over potentially millions of keys.
    if (counts !== null) {
      for (const [label, count] of counts) {
        if (top.length < TOP_VALUES) {
          top.push({ label, count });
          top.sort((a, b) => b.count - a.count);
        } else if (count > top[TOP_VALUES - 1].count) {
          top[TOP_VALUES - 1] = { label, count };
          top.sort((a, b) => b.count - a.count);
        }
      }
    }
    stats.topValues = top;

    let inferred: InferredType =
      options.type === undefined
        ? inferColumnType(
            sample,
            stats,
            raw.length,
            (value) => isNullWithPolicy(value, nullPolicy),
            numberPrior,
            name,
          )
        : {
            type: options.type,
            ...(options.dateOrder !== undefined ? { dateOrder: options.dateOrder } : {}),
            ...(options.numberLocale !== undefined ? { numberLocale: options.numberLocale } : {}),
          };
    // A row counter is an identifier, not a measure; only the value order shows it.
    if (
      options.type === undefined &&
      inferred.type === "integer" &&
      looksLikeRowIndex(raw, name, stats.nulls, stats.distinct)
    ) {
      inferred = { type: "identifier" };
    }
    const nullTokens = [...nullCounts.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
    const column = new ColumnData(
      name,
      raw,
      inferred.type,
      inferred.dateOrder ?? "dmy",
      stats,
      nullMask,
      nullPolicy,
      nullTokens,
      inferred.numberLocale ?? numberPrior,
    );
    column.semantic = inferSemanticType(
      name,
      inferred.type,
      sample.filter((value) => !isNullWithPolicy(value, nullPolicy)),
      { distinct: stats.distinct, nulls: stats.nulls, avgLength: stats.avgLength },
      raw.length,
    );
    // The exact counts just made are the spelling-variant input: keep them until that first runs,
    // and only for columns that get one, so identifier and free-text columns hold nothing extra.
    if (counts !== null && counts.size <= MAX_VARIANT_DISTINCT && wantsVariants(inferred.type, column.semantic)) {
      column.rawCounts = counts;
    }
    const noConvert = blocksConversion(column.semantic);
    column.suggestions = options.skipSuggestions
      ? []
      : detectSuggestions(raw, inferred.type, nullPolicy, column.numberLocale, noConvert, name);
    if (inferred.type === "date" || inferred.type === "datetime") column.dateAmbiguous = dateOrderIsAmbiguous(sample);
    column.timeZoneAware =
      inferred.timeZoneAware ??
      (inferred.type === "datetime" &&
        sample.some((value) => classifyDateValue(value, column.dateOrder)?.hasOffset === true));
    column.typeDowngrade = noConvert ? null : (inferred.downgrade ?? null);
    column.conformance = noConvert ? null : measureConformance(
      raw,
      inferred.type,
      nullPolicy,
      column.numberLocale,
      column.dateOrder,
    );
    column.dateFormats =
      !options.skipSuggestions && (inferred.type === "date" || inferred.type === "datetime")
        ? summariseDateFormats(raw, (value) => isNullWithPolicy(value, nullPolicy))
        : null;
    column.dateConflict =
      !options.skipSuggestions && inferred.type === "string"
        ? detectDateConflict(raw, (value) => isNullWithPolicy(value, nullPolicy))
        : null;
    column.mojibake =
      !options.skipSuggestions && (inferred.type === "string" || inferred.type === "category")
        ? detectMojibake(raw, (value) => isNullWithPolicy(value, nullPolicy))
        : null;
    column.numberSymbols =
      !options.skipSuggestions && (inferred.type === "number" || inferred.type === "integer")
        ? summariseNumberSymbols(raw, (value) => isNullWithPolicy(value, nullPolicy), column.numberLocale)
        : null;
    column.rangeViolation = options.skipSuggestions
      ? null
      : checkPlausibility(
          name,
          inferred.type,
          raw,
          (value) => isNullWithPolicy(value, nullPolicy),
          column.numberLocale,
        );
    if (!options.skipSuggestions) {
      const scaleMix = checkScaleMix(name, inferred.type, raw, (value) => isNullWithPolicy(value, nullPolicy), column.numberLocale);
      if (scaleMix !== null) stats.scaleMix = scaleMix;
      const percentMix = checkPercentMix(inferred.type, raw, (value) => isNullWithPolicy(value, nullPolicy), column.numberLocale);
      if (percentMix !== null) stats.percentMix = percentMix;
      // Sentinel counts come from a sample; make them exact, then add the
      // name-gated hidden zeros (counted exactly over every row already).
      for (const suggestion of column.suggestions) {
        if (suggestion.kind !== "sentinel" || raw.length <= 2000) continue;
        let exact = 0;
        for (let i = 0; i < raw.length; i++) if (raw[i].trim() === suggestion.value) exact++;
        suggestion.count = exact;
        suggestion.sampled = raw.length - stats.nulls;
        suggestion.ratio = exact / Math.max(1, suggestion.sampled);
      }
      const zeros = detectHiddenZeros(
        name,
        inferred.type,
        raw,
        (value) => isNullWithPolicy(value, nullPolicy),
        column.numberLocale,
      );
      if (zeros !== null && !column.suggestions.some((s) => s.kind === "sentinel" && s.value === zeros.value)) {
        column.suggestions.push(zeros);
      }
      // A rare negative code (-9 in 118 of 59,000 rows) can fall outside the sample the suggestions are drawn from.
      const codes = detectNegativeCodes(
        inferred.type,
        raw,
        (value) => isNullWithPolicy(value, nullPolicy),
        column.numberLocale,
      );
      if (codes !== null && !column.suggestions.some((s) => s.kind === "sentinel" && s.value === codes.value)) {
        column.suggestions.push(codes);
      }
      // -999 among real negatives (refunds) is skipped above; a spike of nines is still a code.
      const nines = detectNinesCode(inferred.type, raw, (value) => isNullWithPolicy(value, nullPolicy), column.numberLocale);
      if (nines !== null && !column.suggestions.some((s) => s.kind === "sentinel" && s.value === nines.value)) {
        column.suggestions.push(nines);
      }
    }
    // Suggestion counts come from a sample; make the type-conflict count exact.
    if (column.conformance !== null) {
      const exact = column.conformance;
      for (const suggestion of column.suggestions) {
        if (suggestion.kind === "typeConflict") {
          suggestion.count = exact.nonConforming;
          suggestion.sampled = exact.conforming + exact.nonConforming;
        }
      }
    }
    return column;
  }

  /**
   * Case/space/accent spelling variants for a text column, from one pass over the
   * values. Computed once and remembered, so repeated meta refreshes stay cheap.
   */
  spellingVariants(): VariantSummary | null {
    if (this.variantMemo === null) {
      const counts = this.rawCounts;
      this.rawCounts = null;
      this.variantMemo = {
        // Mostly-unique columns (names, ids) rarely hold variants and cost the most to scan.
        value:
          this.stats.distinct > MAX_VARIANT_DISTINCT
            ? null
            : counts !== null
              ? spellingVariants([...counts.keys()], [...counts.values()], this.name)
              : spellingVariantsFromRaw(this.raw, (value) => this.isNull(value), MAX_VARIANT_DISTINCT, this.name),
      };
    }
    return this.variantMemo.value;
  }

  /** True when this column treats the exact cell value as missing. */
  isNull(value: string): boolean {
    return isNullWithPolicy(value, this.nullPolicy);
  }

  get fuzzyBuilt(): boolean {
    return this.fuzzy !== null;
  }

  setType(type: ColumnType, lock = false): void {
    this.type = type;
    this.typeLocked = lock;
    this.typeDowngrade = null;
    this.conformance = null;
    this.dateFormats = null;
    this.dateConflict = null;
    this.mojibake = null;
    this.numberSymbols = null;
    this.rangeViolation = null;
    this.semantic = null;
    this.variantMemo = null;
    this.nums = null;
    this.cats = null;
    this.summary = null;
    this.stats.min = null;
    this.stats.max = null;
    this.stats.mean = null;
    this.stats.stddev = null;
    this.medianValue = null;
    this.medianComputed = false;
    this.histCache = null;
    if (type === "date" || type === "datetime") {
      const sample = stratifiedSample(this.raw, 500);
      this.dateOrder = detectDateOrder(sample);
      this.dateAmbiguous = dateOrderIsAmbiguous(sample);
      this.timeZoneAware =
        type === "datetime" &&
        sample.some((value) => classifyDateValue(value, this.dateOrder)?.hasOffset === true);
    } else {
      this.timeZoneAware = false;
    }
  }

  /**
   * Switches the decimal-mark convention used to read this column and drops
   * every numeric cache, so facets, filters and stats re-derive from the new
   * interpretation. No-op when the locale is unchanged.
   */
  setNumberLocale(locale: NumberLocale): void {
    if (locale === this.numberLocale) return;
    this.numberLocale = locale;
    this.nums = null;
    this.histCache = null;
    this.medianValue = null;
    this.medianComputed = false;
    this.stats.min = null;
    this.stats.max = null;
    this.stats.mean = null;
    this.stats.stddev = null;
  }

  /** Memory held by this column's caches (search text, fuzzy index, category bitsets), beyond its values. */
  cacheBytes(): number {
    let bytes = 0;
    if (this.norm !== null) {
      // The normalised copy: a slot per value, and a new string for each value normalising changed
      // (about 28 bytes plus 1.2 a character, fitted to the heap on real columns).
      const rows = this.norm.length;
      const step = Math.max(1, Math.floor(rows / 2000));
      let chars = 0;
      let changed = 0;
      let seen = 0;
      for (let row = 0; row < rows; row += step) {
        const value = this.norm[row]!;
        seen++;
        if (value !== this.raw[row]) {
          changed++;
          chars += value.length;
        }
      }
      const share = seen === 0 ? 0 : changed / seen;
      const average = changed === 0 ? 0 : chars / changed;
      bytes += rows * 8 + rows * share * (28 + average * 1.2);
    }
    if (this.fuzzy !== null) bytes += this.fuzzy.memoryBytes();
    if (this.cats !== null) for (const set of this.cats.bits) bytes += set.words.byteLength;
    return Math.round(bytes);
  }

  normalized(): string[] {
    if (this.norm === null) {
      this.norm = this.raw.map((value) => (this.isNull(value) ? "" : normalize(value)));
    }
    return this.norm;
  }

  fuzzyIndex(): FuzzyIndex {
    if (this.fuzzy === null) {
      const index = new FuzzyIndex();
      index.build(this.raw);
      this.fuzzy = index;
    }
    return this.fuzzy;
  }

  numbers(): Float64Array {
    if (this.nums === null) {
      const checkPolicy = this.nullPolicy.extra.size > 0;
      const out = new Float64Array(this.raw.length);
      let min = Infinity;
      let max = -Infinity;
      let sum = 0;
      let sumSquares = 0;
      let finiteCount = 0;
      let nonInteger = false;

      for (let i = 0; i < this.raw.length; i++) {
        const value = this.raw[i];
        // Null markers parse to NaN; only a custom extra-null token (which may
        // be numeric, e.g. -999) needs an explicit policy check.
        const parsed =
          checkPolicy && this.isNull(value)
            ? NaN
            : parseColumnNumber(this.type, value, this.dateOrder, this.numberLocale);
        out[i] = parsed;
        if (Number.isFinite(parsed)) {
          if (parsed < min) min = parsed;
          if (parsed > max) max = parsed;
          sum += parsed;
          sumSquares += parsed * parsed;
          finiteCount++;
          // Whole-column check: an "Integer" label is only correct when every
          // parsed value really is one. User overrides stay locked.
          if (!nonInteger && !this.typeLocked && this.type === "integer" && !Number.isInteger(parsed)) {
            nonInteger = true;
          }
        }
      }
      if (nonInteger) this.type = "number";

      if (finiteCount > 0) {
        const mean = sum / finiteCount;
        this.stats.min = min;
        this.stats.max = max;
        this.stats.mean = mean;
        this.stats.stddev = Math.sqrt(Math.max(0, sumSquares / finiteCount - mean * mean));
      } else {
        this.stats.min = null;
        this.stats.max = null;
        this.stats.mean = null;
        this.stats.stddev = null;
      }
      this.nums = out;
    }
    return this.nums;
  }

  /**
   * Baseline histogram for numeric and temporal columns. The linear chart
   * range is clipped to p1–p99 (extreme values are reported via
   * `below`/`above`), and columns whose span dwarfs their IQR switch to a
   * signed-log axis so the bulk of the data is not crushed into a single bin.
   */
  histogram(binCount = 64): HistogramData | null {
    if (!isNumericLikeType(this.type)) return null;
    if (this.histCache !== null && this.histCache.bins.length === binCount) return this.histCache;

    const numbers = this.numbers();
    const dataMin = this.stats.min;
    const dataMax = this.stats.max;
    if (dataMin === null || dataMax === null) return null;

    let chartMin = dataMin;
    let chartMax = dataMax;
    let below = 0;
    let above = 0;
    let useSymlog = false;
    let p05 = dataMin;
    let p95 = dataMax;

    const sample = sampleNumbers(numbers);
    if (sample.length >= MIN_CHART_SAMPLE) {
      sample.sort((a, b) => a - b);
      p05 = sampleQuantile(sample, 0.05);
      p95 = sampleQuantile(sample, 0.95);
      const q1 = sampleQuantile(sample, 0.25);
      const q3 = sampleQuantile(sample, 0.75);
      const iqr = q3 - q1;
      const span = dataMax - dataMin;
      if (iqr > 0 && span > HEAVY_TAIL_FACTOR * iqr) {
        useSymlog = true;
      } else {
        const lo = sampleQuantile(sample, 0.01);
        const hi = sampleQuantile(sample, 0.99);
        if (hi > lo) {
          chartMin = lo;
          chartMax = hi;
        }
      }
    }

    const bins = new Array<number>(binCount).fill(0);
    if (useSymlog) {
      const tMin = symlog(dataMin);
      const tMax = symlog(dataMax);
      const tSpan = tMax - tMin;
      if (tSpan > 0) {
        for (let i = 0; i < numbers.length; i++) {
          const value = numbers[i];
          if (!Number.isFinite(value)) continue;
          bins[clampBin(((symlog(value) - tMin) / tSpan) * binCount, binCount)]++;
        }
      } else {
        countFinite(numbers, bins, 0);
      }
    } else if (chartMax > chartMin) {
      const scale = binCount / (chartMax - chartMin);
      for (let i = 0; i < numbers.length; i++) {
        const value = numbers[i];
        if (!Number.isFinite(value)) continue;
        if (value < chartMin) below++;
        else if (value > chartMax) above++;
        else bins[clampBin((value - chartMin) * scale, binCount)]++;
      }
    } else {
      countFinite(numbers, bins, 0);
    }

    this.histCache = {
      bins,
      min: chartMin,
      max: chartMax,
      symlog: useSymlog,
      below,
      above,
      p05,
      p95,
    };
    return this.histCache;
  }

  /**
   * Median over a strided sample when the column is larger than maxSamples.
   * Avoids sorting millions of values for the stats modal; the estimate is
   * accurate to roughly one sampling step across the value range.
   */
  medianSampled(maxSamples = 50_000): number | null {
    const numbers = this.numbers();
    if (numbers.length <= maxSamples) return this.median();
    const step = numbers.length / maxSamples;
    const sample: number[] = [];
    for (let i = 0; i < maxSamples; i++) {
      const value = numbers[Math.floor((i + 0.5) * step)];
      if (Number.isFinite(value)) sample.push(value);
    }
    if (sample.length === 0) return null;
    sample.sort((a, b) => a - b);
    const mid = sample.length >>> 1;
    return sample.length % 2 === 0 ? (sample[mid - 1] + sample[mid]) / 2 : sample[mid];
  }

  /** Computed lazily (sorts a copy of the numeric values). Cached afterwards. */
  median(): number | null {
    if (!this.medianComputed) {
      const numbers = this.numbers();
      const finite: number[] = [];
      for (let i = 0; i < numbers.length; i++) {
        if (Number.isFinite(numbers[i])) finite.push(numbers[i]);
      }
      if (finite.length === 0) {
        this.medianValue = null;
      } else {
        finite.sort((a, b) => a - b);
        const mid = finite.length >>> 1;
        this.medianValue =
          finite.length % 2 === 0 ? (finite[mid - 1] + finite[mid]) / 2 : finite[mid];
      }
      this.medianComputed = true;
    }
    return this.medianValue;
  }

  /**
   * Labels and counts in the same order as categories(), without building the
   * per-value bitsets. Cheap enough to run for every low-cardinality column.
   */
  categorySummary(): { labels: string[]; counts: number[] } {
    if (this.cats !== null) return { labels: this.cats.labels, counts: this.cats.counts };
    if (this.summary !== null) return this.summary;
    const tally = new Map<string, number>();
    for (let i = 0; i < this.raw.length; i++) {
      const value = this.raw[i];
      const key = this.isNull(value) ? "(empty)" : value.trim();
      tally.set(key, (tally.get(key) ?? 0) + 1);
    }
    const labels = [...tally.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    this.summary = { labels, counts: labels.map((label) => tally.get(label) ?? 0) };
    return this.summary;
  }

  categories(): CategorySet {
    if (this.cats === null) {
      const index = new Map<string, number>();
      const labels: string[] = [];
      const counts: number[] = [];
      const rowCategory = new Uint32Array(this.raw.length);

      for (let i = 0; i < this.raw.length; i++) {
        const value = this.raw[i];
        const key = this.isNull(value) ? "(empty)" : value.trim();
        let id = index.get(key);
        if (id === undefined) {
          id = labels.length;
          index.set(key, id);
          labels.push(key);
          counts.push(0);
        }
        rowCategory[i] = id;
        counts[id]++;
      }

      const bits = labels.map(() => new BitSet(this.raw.length));
      for (let i = 0; i < rowCategory.length; i++) bits[rowCategory[i]].set(i);

      const order = labels
        .map((_, i) => i)
        .sort((a, b) => (labels[a] < labels[b] ? -1 : labels[a] > labels[b] ? 1 : 0));

      this.cats = {
        labels: order.map((i) => labels[i]),
        counts: order.map((i) => counts[i]),
        bits: order.map((i) => bits[i]),
      };
    }
    return this.cats;
  }
}

/** The column types and meanings the spelling-variant check runs on (as in columnVariants). */
function wantsVariants(type: ColumnType, semantic: Semantic | null): boolean {
  if (skipsSimilarity(semantic)) return false;
  return type === "category" || type === "boolean" || (type === "string" && semantic?.type !== "free_text");
}

/** Exact value counts over the present cells (only for the rare numeric near-key column). */
function countValues(raw: readonly string[], nullMask: BitSet): Map<string, number> {
  const counts = new Map<string, number>();
  for (let i = 0; i < raw.length; i++) if (!nullMask.get(i)) counts.set(raw[i], (counts.get(raw[i]) ?? 0) + 1);
  return counts;
}

/** Parses a cell into the number space of its column type. */
function parseColumnNumber(
  type: ColumnType,
  value: string,
  order: DateOrder,
  locale: NumberLocale,
): number {
  switch (type) {
    case "date":
    case "datetime":
      return parseDate(value, order);
    case "time":
      return parseTimeOfDay(value);
    case "duration":
      return parseDuration(value);
    default:
      return parseNumber(value, locale);
  }
}

/** Sample-only guess used to pick the cheaper ingest path. */
function preInfer(
  sample: readonly string[],
  policy: NullPolicy,
  numberPrior: NumberLocale,
  name: string,
): InferredType {
  let nulls = 0;
  const seen = new Set<string>();
  for (const value of sample) {
    if (isNullWithPolicy(value, policy)) {
      nulls++;
      continue;
    }
    seen.add(value);
  }

  const sampleStats: ColumnStats = {
    nulls,
    distinct: seen.size,
    samples: [],
    topValues: [],
    min: null,
    max: null,
    mean: null,
    stddev: null,
    minLength: null,
    maxLength: null,
    avgLength: null,
  };
  return inferColumnType(
    sample,
    sampleStats,
    sample.length,
    (value) => isNullWithPolicy(value, policy),
    numberPrior,
    name,
  );
}
