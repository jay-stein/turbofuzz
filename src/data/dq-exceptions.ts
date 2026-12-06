import type { ColumnData } from "./column.js";
import { rowFitsIntended } from "./conformance.js";
import { dateSideOf, isMinorityDateFormat, minoritySide } from "./date-formats.js";
import { maskValue } from "./mask-value.js";
import { looksMojibake } from "./mojibake.js";
import { hasNumberSymbol } from "./number-symbols.js";
import { parseNumber } from "../parse/numbers.js";
import { csvEscape } from "../worker/csv.js";
import { escapeFormula } from "./formula.js";

export interface ExceptionOptions {
  /** Columns whose values are masked (sensitive-flagged) unless includeRaw is on. */
  maskColumns: ReadonlySet<number>;
  includeRaw: boolean;
  /** One entry per column: the values (exactly as stored, spaces kept) that are spelling variants of another value. */
  variantSources: readonly (ReadonlySet<string> | null)[];
  /** Restrict to one check id (for example `validity.3`); null = all checks. */
  checkId: string | null;
  /** Columns the user marked optional; their empty cells are not exceptions. */
  optional: ReadonlySet<number>;
}

export interface ExceptionResult {
  csv: string;
  /** Failing cells written. */
  count: number;
}

export const EXCEPTION_HEADER = "row,column,check,dimension,severity,value,reason";

const FIX = "fix";

/**
 * One CSV row per failing cell. Reuses the predicates behind the scored checks
 * (placeholder tokens, parse conformance, spelling variants, date-format and
 * number-style minorities, plausible range, empty cells), so the counts match the
 * check detail. Row numbers are 1-based and count the first data row as 1.
 */
export function collectExceptions(
  columns: readonly ColumnData[],
  rowCount: number,
  options: ExceptionOptions,
): ExceptionResult {
  const lines: string[] = [EXCEPTION_HEADER];
  let count = 0;
  walkExceptions(columns, rowCount, options.optional, (row, index, column, check, dimension, severity, raw, reason) => {
    if (options.checkId !== null && options.checkId !== check) return;
    const value = options.maskColumns.has(index) && !options.includeRaw ? maskValue(raw) : raw;
    lines.push(
      [String(row + 1), csvEscape(column.name), check, dimension, severity, csvEscape(escapeFormula(value)), csvEscape(reason)].join(","),
    );
    count++;
  }, options.variantSources);
  return { csv: `${lines.join("\n")}\n`, count };
}

/** One failing cell; `row` is 1-based, counting the first data row as 1. */
export interface ExceptionRow {
  row: number;
  column: string;
  check: string;
  dimension: string;
  severity: string;
  value: string;
  reason: string;
}

/** Failing cells per check: how many there are, and the first few. */
export interface ExceptionGroup {
  check: string;
  column: string;
  dimension: string;
  severity: string;
  reason: string;
  total: number;
  rows: ExceptionRow[];
}

/**
 * The failing cells grouped by check, keeping at most `perCheck` of each so one
 * noisy check (thousands of blanks) cannot crowd out the rest. Empty cells are
 * left out when `skipEmpty` is set: the column profile already counts them.
 */
export function sampleExceptions(
  columns: readonly ColumnData[],
  rowCount: number,
  options: Omit<ExceptionOptions, "checkId"> & { perCheck: number; skipEmpty: boolean },
): ExceptionGroup[] {
  const groups = new Map<string, ExceptionGroup>();
  walkExceptions(columns, rowCount, options.optional, (row, index, column, check, dimension, severity, raw, reason) => {
    if (options.skipEmpty && check.startsWith("completeness.")) return;
    let group = groups.get(check);
    if (group === undefined) {
      group = { check, column: column.name, dimension, severity, reason, total: 0, rows: [] };
      groups.set(check, group);
    }
    group.total++;
    if (group.rows.length < options.perCheck) {
      const value = options.maskColumns.has(index) && !options.includeRaw ? maskValue(raw) : raw;
      group.rows.push({ row: row + 1, column: column.name, check, dimension, severity, value, reason });
    }
  }, options.variantSources);
  return [...groups.values()];
}

type ExceptionSink = (
  row: number,
  index: number,
  column: ColumnData,
  check: string,
  dimension: string,
  severity: string,
  raw: string,
  reason: string,
) => void;

function walkExceptions(
  columns: readonly ColumnData[],
  rowCount: number,
  optionalColumns: ReadonlySet<number>,
  emit: ExceptionSink,
  variantSources: readonly (ReadonlySet<string> | null)[],
): void {
  const options = { optional: optionalColumns, variantSources };
  columns.forEach((column, index) => {
    if (column.role === "provenance") return;
    const tokens = new Set(column.nullTokens.filter((t) => t.label.trim() !== "").map((t) => t.label));
    const variants = options.variantSources[index] ?? null;
    const conformance = column.conformance;
    const dateFormats = column.dateFormats ?? null;
    const symbols = column.numberSymbols ?? null;
    const garbled = column.mojibake != null;
    const conflict = minoritySide(column.dateConflict ?? null);
    const range = column.rangeViolation ?? null;
    const optional = options.optional.has(index);
    for (let row = 0; row < rowCount; row++) {
      const raw = column.raw[row];
      if (tokens.has(raw)) {
        emit(row, index, column, `placeholder.${index}`, "completeness", FIX, raw, "Placeholder stored as text");
        continue;
      }
      if (column.nullMask.get(row)) {
        if (!optional) emit(row, index, column, `completeness.${index}`, "completeness", "info", raw, "Empty cell");
        continue;
      }
      const text = raw.trim();
      if (conformance !== null && !rowFitsIntended(text, conformance.intended, column.numberLocale, column.dateOrder)) {
        emit(row, index, column, `validity.${index}`, "validity", FIX, raw, `Does not read as ${conformance.intended}`);
        continue;
      }
      if (range !== null) {
        const value = parseNumber(text, column.numberLocale);
        if (Number.isFinite(value) && (value < range.min || value > range.max)) {
          emit(row, index, column, `validity.range.${index}`, "validity", FIX, raw, range.sentence);
          continue;
        }
      }
      if (variants !== null && variants.has(raw)) {
        emit(row, index, column, `consistency.variants.${index}`, "consistency", FIX, raw, "Spelling variant of another value");
        continue;
      }
      if (dateFormats !== null && isMinorityDateFormat(raw, dateFormats)) {
        emit(row, index, column, `validity.dateformat.${index}`, "validity", "review", raw, "Date written in a different format from most of the column");
        continue;
      }
      if (garbled && looksMojibake(raw)) {
        emit(row, index, column, `validity.mojibake.${index}`, "validity", FIX, raw, "Text looks wrongly decoded (double-encoded characters)");
        continue;
      }
      if (conflict !== null && dateSideOf(raw) === conflict) {
        emit(row, index, column, `validity.dateconflict.${index}`, "validity", "review", raw, "Date order disagrees with most of the column (day-first against month-first)");
        continue;
      }
      if (symbols !== null && hasNumberSymbol(raw, column.numberLocale, symbols.groupedCounts) === (symbols.minorityIs === "withSymbol")) {
        emit(row, index, column, `validity.symbols.${index}`, "validity", "review", raw, "Number written in a different style from most of the column");
      }
    }
  });
}
