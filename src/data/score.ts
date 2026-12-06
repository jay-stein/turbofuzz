import type { ColumnMeta } from "../worker/protocol.js";
import type { DatasetStats } from "./stats.js";
import { TYPE_LABELS, type ColumnType } from "../types.js";
import { OPTIONAL_COMPLETENESS_FACTOR, effectiveOptional } from "./optional-columns.js";

export type ScoreDimension =
  | "completeness"
  | "validity"
  | "uniqueness"
  | "consistency"
  | "timeliness"
  | "accuracy";

/** A check the failing rows of which the drawer can filter to. */
export type ScoreCheckFilter =
  | "nulls"
  | "pattern"
  | "duplicates"
  | "valueAnomalies"
  | "keyDuplicates"
  | "pairCheck"
  | "merge";

export interface ScoreCheck {
  id: string;
  dimension: ScoreDimension;
  /** Plain-language sentence, e.g. “Email” is populated". */
  label: string;
  /** Method/evidence line under the label. */
  detail: string;
  pass: number;
  fail: number;
  /** Excluded from the pass rate (never counted as pass or fail). */
  na: number;
  column: number | null;
  filter: ScoreCheckFilter | null;
  fixLabel: string | null;
  /** When set, the fix converts the column to this type instead of filtering. */
  convertTo?: ColumnType;
  /**
   * Why a conversion is not offered (too many values would be lost). Such a check
   * claims no points and ranks after fixable ones.
   */
  fixBlocked?: string;
  /** The column is optional: its emptiness counts for less and never caps the band. */
  optional?: boolean;
  /** Proposed from column names; the user can turn it off. */
  suggested?: boolean;
  /** The column has no value in any row: the fix is to drop it. */
  emptyColumn?: boolean;
}

/** A conversion that would blank more than this share of values is not offered. */
export const CONVERT_MAX_LOSS_SHARE = 0.1;

export interface DimensionScore {
  dimension: ScoreDimension;
  label: string;
  abbreviation: string;
  /** null when the dimension has no applicable checks (N.A.). */
  score: number | null;
  weight: number;
  checks: ScoreCheck[];
  /** Why the dimension is N.A. (shown in the drawer). */
  note: string | null;
}

export interface DQScore {
  /** Weighted mean of the applicable dimensions; null when none apply. */
  overall: number | null;
  band: "good" | "fair" | "poor" | null;
  dimensions: DimensionScore[];
  /** Columns with no values at all. Not scored: one "drop these" item beats a 100% failure. */
  emptyColumns: { column: number; name: string }[];
  /** Columns treated as optional (detected or marked), by position. */
  optionalColumns: number[];
  /** Why the band is lower than the number alone suggests; null when it is not capped. */
  bandCap: BandCap | null;
  /** The share of rows failing a check, shown beside the headline for information only; null until the rows are counted. */
  rowLimit: RowLimit | null;
  /** One honest sentence for the band ("Fair because 10% of rows fail at least one check"); null when the band is just the number. */
  bandReason: string | null;
  /** Ids of the checks the analyst reviewed and set aside, so the rows-affected pass can leave them out too. */
  setAside?: string[];
}

/** Rows failing at least one deterministic check, and what that does to the headline. */
export interface RowLimit {
  count: number;
  total: number;
}

/** The band a column problem holds the dataset to, with a plain-English reason. */
export interface BandCap {
  band: "fair" | "poor";
  /** The column at fault; null when the cap comes from rows spread across columns. */
  column: number | null;
  reason: string;
}

/**
 * Band-cap thresholds (decision D7): share of a column that is empty or invalid. The row caps
 * (DEC-2026-12-06-01): share of rows with a value failing a check, placeholders not counted.
 */
export const BAND_CAP = {
  fairEmpty: 0.5,
  poorEmpty: 0.75,
  fairInvalid: 0.2,
  poorInvalid: 0.5,
  fairRows: 0.05,
  poorRows: 0.25,
} as const;

export interface DQScoreConfig {
  weights?: Partial<Record<ScoreDimension, number>>;
  bandGood?: number;
  bandFair?: number;
  /** Per column name: true marks it optional, false marks it required. */
  optional?: Record<string, boolean>;
  /** Checks the analyst reviewed and set aside, by id, with the failing count they reviewed: they stop counting until more rows fail. */
  reviewed?: Record<string, number>;
  /** false keeps the plain number-only band (the pre-cap behaviour). */
  capBand?: boolean;
  /**
   * Distinct rows failing at least one check; counted separately (one pass in the worker). Absent: no row
   * limit yet. `defects` leaves out rows whose only failure is a placeholder; it caps the band (decision
   * DEC-2026-12-06-01).
   */
  rowsAffected?: { count: number; total: number; defects?: number } | null;
  /**
   * Rows equal to another row on every column except the id column(s), counted in the
   * worker (blank matches blank). With an id, no two rows are ever exact duplicates, so
   * this is what keeps Uniqueness honest. Absent or null until counted.
   */
  nearDuplicates?: { rows: number; groups: number; ignored: string } | null;
}

function sentenceCase(word: string): string {
  return word.replace(/^./, (c) => c.toUpperCase());
}

export const DEFAULT_DQ_CONFIG: Required<{
  weights: Record<ScoreDimension, number>;
  bandGood: number;
  bandFair: number;
}> = {
  weights: {
    completeness: 30,
    validity: 30,
    uniqueness: 15,
    consistency: 15,
    timeliness: 10,
    accuracy: 0,
  },
  bandGood: 90,
  bandFair: 75,
};

const DIMENSION_LABELS: Record<ScoreDimension, { label: string; abbreviation: string }> = {
  completeness: { label: "Completeness", abbreviation: "Comp" },
  validity: { label: "Validity", abbreviation: "Valid" },
  uniqueness: { label: "Uniqueness", abbreviation: "Uniq" },
  consistency: { label: "Consistency", abbreviation: "Cons" },
  timeliness: { label: "Timeliness", abbreviation: "Time" },
  accuracy: { label: "Accuracy", abbreviation: "Acc" },
};

/** Counts are rendered with locale separators for readability. */
function formatCount(value: number): string {
  return value.toLocaleString();
}

/**
 * Weighted data-quality score over the applicable dimensions (plan §3). The
 * score is dataset-level: all rows after the current step pipeline, ignoring
 * filters. Not-applicable results are excluded from pass rates — never counted
 * as failures — and advisory findings (outliers, near-duplicates, drift) are
 * deliberately absent. Display only: nothing here changes the data.
 */
export function computeDQScore(
  columns: readonly ColumnMeta[],
  stats: DatasetStats,
  rowCount: number,
  config: DQScoreConfig = {},
  userChecks: readonly ScoreCheck[] = [],
): DQScore {
  const weights = { ...DEFAULT_DQ_CONFIG.weights, ...(config.weights ?? {}) };
  const bandGood = config.bandGood ?? DEFAULT_DQ_CONFIG.bandGood;
  const bandFair = config.bandFair ?? DEFAULT_DQ_CONFIG.bandFair;

  const checks: ScoreCheck[] = [];
  const contentColumns = columns
    .map((meta, column) => ({ meta, column }))
    .filter(({ meta }) => meta.role !== "provenance");
  // A column with nothing in it (Excel padding, unused fields) is one completeness failure with one fix (drop it), and is left out
  // of every other check, where it would fail them all for the same reason.
  const isEmpty = ({ meta }: { meta: ColumnMeta }): boolean =>
    rowCount > 0 && meta.stats.nulls >= rowCount;
  const emptyColumns = contentColumns
    .filter(isEmpty)
    .map(({ meta, column }) => ({ column, name: meta.name }));
  const scoredColumns = contentColumns.filter((entry) => !isEmpty(entry));
  const optionalSet = effectiveOptional(columns, rowCount, config.optional ?? {});

  // Completeness: every column's cells must be populated.
  contentColumns.forEach(({ meta, column }) => {
    const blank = isEmpty({ meta });
    if (blank) {
      checks.push({
        id: `completeness.${column}`,
        dimension: "completeness",
        label: `“${meta.name}” is populated`,
        detail: `empty in every one of ${formatCount(rowCount)} rows`,
        pass: 0,
        fail: rowCount,
        na: 0,
        column,
        filter: null,
        fixLabel: "Drop column",
        emptyColumn: true,
      });
      return;
    }
    checks.push({
      id: `completeness.${column}`,
      dimension: "completeness",
      label: `“${meta.name}” is populated`,
      detail: `${formatCount(meta.stats.nulls)} of ${formatCount(rowCount)} cells empty`,
      pass: Math.max(0, rowCount - meta.stats.nulls),
      fail: meta.stats.nulls,
      na: 0,
      column,
      filter: meta.stats.nulls > 0 ? "nulls" : null,
      fixLabel: meta.stats.nulls > 0 ? "Review empties" : null,
      ...(optionalSet.has(column) ? { optional: true } : {}),
    });
  });

  // Validity: cells that conform to the column's intended type and any
  // dominant format. Each bad cell is counted once per column: the exact
  // non-conforming count (one pass over all rows) replaces the sampled
  // type-conflict count, and "stored as Text" is evidence on the same check
  // rather than a second failing check over the same cells.
  scoredColumns.forEach(({ meta, column }) => {
    const reasons: string[] = [];
    const conformance = meta.conformance ?? null;
    let nonConforming = 0;
    let convertTo: ColumnType | undefined;
    let fixBlocked: string | undefined;
    if (conformance !== null) {
      nonConforming = conformance.nonConforming;
      const intendedLabel = TYPE_LABELS[conformance.intended];
      if (nonConforming > 0) {
        reasons.push(`${formatCount(nonConforming)} don't parse as ${intendedLabel}`);
      }
      if (meta.type !== conformance.intended) {
        reasons.push(`stored as ${TYPE_LABELS[meta.type]}, but ${intendedLabel} fits`);
        convertTo = conformance.intended;
      }
    }
    let mixed = 0;
    for (const suggestion of meta.suggestions) {
      if (suggestion.kind === "typeConflict" && conformance === null) {
        nonConforming += suggestion.count;
        reasons.push(`${formatCount(suggestion.count)} don't parse as ${suggestion.columnType}`);
      } else if (suggestion.kind === "mixedNumber") {
        mixed += suggestion.count;
        reasons.push(`${formatCount(suggestion.count)} mix decimal conventions`);
      }
      // Formula-like cells are an export-safety matter, not a validity failure.
    }
    const patternOff = meta.pattern?.offCount ?? 0;
    if (patternOff > 0) {
      reasons.push(
        `${formatCount(patternOff)} don't match ${meta.pattern?.mask ?? "the dominant format"}`,
      );
    }
    const nonNull = Math.max(0, rowCount - meta.stats.nulls);
    if (convertTo !== undefined && nonNull > 0 && nonConforming / nonNull > CONVERT_MAX_LOSS_SHARE) {
      fixBlocked = `Converting would blank ${formatCount(nonConforming)} of ${formatCount(nonNull)} values (${Math.round((nonConforming / nonNull) * 100)}%), so it is not offered. Review the non-conforming values or keep the column as text.`;
      convertTo = undefined;
    }
    // Off-format and non-conforming cells overlap; take the larger, then add the
    // disjoint mixed-decimal cells.
    const fail = Math.min(Math.max(nonConforming, patternOff) + mixed, nonNull);
    checks.push({
      id: `validity.${column}`,
      dimension: "validity",
      label: `“${meta.name}” parses cleanly`,
      detail:
        reasons.length > 0
          ? reasons.join(" · ") + (fixBlocked !== undefined ? ` · ${fixBlocked}` : "")
          : "every value matches its type and format",
      pass: Math.max(0, nonNull - fail),
      fail,
      na: meta.stats.nulls,
      column,
      filter: patternOff > 0 ? "pattern" : null,
      fixLabel:
        convertTo !== undefined && fail > 0
          ? `Convert to ${TYPE_LABELS[convertTo]}`
          : patternOff > 0
            ? "Show off-format"
            : null,
      ...(convertTo !== undefined && fail > 0 ? { convertTo } : {}),
      ...(fixBlocked !== undefined ? { fixBlocked } : {}),
    });

    // Dates written several ways in one column all parse, but the column is not
    // consistent: rows outside the most common format fail this check.
    const formats = meta.dateFormats ?? null;
    if (formats !== null && formats.minority > 0) {
      const lead = formats.formats[0];
      checks.push({
        id: `validity.dateformat.${column}`,
        dimension: "validity",
        label: `“${meta.name}” uses one date format`,
        detail: `${formatCount(formats.minority)} of ${formatCount(formats.total)} dates are not ${lead?.label ?? "the main format"} · ${formats.formats
          .slice(0, 3)
          .map((f) => `${f.label} ×${formatCount(f.count)}`)
          .join(", ")}${formats.ambiguous ? " · day and month order cannot be told apart" : ""}`,
        pass: formats.total - formats.minority,
        fail: formats.minority,
        na: meta.stats.nulls,
        column,
        filter: null,
        fixLabel: formats.ambiguous || formats.formats.some((f) => f.label.includes("hh:mm")) ? null : "Standardise to yyyy-mm-dd",
      });
    }

    // Dates that contradict themselves (day-first in some rows, month-first in others): the column stays
    // text and the person picks one reading. The rows that disagree with the larger side count as failing.
    const conflict = meta.dateConflict ?? null;
    if (conflict !== null) {
      const minority = Math.min(conflict.dayFirst, conflict.monthFirst);
      checks.push({
        id: `validity.dateconflict.${column}`,
        dimension: "validity",
        label: `“${meta.name}” uses one date order`,
        detail: `${formatCount(conflict.dayFirst)} dates are day-first and ${formatCount(conflict.monthFirst)} month-first: pick one reading. Nothing was converted`,
        pass: Math.max(0, conflict.total - minority),
        fail: minority,
        na: meta.stats.nulls,
        column,
        filter: null,
        fixLabel: null,
      });
    }

    // Text that was decoded with the wrong encoding and stored that way ("Ã©" for "é").
    const mojibake = meta.mojibake ?? null;
    if (mojibake !== null) {
      checks.push({
        id: `validity.mojibake.${column}`,
        dimension: "validity",
        label: `“${meta.name}” text is read correctly`,
        detail: `${formatCount(mojibake.count)} of ${formatCount(mojibake.total)} values look wrongly decoded (mojibake), e.g. ${mojibake.examples
          .map((e) => `“${e.from}”${e.to === null ? "" : ` for “${e.to}”`}`)
          .join(", ")}`,
        pass: mojibake.total - mojibake.count,
        fail: mojibake.count,
        na: meta.stats.nulls,
        column,
        filter: null,
        fixLabel: mojibake.fixable > 0 ? "Repair the text" : "Show rows",
      });
    }

    // Values outside the range the column name implies (an age of 240, 130%).
    const range = meta.rangeViolation ?? null;
    if (range !== null && range.count > 0) {
      checks.push({
        id: `validity.range.${column}`,
        dimension: "validity",
        label: `“${meta.name}” stays in a plausible range`,
        detail: `${range.sentence} · ${formatCount(range.count)} of ${formatCount(range.checked)} values are outside it (e.g. ${range.examples.join(", ")})`,
        pass: range.checked - range.count,
        fail: range.count,
        na: meta.stats.nulls,
        column,
        filter: null,
        fixLabel: "Review values",
      });
    }

    // "10%" beside 0.05: a percentage reads as 10, two hundred times the fractions around it.
    const percentMix = meta.stats.percentMix;
    if (percentMix !== undefined) {
      checks.push({
        id: `validity.percentmix.${column}`,
        dimension: "validity",
        label: `“${meta.name}” writes shares on one scale`,
        detail: `${formatCount(percentMix.percent)} written as percentages (e.g. “${percentMix.examples[0] ?? ""}”), ${formatCount(percentMix.plain)} as fractions (e.g. “${percentMix.plainExample}”)`,
        pass: percentMix.plain,
        fail: percentMix.percent,
        na: meta.stats.nulls,
        column,
        filter: null,
        fixLabel: "Review values",
      });
    }

    // Currency symbols or thousands separators on only some of the numbers.
    const symbols = meta.numberSymbols ?? null;
    if (symbols !== null && symbols.minority > 0) {
      checks.push({
        id: `validity.symbols.${column}`,
        dimension: "validity",
        label: `“${meta.name}” writes numbers one way`,
        detail: `${formatCount(symbols.withSymbol)} have a currency symbol or thousands separator (e.g. “${symbols.example}”), ${formatCount(symbols.plain)} do not`,
        pass: symbols.total - symbols.minority,
        fail: symbols.minority,
        na: meta.stats.nulls,
        column,
        filter: null,
        fixLabel: "Strip symbols",
      });
    }

    // Type downgrade without a measured conformance (e.g. a boolean near-miss):
    // keep the sampled advisory check.
    const downgrade = meta.typeDowngrade ?? null;
    if (meta.type === "string" && downgrade !== null && downgrade.ambiguous === true) {
      // Every value fits a number, but 119,942 is 119.942 or 119942 and only the person can say which.
      const first = downgrade.examples[0] ?? "119,942";
      const asThousands = first.replace(/[.,]/g, "");
      const asDecimals = first.replace(",", ".");
      const sample = `“${first}”`;
      checks.push({
        id: `validity.downgrade.${column}`,
        dimension: "validity",
        label: `“${meta.name}” has numbers where the decimal mark is unclear`,
        detail: `${sample} could be thousands (${asThousands}) or decimals (${asDecimals}). Nothing was converted: choose how to read these numbers`,
        pass: 0,
        fail: nonNull,
        na: meta.stats.nulls,
        column,
        filter: null,
        fixLabel: "Choose how to read these numbers",
        convertTo: downgrade.candidate,
      });
    } else if (meta.type === "string" && downgrade !== null && conformance === null) {
      const share = Math.min(1, Math.max(0, downgrade.share));
      const passValues = Math.round(share * nonNull);
      const candidateLabel = TYPE_LABELS[downgrade.candidate];
      const blocked = 1 - share > CONVERT_MAX_LOSS_SHARE;
      const blockers =
        downgrade.examples.length > 0
          ? downgrade.examples
              .slice(0, 3)
              .map((value) => `“${value}”`)
              .join(", ")
          : "a minority of values";
      checks.push({
        id: `validity.downgrade.${column}`,
        dimension: "validity",
        label: `“${meta.name}” is stored as Text — ${Math.round(share * 100)}% of values look like ${candidateLabel}`,
        detail: `${formatCount(passValues)} of ${formatCount(nonNull)} values fit ${candidateLabel} · blocked by ${blockers} · sampled`,
        pass: passValues,
        fail: Math.max(0, nonNull - passValues),
        na: meta.stats.nulls,
        column,
        filter: null,
        fixLabel: blocked ? null : `Convert to ${candidateLabel}`,
        ...(blocked
          ? {
              fixBlocked: `Only ${Math.round(share * 100)}% of values fit ${candidateLabel}, so converting would blank too many. Keep it as text.`,
            }
          : { convertTo: downgrade.candidate }),
      });
    }
  });

  // Consistency: one spelling per value. Case, spacing and accent variants are
  // deterministic, so rows in a minority spelling fail; fuzzy matches stay advisory.
  scoredColumns.forEach(({ meta, column }) => {
    const variants = meta.variants ?? null;
    if (variants === null || variants.minorityRows === 0) return;
    const nonNull = Math.max(0, rowCount - meta.stats.nulls);
    const fail = Math.min(variants.minorityRows, nonNull);
    const first = variants.examples[0]?.spellings.slice(0, 3).map((s) => `“${s.value}”`).join(", ");
    checks.push({
      id: `consistency.variants.${column}`,
      dimension: "consistency",
      label: `“${meta.name}” uses one spelling per value`,
      detail: `${formatCount(variants.groups)} value${variants.groups === 1 ? " is" : "s are"} spelled more than one way (${first ?? ""}) · ${formatCount(fail)} rows in a minority spelling`,
      pass: Math.max(0, nonNull - fail),
      fail,
      na: meta.stats.nulls,
      column,
      filter: "merge",
      fixLabel: "Merge spellings",
    });
  });

  // Uniqueness: exact duplicate rows (null-key hygiene comes with keydup). Once rows repeating
  // apart from the id are counted, that check replaces this one: with an id column no two rows are
  // ever exactly equal, so this would always pass and water the repeats down.
  const near = config.nearDuplicates ?? null;
  if (near === null) checks.push({
    id: "uniqueness.rows",
    dimension: "uniqueness",
    label: "Rows are unique",
    detail: `${formatCount(stats.duplicateRows)} duplicate rows in ${formatCount(
      stats.duplicateGroups,
    )} group${stats.duplicateGroups === 1 ? "" : "s"}`,
    pass: Math.max(0, rowCount - stats.duplicateRows),
    fail: stats.duplicateRows,
    na: 0,
    column: null,
    filter: stats.duplicateRows > 0 ? "duplicates" : null,
    fixLabel: stats.duplicateRows > 0 ? "Show duplicates" : null,
  });

  // Uniqueness: rows that repeat once the id column is set aside (the same record entered
  // twice under two ids). Its rows are shown from the matching finding on the Issues tab.
  if (near !== null) {
    checks.push({
      id: "uniqueness.rowsIgnoringId",
      dimension: "uniqueness",
      label: `Rows are unique apart from ${near.ignored}`,
      detail: `${formatCount(near.rows)} row${near.rows === 1 ? " repeats" : "s repeat"} another row when ${near.ignored} is ignored (${formatCount(near.groups)} group${near.groups === 1 ? "" : "s"})`,
      pass: Math.max(0, rowCount - near.rows),
      fail: near.rows,
      na: 0,
      column: null,
      filter: null,
      fixLabel: null,
    });
  }

  // Checks the analyst reviewed ("not a problem") pass in full until more rows fail. That holds
  // for user-run checks too: a suggested pair (end latitude above start latitude) is set aside the same way.
  const reviewed = config.reviewed ?? {};
  const setAside: string[] = [];
  const aside = (check: ScoreCheck): ScoreCheck => {
    const seen = reviewed[check.id];
    if (seen === undefined || check.fail === 0 || check.fail > seen) return check;
    setAside.push(check.id);
    return { ...check, pass: check.pass + check.fail, fail: 0, detail: `${check.detail} · reviewed and set aside` };
  };
  for (let i = 0; i < checks.length; i++) checks[i] = aside(checks[i]!);
  const byDimension = new Map<ScoreDimension, ScoreCheck[]>();
  for (const check of checks) {
    const list = byDimension.get(check.dimension);
    if (list === undefined) byDimension.set(check.dimension, [check]);
    else list.push(check);
  }
  // User-run checks (pair comparisons, key duplicates, freshness rules) score
  // Consistency/Timeliness/Uniqueness once they exist.
  for (const check of userChecks.map(aside)) {
    const list = byDimension.get(check.dimension);
    if (list === undefined) byDimension.set(check.dimension, [check]);
    else list.push(check);
  }

  const notApplicableNotes: Partial<Record<ScoreDimension, string>> = {
    consistency: "Run a “Compare with…” check or open Reports to score consistency.",
    timeliness: "Pick a freshness rule for a date column to score timeliness.",
    accuracy: "No reference data available (offline).",
  };

  const dimensions: DimensionScore[] = (
    ["completeness", "validity", "uniqueness", "consistency", "timeliness", "accuracy"] as const
  ).map((dimension) => {
    const dimensionChecks = byDimension.get(dimension) ?? [];
    let pass = 0;
    let fail = 0;
    let na = 0;
    for (const check of dimensionChecks) {
      // An optional column's blanks count for a fraction; the cells still show.
      const factor = check.optional === true ? OPTIONAL_COMPLETENESS_FACTOR : 1;
      pass += check.pass;
      fail += check.fail * factor;
      na += check.na;
    }
    const applicable = pass + fail;
    return {
      dimension,
      label: DIMENSION_LABELS[dimension].label,
      abbreviation: DIMENSION_LABELS[dimension].abbreviation,
      score: applicable === 0 ? null : (pass / applicable) * 100,
      weight: weights[dimension] ?? 0,
      checks: dimensionChecks,
      note:
        applicable === 0
          ? (notApplicableNotes[dimension] ?? "Not applicable to this dataset.")
          : null,
    };
  });

  let weightSum = 0;
  let weighted = 0;
  for (const dimension of dimensions) {
    if (dimension.score === null || dimension.weight <= 0) continue;
    weightSum += dimension.weight;
    weighted += dimension.weight * dimension.score;
  }
  const weightedMean = weightSum === 0 ? null : weighted / weightSum;
  const bandOf = (value: number | null): DQScore["band"] =>
    value === null ? null : value >= bandGood ? "good" : value >= bandFair ? "fair" : "poor";
  // Rows failing a check are reported beside the headline, but the headline stays the weighted mean of the dimensions:
  // legitimate placeholders ("Unknown", "N/A") would otherwise read as defects.
  const affected = config.rowsAffected;
  const counted = affected !== undefined && affected !== null && affected.total === rowCount && rowCount > 0;
  const overall = weightedMean;
  const rowLimit: RowLimit | null = counted ? { count: affected.count, total: affected.total } : null;
  const numberBand = bandOf(overall);
  const rank = { good: 2, fair: 1, poor: 0 } as const;
  const columnCap = config.capBand === false ? null : findBandCap(scoredColumns, optionalSet, rowCount, byDimension.get("validity") ?? []);
  const rowCap = config.capBand === false || !counted ? null : rowBandCap(affected.defects, affected.total);
  // The stricter cap wins; on a tie the column one, which names where to look.
  const bandCap = rowCap !== null && (columnCap === null || rank[rowCap.band] < rank[columnCap.band]) ? rowCap : columnCap;
  const band =
    numberBand !== null && bandCap !== null && rank[bandCap.band] < rank[numberBand]
      ? bandCap.band
      : numberBand;

  const bandReason =
    band !== null && bandCap !== null && band !== numberBand ? `${sentenceCase(band)} because ${bandCap.reason}` : null;

  return {
    overall,
    band,
    rowLimit,
    bandReason,
    setAside,
    dimensions,
    emptyColumns,
    optionalColumns: [...optionalSet].sort((a, b) => a - b),
    bandCap: band !== numberBand ? bandCap : null,
  };
}

/**
 * The overall score if these checks passed in full, pooled exactly as computeDQScore pools
 * them. Pure arithmetic over counts already made, so it reads no rows: with no ids it equals
 * `score.overall`, and the difference is what fixing those checks would add.
 */
export function overallIfPassed(score: DQScore, passed: ReadonlySet<string>): number | null {
  let weightSum = 0;
  let weighted = 0;
  for (const dimension of score.dimensions) {
    if (dimension.weight <= 0) continue;
    let pass = 0;
    let fail = 0;
    for (const check of dimension.checks) {
      if (passed.has(check.id)) {
        pass += check.pass + check.fail;
        continue;
      }
      pass += check.pass;
      fail += check.fail * (check.optional === true ? OPTIONAL_COMPLETENESS_FACTOR : 1);
    }
    if (pass + fail === 0) continue;
    weightSum += dimension.weight;
    weighted += dimension.weight * (pass / (pass + fail)) * 100;
  }
  return weightSum === 0 ? null : weighted / weightSum;
}

/** Points the overall score gains if these checks passed in full; 0 when nothing is scored. */
export function pointsIfPassed(score: DQScore, passed: ReadonlySet<string>): number {
  if (passed.size === 0) return 0;
  const now = overallIfPassed(score, new Set());
  const after = overallIfPassed(score, passed);
  return now === null || after === null ? 0 : Math.max(0, after - now);
}

export interface ColumnScore {
  /** 0-100, or null when none of the column's checks apply. */
  score: number | null;
  /** The dimensions that went into it, with the weight each carried. */
  parts: { dimension: ScoreDimension; label: string; rate: number; weight: number }[];
}

/**
 * One column's score, by the same formula as the dataset score restricted to that
 * column's checks: a pass rate per dimension (optional blanks at their reduced
 * weight), averaged with the dimension weights over the dimensions that apply.
 * For a one-column dataset it equals the dataset score.
 */
export function columnScore(score: DQScore, column: number): ColumnScore {
  const parts: ColumnScore["parts"] = [];
  let weightSum = 0;
  let weighted = 0;
  for (const dimension of score.dimensions) {
    if (dimension.weight <= 0) continue;
    let pass = 0;
    let fail = 0;
    for (const check of dimension.checks) {
      if (check.column !== column) continue;
      pass += check.pass;
      fail += check.fail * (check.optional === true ? OPTIONAL_COMPLETENESS_FACTOR : 1);
    }
    if (pass + fail === 0) continue;
    const rate = (pass / (pass + fail)) * 100;
    parts.push({ dimension: dimension.dimension, label: dimension.label, rate, weight: dimension.weight });
    weightSum += dimension.weight;
    weighted += dimension.weight * rate;
  }
  return { score: weightSum === 0 ? null : weighted / weightSum, parts };
}

/**
 * Rows spread across columns that hold the band down (DEC-2026-12-06-01). The number pools cells,
 * so 5,000 bad rows among a hundred thousand and seventeen columns still read 99; the band says what
 * an analyst would. Placeholders do not count (the reason the clean-rows headline was reverted).
 */
function rowBandCap(defects: number | undefined, total: number): BandCap | null {
  if (defects === undefined || total === 0) return null;
  const share = defects / total;
  if (share <= BAND_CAP.fairRows) return null;
  const percent = share * 100;
  const shown = percent < 10 ? percent.toFixed(1) : String(Math.round(percent));
  return {
    band: share > BAND_CAP.poorRows ? "poor" : "fair",
    column: null,
    reason: `${shown}% of rows (${formatCount(defects)}) have a value that fails a check`,
  };
}

/**
 * The worst single-column problem that holds the band down (decision D7): a
 * required column more than half empty, or any column with more than a fifth of
 * its populated values failing a deterministic check, caps the band at fair;
 * three-quarters empty or half invalid caps it at poor. A good average can hide
 * a column that is mostly unusable, and the band should not.
 */
function findBandCap(
  scored: readonly { meta: ColumnMeta; column: number }[],
  optional: ReadonlySet<number>,
  rowCount: number,
  validity: readonly ScoreCheck[],
): BandCap | null {
  let worst: BandCap | null = null;
  const consider = (candidate: BandCap): void => {
    if (worst === null || (candidate.band === "poor" && worst.band === "fair")) worst = candidate;
  };
  for (const { meta, column } of scored) {
    if (optional.has(column) || rowCount === 0) continue;
    const empty = meta.stats.nulls / rowCount;
    if (empty > BAND_CAP.fairEmpty) {
      consider({
        band: empty > BAND_CAP.poorEmpty ? "poor" : "fair",
        column,
        reason: `“${meta.name}” is ${Math.round(empty * 100)}% empty`,
      });
    }
  }
  for (const check of validity) {
    // Only values that fail outright cap the band; a column written two ways still parses.
    if (check.column === null || !/^validity\.\d+$/.test(check.id)) continue;
    const populated = check.pass + check.fail;
    if (populated === 0) continue;
    const invalid = check.fail / populated;
    if (invalid > BAND_CAP.fairInvalid) {
      const name = scored.find((entry) => entry.column === check.column)?.meta.name ?? "A column";
      consider({
        band: invalid > BAND_CAP.poorInvalid ? "poor" : "fair",
        column: check.column,
        reason: `“${name}” has ${Math.round(invalid * 100)}% invalid values`,
      });
    }
  }
  return worst;
}
