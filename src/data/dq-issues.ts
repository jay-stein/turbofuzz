import type { Finding } from "./findings.js";
import { IMPACT, TITLES, maskToWords, n, plural } from "./dq-copy.js";
import { maskValue } from "./mask-value.js";
import { suggestedPairColumns } from "./pair-checks.js";
import { recodePairs, showSpaces } from "./variants.js";
import { columnScore, type ColumnScore, type DQScore, type ScoreCheck } from "./score.js";
import { TYPE_LABELS, type ColumnType } from "../types.js";
import type { ColumnMeta } from "../worker/protocol.js";
import type { DateOrder } from "../parse/dates.js";
import { parseNumber } from "../parse/numbers.js";

/**
 * ONE issue list for the Quality page. Scored checks that fail become "fix"
 * issues, advisory findings become "review", and duplicates stay "info". Each issue
 * carries plain evidence, a measurable impact line and, where a safe automatic fix
 * exists, the steps that run it.
 */
export type IssueSeverity = "fix" | "review" | "info";

export type IssueKind =
  | "variants"
  | "placeholders"
  | "unreadable"
  | "offFormat"
  | "dateFormat"
  /** Slashed dates that are day-first in some rows and month-first in others. */
  | "dateConflict"
  /** Text decoded with the wrong encoding ("Ã©" for "é"). */
  | "mojibake"
  | "numberSymbols"
  /** Percentages ("10%") beside fractions (0.05) in one number column. */
  | "percentMix"
  | "outOfRange"
  | "empty"
  | "emptyColumn"
  | "duplicates"
  /** A column that looks like the record key but repeats (different rows, same id). */
  | "keyDuplicates"
  /** Smart Deduplicate: rows equal on every column but the id (one record entered twice under two ids). */
  | "smartDuplicates"
  /** Two date columns whose order the names imply (ship after order) disagree in some rows. */
  | "pairOrder"
  /** Two number columns whose order the names imply (max at least min) disagree in some rows. */
  | "pairRange"
  | "review"
  | "other";

/** One undoable change an issue's fix performs. Each runs as its own Recipe step. */
export interface FixPreviewLine {
  from: string;
  to: string;
  count: number;
}

export type FixStep =
  | {
      kind: "standardise";
      column: number;
      pairs: [string, string][];
      preview: FixPreviewLine[];
      /** All groups with every spelling, for the one-by-one review. */
      groups?: { spellings: { value: string; count: number }[] }[];
    }
  | { kind: "placeholders"; column: number; tokens: string[]; preview: FixPreviewLine[] }
  | { kind: "convert"; column: number; to: ColumnType }
  | { kind: "dropColumn"; column: number; preview: FixPreviewLine[] }
  | { kind: "dateFormat"; column: number; order: DateOrder; preview: FixPreviewLine[] }
  | { kind: "mojibake"; column: number; preview: FixPreviewLine[] }
  | { kind: "numberSymbols"; column: number; locale: "dot" | "comma"; preview: FixPreviewLine[] };

export type DistClass = "variant" | "target" | "placeholder" | "neutral";

export interface DistRow {
  label: string;
  count: number;
  cls: DistClass;
  /** Words before the label when it is an example rather than the whole group ("plain, like" 950). */
  note?: string;
}

/** How a symbol-bearing number is written, from one example: "with $", "with commas". */
function symbolName(example: string): string {
  const v = example.trim();
  if (/^\(.*\)$/.test(v)) return "in brackets";
  const currency = /[$€£¥₹]/.exec(v);
  if (currency !== null) return `with ${currency[0]}`;
  return v.includes(",") ? "with commas" : "with dots";
}

/** The NOW and AFTER CLEAN groups of a spelling or placeholder issue. */
export interface DistData {
  now: DistRow[];
  after: DistRow[];
}

export interface PageIssue {
  id: string;
  severity: IssueSeverity;
  kind: IssueKind;
  column: number | null;
  columnName: string | null;
  title: string;
  /** One plain evidence line (counts, never raw masks). */
  evidence: string;
  /** One measurable consequence, or null. */
  impact: string | null;
  /** Points the fix would add to the overall score; only for "fix" issues with a real fix. */
  points: number | null;
  /** Up to three example values, masked when the column may be sensitive. */
  examples: string[];
  dist: DistData | null;
  fixes: FixStep[];
  /** Button text for the fix, or null when there is nothing to apply. */
  fixLabel: string | null;
  /** True when the fix only does safe, reversible tidying (spelling, placeholders). */
  batchSafe: boolean;
  check?: ScoreCheck;
  /** Row filters offered beside "Show rows", one per side of a conflict. */
  sides?: { label: string; special: "dateDayFirst" | "dateMonthFirst"; count: number }[];
  finding?: Finding;
  /** Rows the issue touches (for ordering and the health strip). */
  rows: number;
  /** An empty-cells issue on a column treated as optional (shown as info, never ranked). */
  optional?: boolean;
  /** Repeated rows the card can remove as one step: compared ignoring these columns (none: exact repeats). */
  dedupe?: { ignore: number[]; ignoredNames: string; rows: number };
}

export interface ColumnHealth {
  column: number;
  name: string;
  type: ColumnType;
  /** Rows with a problem that can be fixed. */
  fixRows: number;
  /** Rows worth reviewing (empty, probable codes). */
  reviewRows: number;
  /** Shares of all rows, 0..1: fixable problems, things to review, and the clean rest. */
  fixShare: number;
  reviewShare: number;
  cleanShare: number;
  chips: string[];
  sensitive: boolean;
  /** This column's own score (0-100) and how it was made; null without a score. */
  score?: ColumnScore | null;
}

export interface IssueInputs {
  score: DQScore;
  metas: readonly ColumnMeta[];
  rowCount: number;
  review: readonly Finding[];
  /** Columns the engine flagged (and the user has not dismissed), by index. */
  sensitiveColumns: ReadonlySet<number>;
}

const MAX_DIST_ROWS = 8;

function weightSum(score: DQScore): number {
  return score.dimensions.reduce(
    (sum, d) => sum + (d.score === null || d.weight <= 0 ? 0 : d.weight),
    0,
  );
}

/** Points the overall score gains if every failing cell in `check` is fixed. */
function gain(score: DQScore, check: ScoreCheck, weight: number, total: number): number {
  const applicable = check.pass + check.fail;
  if (applicable === 0 || total <= 0) return 0;
  return (check.fail / applicable) * (weight / total) * 100;
}

/** Points gained by dropping one empty column: its share of the cells its dimension scores, times the dimension's share of the score. */
function emptyColumnPoints(checks: readonly ScoreCheck[], check: ScoreCheck, weight: number, total: number): number {
  const cells = checks.reduce((sum, c) => sum + c.pass + c.fail, 0);
  if (cells <= 0 || total <= 0) return 0;
  return (check.fail / cells) * (weight / total) * 100;
}

function placeholderTokens(meta: ColumnMeta): { label: string; count: number }[] {
  return meta.nullTokens.filter((token) => token.label.trim() !== "" && token.count > 0);
}

/** NOW and AFTER CLEAN bars for one issue: spellings only, or junk text only, never both. */
function distFor(meta: ColumnMeta, part: "variants" | "placeholders"): DistData | null {
  const variants = part === "variants" ? (meta.variants ?? null) : null;
  const tokens = part === "placeholders" ? placeholderTokens(meta) : [];
  if ((variants === null || variants.minorityRows === 0) && tokens.length === 0) return null;
  const now: DistRow[] = [];
  const after: DistRow[] = [];
  for (const group of variants?.examples ?? []) {
    const [canonical, ...rest] = group.spellings;
    if (canonical === undefined) continue;
    now.push({ label: showSpaces(canonical.value), count: canonical.count, cls: "target" });
    for (const other of rest) now.push({ label: showSpaces(other.value), count: other.count, cls: "variant" });
    after.push({
      label: canonical.value.trim(),
      count: group.spellings.reduce((sum, s) => sum + s.count, 0),
      cls: "target",
    });
  }
  now.sort((a, b) => b.count - a.count);
  after.sort((a, b) => b.count - a.count);
  const missing = tokens.reduce((sum, token) => sum + token.count, 0);
  for (const token of tokens) now.push({ label: token.label, count: token.count, cls: "placeholder" });
  if (missing > 0) after.push({ label: "(missing)", count: missing, cls: "placeholder" });
  return { now: now.slice(0, MAX_DIST_ROWS * 2), after };
}

function examplesFor(meta: ColumnMeta, mask: boolean, values: readonly string[]): string[] {
  const shown = values.filter((v) => v.trim() !== "").slice(0, 3);
  return mask ? shown.map(maskValue) : shown;
}

/** "ship_date is before order_date in 198 rows": a suggested pair check with failures. */
function pairOrderIssue(
  check: ScoreCheck,
  pair: { a: number; b: number },
  metas: readonly ColumnMeta[],
): PageIssue | null {
  const later = metas[pair.a];
  const earlier = metas[pair.b];
  if (later === undefined || earlier === undefined) return null;
  const compared = check.pass + check.fail;
  const finding: Finding = {
    id: `pairorder.${pair.a}.${pair.b}`,
    report: "quality.constraintViolations",
    severity: "review",
    title: check.label,
    evidence: [{ metric: "rows out of order", value: n(check.fail), n: check.fail }],
    impact: { rows: check.fail, columns: [pair.a, pair.b] },
    fixLabel: "Show rows",
    action: { kind: "pairCheck", a: pair.a, b: pair.b, operator: "gte" },
  };
  return {
    id: `pairorder.${pair.a}.${pair.b}`,
    severity: "review",
    // Dates in the wrong order belong with the date work; a max below its min is a judgement call.
    kind: later.type === "date" || later.type === "datetime" ? "pairOrder" : "pairRange",
    column: pair.a,
    columnName: later.name,
    title: `“${later.name}” is ${later.type === "date" || later.type === "datetime" ? "before" : "below"} “${earlier.name}” in ${n(check.fail)} ${plural(check.fail, "row", "rows")}`,
    evidence: `${n(check.fail)} of ${n(compared)} ${plural(compared, "row", "rows")} with both values. The order is implied by the column names; rows with either value missing are not counted`,
    impact:
      later.type === "date" || later.type === "datetime"
        ? `Durations worked out from these two columns come out negative in ${n(check.fail)} ${plural(check.fail, "row", "rows")}`
        : null,
    points: null,
    examples: [],
    dist: null,
    fixes: [],
    fixLabel: "Show rows",
    batchSafe: false,
    check,
    finding,
    rows: check.fail,
  };
}

/** Builds the single ranked issue list. */
export function buildIssues(input: IssueInputs): PageIssue[] {
  const { score, metas, rowCount, review, sensitiveColumns } = input;
  const total = weightSum(score);
  const weights = new Map(score.dimensions.map((d) => [d.dimension, d.weight] as const));
  const issues: PageIssue[] = [];
  const rangeColumns = new Set<number>();

  // --- spelling variants (junk text in the same column is its own issue, below) ---
  for (const dimension of score.dimensions) {
    for (const check of dimension.checks) {
      // A name-implied order (ship after order) that some rows break: worth reviewing, never auto-fixed.
      const pair = check.suggested === true && check.fail > 0 ? suggestedPairColumns(check.id) : null;
      if (pair !== null) {
        const pairIssue = pairOrderIssue(check, pair, metas);
        if (pairIssue !== null) issues.push(pairIssue);
        continue;
      }
      if (check.fail === 0 || check.column === null) continue;
      const meta = metas[check.column];
      if (meta === undefined) continue;
      const column = check.column;
      const sensitive = sensitiveColumns.has(column);
      const points = gain(score, check, weights.get(dimension.dimension) ?? 0, total);

      if (check.emptyColumn === true) {
        issues.push({
          id: `emptyColumn.${column}`,
          severity: "fix",
          kind: "emptyColumn",
          column,
          columnName: meta.name,
          title: `“${meta.name}” is empty in every row`,
          evidence: `No value in any of ${n(rowCount)} ${plural(rowCount, "row", "rows")}`,
          impact: "It tells you nothing, clutters charts and exports, and counts against completeness. Dropping it can be undone",
          // Its share of the dimension: one column of many, not the whole of completeness.
          points: emptyColumnPoints(dimension.checks, check, weights.get(dimension.dimension) ?? 0, total),
          examples: [],
          dist: null,
          fixes: [{ kind: "dropColumn", column, preview: [{ from: meta.name, to: "(column removed)", count: rowCount }] }],
          fixLabel: "Drop column",
          // Nothing is lost (the column holds no value) and it can be undone, so it is safe to fix in a batch.
          batchSafe: true,
          check,
          rows: rowCount,
        });
        continue;
      }

      if (check.id.startsWith("consistency.variants.")) {
        const variants = meta.variants;
        if (variants === null || variants === undefined) continue;
        // Junk text in the same column is its own issue under Junk data, not part of standardising.
        const spellings = variants.mappings.length + variants.groups;
        const fixes: FixStep[] = [
          {
            kind: "standardise",
            column,
            pairs: recodePairs(variants.mappings.map((m) => [m.from, m.to] as const)),
            preview: [...variants.mappings].sort((a, b) => b.count - a.count).slice(0, 5).map((m) => ({ ...m, from: showSpaces(m.from) })),
            ...(variants.detail === undefined ? {} : { groups: variants.detail }),
          },
        ];
        issues.push({
          id: `variants.${column}`,
          severity: "fix",
          kind: "variants",
          column,
          columnName: meta.name,
          title: TITLES.variants(meta.name, spellings, variants.groups),
          evidence: `${n(variants.minorityRows)} ${plural(variants.minorityRows, "row", "rows")} use a less common spelling`,
          impact: IMPACT.variants(meta.name, meta.stats.distinct, meta.stats.distinct - variants.mappings.length),
          points,
          examples: [],
          dist: distFor(meta, "variants"),
          fixes,
          fixLabel: "Standardise…",
          batchSafe: true,
          check,
          rows: variants.minorityRows,
        });
        continue;
      }

      if (check.id.startsWith("validity.range.")) {
        const range = meta.rangeViolation;
        if (range === null || range === undefined) continue;
        rangeColumns.add(column);
        issues.push({
          id: `range.${column}`,
          severity: "fix",
          kind: "outOfRange",
          column,
          columnName: meta.name,
          title: `“${meta.name}” has ${n(range.count)} ${plural(range.count, "value", "values")} outside ${range.min} to ${range.max}`,
          evidence: `${range.sentence}. Examples: ${range.examples.join(", ")}`,
          impact: `${n(range.count)} ${plural(range.count, "row", "rows")} would distort averages and charts of this column`,
          points,
          examples: range.examples,
          dist: null,
          fixes: [],
          fixLabel: "Show rows",
          batchSafe: false,
          check,
          rows: range.count,
        });
        continue;
      }

      if (check.id.startsWith("validity.symbols.")) {
        const symbols = meta.numberSymbols;
        if (symbols === null || symbols === undefined) continue;
        // Bars show real values from the column ("$1,200", "950"), not category
        // words, so they cannot be mistaken for text found in the data.
        const symbolWord = symbolName(symbols.example);
        const parsed = parseNumber(symbols.example, meta.numberLocale);
        const stripped = Number.isFinite(parsed) ? String(parsed) : "plain number";
        issues.push({
          id: `symbols.${column}`,
          severity: "fix",
          kind: "numberSymbols",
          column,
          columnName: meta.name,
          title: `“${meta.name}” mixes plain numbers with numbers written ${symbolWord}`,
          evidence: `${n(symbols.withSymbol)} written ${symbolWord}, like “${symbols.example}” · ${n(symbols.plain)} plain, like “${symbols.plainExample}”`,
          impact: `${n(symbols.withSymbol)} ${plural(symbols.withSymbol, "value", "values")} would stay as text in an export or a join until the symbols are removed`,
          points,
          examples: [symbols.example],
          dist: {
            now: [
              { label: symbols.plainExample, count: symbols.plain, cls: "target", note: "plain, like" },
              { label: symbols.example, count: symbols.withSymbol, cls: "variant", note: `${symbolWord}, like` },
            ],
            after: [{ label: stripped, count: symbols.total, cls: "target", note: "all plain, like" }],
          },
          fixes: [
            {
              kind: "numberSymbols",
              column,
              locale: meta.numberLocale,
              preview: [{ from: symbols.example, to: stripped, count: symbols.withSymbol }],
            },
          ],
          fixLabel: "Strip symbols…",
          batchSafe: true,
          check,
          rows: symbols.minority,
        });
        continue;
      }

      if (check.id.startsWith("validity.percentmix.")) {
        const mix = meta.stats.percentMix;
        if (mix === undefined) continue;
        const quoted = mix.examples[0] ?? "10%";
        const first = mix.pairs?.find((pair) => pair.from === quoted);
        issues.push({
          id: `percentMix.${column}`,
          severity: "fix",
          kind: "percentMix",
          column,
          columnName: meta.name,
          title: `“${meta.name}” mixes percentages with fractions`,
          evidence: `${n(mix.percent)} written as percentages, like “${mix.examples.join("”, “")}” · ${n(mix.plain)} as fractions, like “${mix.plainExample}”`,
          impact: `As read, “${quoted}” counts as ${parseNumber(quoted, meta.numberLocale)}, not ${first?.to ?? parseNumber(quoted, meta.numberLocale) / 100}: averages and sums of this column are wrong until one scale is chosen`,
          points,
          examples: mix.examples,
          dist: {
            now: [
              { label: mix.plainExample, count: mix.plain, cls: "target", note: "fraction, like" },
              { label: mix.examples[0] ?? "", count: mix.percent, cls: "variant", note: "percentage, like" },
            ],
            after: [{ label: mix.plainExample, count: mix.plain + mix.percent, cls: "target", note: "all fractions, like" }],
          },
          // Rewriting the percentages as fractions is offered, never applied in a batch: only the person knows the intended scale.
          fixes:
            mix.pairs === null
              ? []
              : [{ kind: "standardise", column, pairs: mix.pairs.map((pair) => [pair.from, pair.to]), preview: mix.pairs.slice(0, 5) }],
          fixLabel: mix.pairs === null ? "Show rows" : "Write as fractions…",
          batchSafe: false,
          check,
          rows: mix.percent,
        });
        continue;
      }

      if (check.id.startsWith("validity.mojibake.")) {
        const mojibake = meta.mojibake;
        if (mojibake === null || mojibake === undefined) continue;
        const fixable = mojibake.fixable > 0;
        issues.push({
          id: `mojibake.${column}`,
          severity: "fix",
          kind: "mojibake",
          column,
          columnName: meta.name,
          title: `“${meta.name}” text looks wrongly decoded (mojibake)`,
          evidence: `${n(mojibake.count)} of ${n(mojibake.total)} values contain double-encoded characters${
            fixable ? `; ${n(mojibake.fixable)} can be repaired exactly, the rest are left as they are` : ", but none can be repaired exactly"
          }.`,
          impact: `${n(mojibake.count)} ${plural(mojibake.count, "value shows", "values show")} symbols in place of letters, so searching, grouping and joining on them will miss their real spelling`,
          points: fixable ? points : null,
          examples: mojibake.examples.map((e) => (e.to === null ? e.from : `${e.from} → ${e.to}`)),
          dist: null,
          fixes: fixable
            ? [
                {
                  kind: "mojibake",
                  column,
                  preview: mojibake.examples
                    .filter((e) => e.to !== null)
                    .map((e) => ({ from: e.from, to: e.to ?? "", count: 1 })),
                },
              ]
            : [],
          fixLabel: fixable ? "Repair the text…" : "Show rows",
          batchSafe: false,
          check,
          rows: mojibake.count,
        });
        continue;
      }

      if (check.id.startsWith("validity.dateconflict.")) {
        const conflict = meta.dateConflict;
        if (conflict === null || conflict === undefined) continue;
        issues.push({
          id: `dateconflict.${column}`,
          severity: "fix",
          kind: "dateConflict",
          column,
          columnName: meta.name,
          title: `“${meta.name}” has dates in two orders`,
          evidence: `${n(conflict.dayFirst)} dates are day-first and ${n(conflict.monthFirst)} month-first: pick one reading. The column stays text and nothing was converted${
            conflict.either > 0 ? `; ${n(conflict.either)} more read either way` : ""
          }.`,
          impact: `Read as dates, the wrong order would silently swap day and month on ${n(Math.min(conflict.dayFirst, conflict.monthFirst))}+ rows.`,
          points,
          examples: [conflict.dayFirstExample, conflict.monthFirstExample],
          dist: null,
          fixes: [],
          fixLabel: "Show rows",
          batchSafe: false,
          check,
          sides: [
            { label: `Show ${n(conflict.dayFirst)} day-first`, special: "dateDayFirst", count: conflict.dayFirst },
            { label: `Show ${n(conflict.monthFirst)} month-first`, special: "dateMonthFirst", count: conflict.monthFirst },
          ],
          rows: conflict.dayFirst + conflict.monthFirst,
        });
        continue;
      }

      if (check.id.startsWith("validity.dateformat.")) {
        const formats = meta.dateFormats;
        if (formats === null || formats === undefined) continue;
        const lead = formats.formats[0];
        const rows = formats.minority;
        // Standardising to a date would drop a time of day, so mixed times get no automatic fix.
        const hasTime = formats.formats.some((f) => f.label.includes("hh:mm"));
        const fixable = !formats.ambiguous && !hasTime;
        issues.push({
          id: `dateformat.${column}`,
          severity: fixable ? "fix" : "review",
          kind: "dateFormat",
          column,
          columnName: meta.name,
          title: `“${meta.name}” writes dates ${formats.formats.length} different ways`,
          evidence: !fixable
            ? `${formats.formats.map((f) => `${f.label} ×${n(f.count)}`).join(" · ")}. ${
                formats.ambiguous
                  ? "Day and month order cannot be told apart from the values"
                  : "Some values carry a time of day"
              }, so no automatic fix is offered.`
            : formats.formats.map((f) => `${f.label} ×${n(f.count)}`).join(" · "),
          impact: `${n(rows)} ${plural(rows, "date is", "dates are")} not in ${lead?.label ?? "the main format"}, so sorting and grouping as text will disagree`,
          points: fixable ? points : null,
          examples: formats.formats.slice(0, 3).map((f) => f.example),
          dist: {
            now: formats.formats.map((f, index) => ({
              label: f.label,
              count: f.count,
              cls: index === 0 ? ("target" as const) : ("variant" as const),
            })),
            after: [{ label: "yyyy-mm-dd", count: formats.total, cls: "target" as const }],
          },
          fixes:
            fixable && formats.order !== null
              ? [
                  {
                    kind: "dateFormat",
                    column,
                    order: formats.order,
                    preview: formats.formats.slice(1, 6).map((f) => ({ from: f.example, to: "yyyy-mm-dd", count: f.count })),
                  },
                ]
              : fixable
                ? [
                    {
                      kind: "dateFormat",
                      column,
                      order: "dmy",
                      preview: formats.formats.slice(1, 6).map((f) => ({ from: f.example, to: "yyyy-mm-dd", count: f.count })),
                    },
                  ]
                : [],
          fixLabel: fixable ? "Standardise to yyyy-mm-dd…" : null,
          batchSafe: fixable,
          check,
          rows,
        });
        continue;
      }

      if (check.id.startsWith("validity.") && !check.id.startsWith("validity.downgrade")) {
        const conformance = meta.conformance ?? null;
        const pattern = meta.pattern ?? null;
        if (conformance !== null && conformance.nonConforming > 0 && check.convertTo === undefined && check.fixBlocked === undefined) {
          // Junk inside an intended-type column the user may want to keep as text.
          issues.push({
            id: `unreadable.${column}`,
            severity: "fix",
            kind: "unreadable",
            column,
            columnName: meta.name,
            title: TITLES.unreadable(meta.name, conformance.nonConforming, TYPE_LABELS[conformance.intended]),
            evidence: `${n(conformance.nonConforming)} of ${n(check.pass + check.fail)} values do not parse as ${TYPE_LABELS[conformance.intended]}`,
            impact: IMPACT.unreadable(conformance.nonConforming),
            points,
            examples: examplesFor(meta, sensitive, conformance.examples),
            dist: null,
            fixes: [],
            fixLabel: "Show rows",
            batchSafe: false,
            check,
            rows: conformance.nonConforming,
          });
        } else if (conformance !== null && conformance.nonConforming > 0) {
          const blocked = check.fixBlocked !== undefined;
          issues.push({
            id: `unreadable.${column}`,
            severity: blocked ? "review" : "fix",
            kind: "unreadable",
            column,
            columnName: meta.name,
            title: TITLES.unreadable(meta.name, conformance.nonConforming, TYPE_LABELS[conformance.intended]),
            evidence: blocked
              ? check.fixBlocked ?? ""
              : `${n(conformance.nonConforming)} of ${n(check.pass + check.fail)} values do not parse as ${TYPE_LABELS[conformance.intended]}`,
            impact: IMPACT.unreadable(conformance.nonConforming),
            points: blocked ? null : points,
            examples: examplesFor(meta, sensitive, conformance.examples),
            dist: null,
            fixes: check.convertTo !== undefined ? [{ kind: "convert", column, to: check.convertTo }] : [],
            fixLabel: check.convertTo !== undefined ? `Convert to ${TYPE_LABELS[check.convertTo]}…` : "Show rows",
            batchSafe: false,
            check,
            rows: conformance.nonConforming,
          });
        } else if (pattern !== null && pattern.offCount > 0) {
          issues.push({
            id: `offformat.${column}`,
            severity: "fix",
            kind: "offFormat",
            column,
            columnName: meta.name,
            title: TITLES.offFormat(meta.name, pattern.offCount),
            evidence: `${n(pattern.offCount)} ${plural(pattern.offCount, "value does", "values do")} not follow the usual shape: ${maskToWords(pattern.mask)}`,
            impact: IMPACT.offFormat(pattern.offCount),
            points,
            examples: examplesFor(meta, sensitive, pattern.examples),
            dist: null,
            fixes: [],
            fixLabel: "Show rows",
            batchSafe: false,
            check,
            rows: pattern.offCount,
          });
        } else {
          issues.push({
            id: `validity.${column}`,
            severity: "fix",
            kind: "other",
            column,
            columnName: meta.name,
            title: `“${meta.name}” has ${n(check.fail)} ${plural(check.fail, "value", "values")} that do not fit`,
            evidence: check.detail,
            impact: null,
            points,
            examples: [],
            dist: null,
            fixes: [],
            fixLabel: "Show rows",
            batchSafe: false,
            check,
            rows: check.fail,
          });
        }
        continue;
      }

      if (check.id.startsWith("validity.downgrade")) {
        const blocked = check.fixBlocked !== undefined;
        issues.push({
          id: `downgrade.${column}`,
          severity: blocked ? "review" : "fix",
          kind: "unreadable",
          column,
          columnName: meta.name,
          title: `“${meta.name}” looks like ${check.convertTo === undefined ? "another type" : TYPE_LABELS[check.convertTo]} stored as text`,
          evidence: blocked ? check.fixBlocked ?? "" : check.detail,
          impact: IMPACT.unreadable(check.fail),
          points: blocked ? null : points,
          examples: [],
          dist: null,
          fixes: check.convertTo !== undefined ? [{ kind: "convert", column, to: check.convertTo }] : [],
          fixLabel: check.convertTo !== undefined ? `Convert to ${TYPE_LABELS[check.convertTo]}…` : null,
          batchSafe: false,
          check,
          rows: check.fail,
        });
        continue;
      }
    }
  }

  // --- placeholders stored as text ---
  metas.forEach((meta, column) => {
    if (meta.role === "provenance") return;
    const tokens = placeholderTokens(meta);
    const cells = tokens.reduce((sum, token) => sum + token.count, 0);
    if (cells === 0) return;
    issues.push({
      id: `placeholders.${column}`,
      severity: "fix",
      kind: "placeholders",
      column,
      columnName: meta.name,
      title: TITLES.placeholders(meta.name, cells),
      evidence: tokens
        .slice(0, 4)
        .map((token) => `“${token.label}” ×${n(token.count)}`)
        .join(" · "),
      impact: IMPACT.placeholders(cells, tokens.map((t) => t.label)),
      points: null,
      examples: [],
      dist: distFor(meta, "placeholders"),
      fixes: [
        {
          kind: "placeholders",
          column,
          tokens: tokens.map((t) => t.label),
          // Every value, not a sample: the user ticks each one and must see them all.
          preview: tokens.map((t) => ({ from: t.label, to: "(empty)", count: t.count })),
        },
      ],
      fixLabel: "Convert to empty…",
      batchSafe: true,
      rows: cells,
    });
  });

  // --- other forms of the same value (N.S.W., New South Wales): worth reviewing, never batch-fixed ---
  metas.forEach((meta, column) => {
    const loose = meta.role === "provenance" ? undefined : meta.variants?.loose;
    if (loose === undefined || loose.rows === 0) return;
    const shown = [...loose.mappings].sort((a, b) => b.count - a.count);
    issues.push({
      id: `variantsLoose.${column}`,
      severity: "review",
      kind: "variants",
      column,
      columnName: meta.name,
      title: `“${meta.name}” writes ${n(loose.mappings.length)} ${plural(loose.mappings.length, "value", "values")} in another form of a value it already has`,
      evidence: `${shown.slice(0, 4).map((m) => `“${showSpaces(m.from)}” ×${n(m.count)} → ${m.to}`).join(" · ")}. ${
        loose.longForm
          ? "Long names were matched to their codes with the bundled state list"
          : loose.companyForm === true
            ? "They differ only in how the company ending is written (Pty Ltd, Limited, Inc, & or and)"
            : "They differ only by dots"
      }, so check before standardising`,
      impact: `${n(loose.rows)} ${plural(loose.rows, "row is", "rows are")} grouped apart from the standard form in pivots and charts`,
      points: null,
      examples: [],
      dist: null,
      fixes: [
        {
          kind: "standardise",
          column,
          pairs: recodePairs(loose.mappings.map((m) => [m.from, m.to] as const)),
          preview: shown.slice(0, 5).map((m) => ({ ...m, from: showSpaces(m.from) })),
          groups: loose.groups,
        },
      ],
      fixLabel: "Standardise…",
      batchSafe: false,
      rows: loose.rows,
    });
  });

  // --- truly empty cells (placeholder text is shown above, not here) ---
  metas.forEach((meta, column) => {
    if (meta.role === "provenance") return;
    const emptyCheck = score.dimensions
      .find((d) => d.dimension === "completeness")
      ?.checks.find((c) => c.id === `completeness.${column}`);
    if (emptyCheck === undefined || emptyCheck.emptyColumn === true) return;
    const placeholders = placeholderTokens(meta).reduce((sum, token) => sum + token.count, 0);
    const empty = Math.max(0, meta.stats.nulls - placeholders);
    if (empty === 0) return;
    const optional = score.optionalColumns.includes(column);
    issues.push({
      id: `empty.${column}`,
      severity: optional ? "info" : "review",
      kind: "empty",
      column,
      columnName: meta.name,
      title: TITLES.empty(meta.name, empty),
      evidence: `${n(empty)} of ${n(rowCount)} rows have no value in this column`,
      impact: IMPACT.empty(empty, rowCount),
      points: null,
      examples: [],
      dist: null,
      fixes: [],
      fixLabel: "Review empties",
      batchSafe: false,
      check: emptyCheck,
      rows: empty,
      ...(optional ? { optional: true } : {}),
    });
  });

  // --- advisory findings from the shared findings list ---
  for (const finding of review) {
    const column = finding.impact.columns[0] ?? null;
    // An impossible value (age 999) is already a fix item; do not list the sentinel twice.
    if (finding.id.startsWith("sentinel.") && column !== null && rangeColumns.has(column)) continue;
    const keyRepeat = finding.id.startsWith("keyrepeat.");
    // Smart Deduplicate: the same record under two ids. Scored (Uniqueness), so a fix item with points and a remove action.
    if (finding.id === "dupkey.ignoring-id") {
      const check = score.dimensions.flatMap((d) => d.checks).find((c) => c.id === "uniqueness.rowsIgnoringId");
      if (check === undefined || check.fail === 0) continue;
      const ids = finding.impact.columns;
      const ignoredNames = ids.map((id) => `“${metas[id]?.name ?? "?"}”`).join(", ");
      issues.push({
        id: "smart-duplicates",
        severity: "fix",
        kind: "smartDuplicates",
        column: null,
        columnName: null,
        title: `${n(check.fail)} ${plural(check.fail, "row is", "rows are")} the same record as another row under a different ${ignoredNames}`,
        evidence: `Every other column matches another row, in ${n(finding.evidence[1]?.n ?? 0)} ${plural(finding.evidence[1]?.n ?? 0, "group", "groups")}. Exact-duplicate checks miss these because ${ignoredNames} differs.`,
        impact: `Counts, sums and averages count each of these records ${check.fail === 1 ? "twice" : "more than once"}`,
        points: gain(score, check, weights.get("uniqueness") ?? 0, total),
        examples: [],
        dist: null,
        fixes: [],
        fixLabel: "Show duplicates",
        batchSafe: false,
        check,
        finding,
        rows: check.fail,
        dedupe: { ignore: [...ids], ignoredNames, rows: check.fail },
      });
      continue;
    }
    issues.push({
      id: `review.${finding.id}`,
      severity: finding.severity === "fix" ? "fix" : "review",
      kind: keyRepeat ? "keyDuplicates" : "review",
      column,
      columnName: column === null ? null : (metas[column]?.name ?? null),
      title: finding.title,
      evidence: finding.evidence.map((entry) => `${entry.metric}: ${entry.value}`).join(" · "),
      impact: finding.id.startsWith("sentinel.") ? IMPACT.placeholderCode(finding.impact.rows) : null,
      points: null,
      examples: [],
      dist: null,
      fixes: [],
      fixLabel: finding.fixLabel ?? null,
      batchSafe: false,
      finding,
      rows: finding.impact.rows,
    });
  }

  // --- exact duplicate rows (review: a step of their own; some logs repeat rows on purpose) ---
  const duplicates = score.dimensions
    .find((d) => d.dimension === "uniqueness")
    ?.checks.find((c) => c.id === "uniqueness.rows");
  if (duplicates !== undefined && duplicates.fail > 0) {
    issues.push({
      id: "duplicates",
      severity: "review",
      kind: "duplicates",
      column: null,
      columnName: null,
      title: TITLES.duplicates(duplicates.fail),
      evidence: duplicates.detail,
      impact: IMPACT.duplicates(duplicates.fail),
      points: null,
      examples: [],
      dist: null,
      fixes: [],
      fixLabel: "Show duplicates",
      batchSafe: false,
      check: duplicates,
      rows: duplicates.fail,
      dedupe: { ignore: [], ignoredNames: "", rows: duplicates.fail },
    });
  }

  const rank = { fix: 0, review: 1, info: 2 } as const;
  return issues.sort(
    (a, b) =>
      rank[a.severity] - rank[b.severity] ||
      (b.points ?? 0) - (a.points ?? 0) ||
      b.rows - a.rows,
  );
}

/** One health card per column, worst first. */
export function buildColumnHealth(
  metas: readonly ColumnMeta[],
  issues: readonly PageIssue[],
  rowCount: number,
  sensitiveColumns: ReadonlySet<number>,
  dqScore?: DQScore,
): ColumnHealth[] {
  const health: ColumnHealth[] = [];
  metas.forEach((meta, column) => {
    if (meta.role === "provenance") return;
    const mine = issues.filter((issue) => issue.column === column);
    const fixRows = Math.min(
      rowCount,
      mine.filter((i) => i.severity === "fix").reduce((sum, i) => sum + i.rows, 0),
    );
    const reviewRows = Math.min(
      Math.max(0, rowCount - fixRows),
      mine.filter((i) => i.severity === "review").reduce((sum, i) => sum + i.rows, 0),
    );
    const populated = Math.max(1, rowCount);
    const chips: string[] = [];
    for (const issue of mine.filter((i) => i.severity !== "info")) {
      const short =
        issue.kind === "variants"
          ? `${n(issue.rows)} variants`
          : issue.kind === "placeholders"
            ? `${n(issue.rows)} blanks`
            : issue.kind === "unreadable"
              ? `${n(issue.rows)} unreadable`
              : issue.kind === "offFormat"
                ? `${n(issue.rows)} odd`
                : issue.kind === "empty"
                  ? `${n(issue.rows)} empty`
                  : issue.kind === "keyDuplicates"
                    ? `${n(issue.rows)} repeated keys`
                    : `${n(issue.rows)} to review`;
      chips.push(short);
    }
    const sensitive = sensitiveColumns.has(column);
    health.push({
      column,
      name: meta.name,
      type: meta.type,
      fixRows,
      reviewRows,
      fixShare: fixRows / populated,
      reviewShare: reviewRows / populated,
      cleanShare: Math.max(0, 1 - (fixRows + reviewRows) / populated),
      // At most two chips; a sensitivity chip counts toward them.
      chips: chips.slice(0, sensitive ? 1 : 2),
      sensitive,
      score: dqScore === undefined ? null : columnScore(dqScore, column),
    });
  });
  return health.sort(
    (a, b) =>
      b.fixRows / Math.max(1, rowCount) - a.fixRows / Math.max(1, rowCount) ||
      b.reviewRows - a.reviewRows ||
      a.column - b.column,
  );
}
