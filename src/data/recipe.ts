import { describeCleanOp, type CleanOp } from "./clean-ops.js";
import { FORMULA_PRELUDE, formulaPython } from "./formula-export.js";
import { compileExpression, type ExprTerm, type DimensionSpec, type MeasureSpec, type ViewDef } from "./aggregate.js";
import {
  schemaAfter,
  freeColumnName,
  clusterOutputNames,
  describeTransformOp,
  type ColumnSchema,
  type TransformOp,
} from "./transform-ops.js";
import { clusterScriptLines } from "./recipe-cluster.js";
import { lookupScriptLines } from "./recipe-join.js";
import {
  joinScript,
  missingTokenSetup,
  numericTokens,
  readAsTextColumns,
  supportHeaderLines,
  versionHeaderLines,
  typeDateEntry,
  afterReadLines,
  readerPlan,
  SKIP_LINES_HELPER,
  type RecipeScript,
  type RecipeSource,
  type SupportEntry,
} from "./recipe-support.js";
import type { ColumnType } from "../types.js";
import { pandasDateArgs } from "../parse/date-format.js";
import type { NumericDateFormat } from "../parse/numeric-dates.js";

export interface RecipeInput {
  cleans: readonly { name: string; ops: readonly CleanOp[] }[];
  transforms: readonly TransformOp[];
  /** Schema as authored before the transform steps. */
  schema: readonly ColumnSchema[];
  /**
   * Manual logical-type changes. Applied after the value cleans, matching the
   * app where cleans always read the raw text.
   */
  types?: readonly { name: string; type: ColumnType }[];
  /** Per-column missing-value policy: tokens treated as missing, values kept. */
  nulls?: readonly { name: string; extra: readonly string[]; keep: readonly string[] }[];
  /**
   * The day/month order the app read each date or datetime column in ("dmy", "mdy" or
   * "fmt:..."), by column name. A column missing here is read day first, the app's default.
   */
  dateOrders?: Readonly<Record<string, string>>;
  /** Rows deleted interactively — data-dependent, not expressible in code. */
  deletedRows?: number;
  /** How the importer read the file; without it the script starts with a plain default reader. */
  source?: RecipeSource;
}

function py(value: string): string {
  return JSON.stringify(value);
}

/**
 * pandas reading a text date column as naive UTC datetimes in this order. A column can hold
 * several layouts (2024-03-05 and 05/03/2024); without format="mixed" pandas infers one layout
 * from the first value and turns every value in another layout into NaT. An explicit format
 * ("fmt:...") reads that one format.
 */
function pandasDateRead(source: string, order: string | undefined, naive = true): { expr: string; review: string | null } {
  const { args, review } = pandasDateArgs(order ?? "dmy");
  const expr = args.startsWith("dayfirst")
    ? pandasMixedDates(source, `${args}, utc=True`)
    : `pd.to_datetime(${source}, ${args}, utc=True, errors="coerce")`;
  return { expr: naive ? `${expr}.dt.tz_localize(None)` : expr, review };
}

/**
 * pandas reading a column of mixed date layouts with the day/month order in `args`. Year-first
 * values (2024-03-05, 2024/03/05) are read as ISO 8601 first: from pandas 3, format="mixed" with
 * dayfirst=True also swaps them (2024-03-05 becomes 3 May), which the app never does. The rest
 * are read with format="mixed". Both formats exist from pandas 2.0.
 */
function pandasMixedDates(source: string, args: string): string {
  const extra = args.replace(/^dayfirst=(True|False)/, "");
  return `pd.to_datetime(${source}, format="ISO8601"${extra}, errors="coerce").fillna(pd.to_datetime(${source}, format="mixed", ${args}, errors="coerce"))`;
}

function target(name: string): string {
  return `df[${py(name)}]`;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const PERIOD: Record<string, string> = {
  minute: "min",
  hour: "h",
  day: "D",
  week: "W",
  month: "M",
  quarter: "Q",
  year: "Y",
};

const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW_ABBR = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** The app's column name for a grouping key: "day (month)", "day (weekday)". */
export function dimensionTitle(base: string, by: DimensionSpec["by"], names: readonly string[]): string {
  if (typeof by === "object" && "time" in by) {
    const unit = by.every !== undefined && Number.isFinite(by.every) && by.every >= 2 ? `${Math.floor(by.every)} ${by.time}s` : by.time;
    const extras = [
      by.weekStart === 0 ? "Sun" : undefined,
      by.fiscalStartMonth !== undefined && by.fiscalStartMonth !== 1 ? `FY from ${MONTH_ABBR[by.fiscalStartMonth - 1] ?? by.fiscalStartMonth}` : undefined,
      by.tz !== undefined && by.tz.trim() !== "" ? by.tz : undefined,
    ].filter((part): part is string => part !== undefined);
    return extras.length === 0 ? `${base} (${unit})` : `${base} (${unit}, ${extras.join(", ")})`;
  }
  if (typeof by === "object" && "datePart" in by) return `${base} (${by.datePart})`;
  if (typeof by === "object" && "cohort" in by) return `${base} · cohort by ${names[by.cohort.entity] ?? "?"} (${by.cohort.grain})`;
  if (typeof by === "object" && "since" in by) return `periods since first ${names[by.since.entity] ?? "?"} (${by.since.grain})`;
  return base;
}

/** pandas text for a bucket start, the way the app writes it (2024-03, 2024 Q1, 2024-03-05 14:00). */
function timeKeyLabel(key: string, grain: string): string {
  const col = `df[${key}]`;
  switch (grain) {
    case "second": return `${col}.dt.strftime("%Y-%m-%d %H:%M:%S")`;
    case "minute": return `${col}.dt.strftime("%Y-%m-%d %H:%M")`;
    case "hour": return `${col}.dt.strftime("%Y-%m-%d %H:00")`;
    case "month": return `${col}.dt.strftime("%Y-%m")`;
    case "quarter": return `${col}.dt.year.astype(str) + " Q" + ${col}.dt.quarter.astype(str)`;
    case "year": return `${col}.dt.strftime("%Y")`;
    default: return `${col}.dt.strftime("%Y-%m-%d")`;
  }
}

/** pandas text for a date part, the way the app writes it (Jan, Q1, Mon, 07, W05). */
function datePartKeyLabel(key: string, part: string): string {
  const col = `df[${key}]`;
  const mapped = (values: readonly string[], offset: number): string =>
    `${col}.map({${values.map((value, index) => `${index + offset}: ${py(value)}`).join(", ")}})`;
  switch (part) {
    case "month": return mapped(MONTH_ABBR, 1);
    case "dow": return mapped(DOW_ABBR, 0);
    case "quarter": return `"Q" + ${col}.astype(str)`;
    case "week": return `"W" + ${col}.astype(int).astype(str).str.zfill(2)`;
    default: return `${col}.astype(int).astype(str).str.zfill(2)`;
  }
}

/** "15" for a 15-wide bucket; empty for the default width of one. */
function everyPrefix(every: number | undefined): string {
  return every !== undefined && Number.isFinite(every) && every >= 2 ? String(Math.floor(every)) : "";
}

const PANDAS_AGG: Record<string, string> = {
  sum: "sum",
  mean: "mean",
  min: "min",
  max: "max",
  median: "median",
  stddev: "std",
  variance: "var",
  first: "first",
  last: "last",
  count: "count",
  distinct: "nunique",
};

function pandasMeasure(measure: MeasureSpec, names: readonly string[]): string {
  const source = measure.column === null ? names[0] ?? "value" : names[measure.column] ?? "value";
  if (measure.column === null) return `(${py(source)}, "size")`;
  if (measure.agg === "mode") return `(${py(source)}, lambda s: s.mode().iloc[0] if not s.mode().empty else None)`;
  const percentile = /^p(\d+(?:\.\d+)?)$/.exec(measure.agg);
  if (percentile !== null) return `(${py(source)}, lambda s: s.quantile(${Number(percentile[1]) / 100}))`;
  const method = PANDAS_AGG[measure.agg];
  return method === undefined ? `(${py(source)}, ${py(measure.agg)})` : `(${py(source)}, "${method}")`;
}

function measureName(measure: MeasureSpec, names: readonly string[]): string {
  if (measure.agg === "expr") return measure.expr ?? "expr";
  const source = measure.column === null ? "rows" : names[measure.column] ?? "?";
  return measure.column === null ? "count(*)" : `${measure.agg}(${source})`;
}

/** The named-aggregation tuple for one expression term. */
function pandasTermTuple(term: ExprTerm, names: readonly string[]): string {
  const source = term.column === null ? names[0] ?? "value" : names[term.column] ?? "value";
  if (term.column === null) return `(${py(source)}, "size")`;
  if (term.agg === "mode") {
    return `(${py(source)}, lambda s: s.mode().iloc[0] if not s.mode().empty else None)`;
  }
  const percentile = /^p(\d+(?:\.\d+)?)$/.exec(term.agg);
  if (percentile !== null) {
    return `(${py(source)}, lambda s: s.quantile(${Number(percentile[1]) / 100}))`;
  }
  const method = PANDAS_AGG[term.agg];
  return method === undefined ? `(${py(source)}, ${py(term.agg)})` : `(${py(source)}, "${method}")`;
}

function termName(term: ExprTerm, names: readonly string[]): string {
  return term.column === null ? "count(*)" : `${term.agg}(${names[term.column] ?? "?"})`;
}

/** Rewrites `sum(amount)` inside an expression to the generated column name. */
function translateExpression(
  expr: string,
  names: readonly string[],
): string | null {
  let failed = false;
  const translated = expr.replace(
    /(p\d+(?:\.\d+)?|[a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([^)]*?)\s*\)/g,
    (match, fn: string, arg: string) => {
      const name = fn.toLowerCase();
      const known =
        ["count", "distinct", "sum", "mean", "min", "max", "median", "stddev", "variance", "first", "last", "mode"].includes(name) ||
        /^p\d+(?:\.\d+)?$/.test(name);
      if (!known) {
        failed = true;
        return match;
      }
      if (arg === "*" || arg === "") return `${target("count(*)")}`;
      const column = names.indexOf(arg);
      if (column < 0) {
        failed = true;
        return match;
      }
      return target(`${name}(${names[column]})`);
    },
  );
  return failed ? null : translated;
}

/**
 * pandas lines for a group-by definition: one temp column per time/date-part
 * dimension, then a named aggregation. Post-aggregation ops are emitted as
 * comments because their window semantics are best applied to the sorted
 * result.
 */
export function viewPandasLines(
  dimensions: readonly DimensionSpec[],
  measures: readonly MeasureSpec[],
  names: readonly string[],
  fill: "none" | "zero" | "carry" = "none",
  entries?: SupportEntry[],
  dateOrders?: RecipeInput["dateOrders"],
): string[] {
  const lines: string[] = [];
  if (fill !== "none") {
    lines.push(
      `# empty periods: ${fill === "carry" ? "carried forward" : "filled with zero"} — reindex/resample the group axis before the post steps`,
    );
    entries?.push({
      label: `aggregate: fill empty periods (${fill === "carry" ? "carry forward" : "zero"})`,
      status: "manual_step_required",
      note: "the group axis is not reindexed in the generated code",
    });
  }
  // Date buckets, date parts and cohorts become real key columns; once grouped, they are
  // written as the app labels them and given the app's column name.
  const keyFinish: string[] = [];
  const finishKey = (temp: string, name: string, by: DimensionSpec["by"], label: string | null): void => {
    if (label !== null) keyFinish.push(`df[${py(temp)}] = ${label}`);
    keyFinish.push(`df = df.rename(columns={${py(temp)}: ${py(dimensionTitle(name, by, names))}})`);
  };
  const groupExprs = dimensions.map((spec, index) => {
    const name = names[spec.column] ?? `Column ${spec.column + 1}`;
    const by = spec.by;
    if (typeof by === "object" && "time" in by) {
      const temp = `_group${index}`;
      if (by.fiscalStartMonth !== undefined && by.fiscalStartMonth !== 1) {
        lines.push(
          `# fiscal year starts in month ${by.fiscalStartMonth}: re-label Y/Q buckets after the groupby`,
        );
        entries?.push({
          label: `aggregate: fiscal year starts month ${by.fiscalStartMonth}`,
          status: "supported_with_warning",
          note: "calendar Y/Q labels need re-labelling for the fiscal calendar",
        });
      }
      if (by.tz !== undefined && by.tz.trim() !== "") {
        lines.push(
          `# timezone ${by.tz}: convert timestamps before resampling, e.g. ${target(name)}.dt.tz_convert(${py(by.tz)})`,
        );
        entries?.push({
          label: `aggregate: timezone ${by.tz}`,
          status: "supported_with_warning",
          note: "convert the timestamp column to the zone before the groupby",
        });
      }
      const weekArg = by.time === "week" && by.weekStart === 0 ? '  # weeks start Sunday' : "";
      if (weekArg !== "") {
        entries?.push({
          label: "aggregate: weeks start Sunday",
          status: "supported_with_warning",
          note: "pandas weeks start Monday; shift the bucket labels",
        });
      }
      lines.push(
        `df[${py(temp)}] = ${pandasDateRead(`df[${py(name)}]`, dateOrders?.[name]).expr}.dt.to_period(${py(`${everyPrefix(by.every)}${PERIOD[by.time] ?? "D"}`)}).dt.to_timestamp()${weekArg}`,
      );
      finishKey(temp, name, by, timeKeyLabel(py(temp), by.time));
      return py(temp);
    }
    if (typeof by === "object" && ("cohort" in by || "since" in by)) {
      const cohortSpec = "cohort" in by ? by.cohort : by.since;
      const entity = names[cohortSpec.entity] ?? `Column ${cohortSpec.entity + 1}`;
      const temp = `_group${index}`;
      const first = `_first${index}`;
      const period = py(PERIOD[cohortSpec.grain] ?? "M");
      const stamps = pandasDateRead(`df[${py(name)}]`, dateOrders?.[name]).expr;
      lines.push(`${first} = ${stamps}.groupby(df[${py(entity)}]).transform("min")`);
      if ("cohort" in by) {
        lines.push(`df[${py(temp)}] = ${first}.dt.to_period(${period}).dt.to_timestamp()`);
        finishKey(temp, name, by, timeKeyLabel(py(temp), cohortSpec.grain));
        return py(temp);
      }
      if (cohortSpec.grain === "month") {
        lines.push(
          `df[${py(temp)}] = (${stamps}.dt.year - ${first}.dt.year) * 12 + (${stamps}.dt.month - ${first}.dt.month)`,
        );
        finishKey(temp, name, by, `"P" + df[${py(temp)}].astype(str)`);
      } else {
        lines.push(
          `# periods since first ${entity} at ${cohortSpec.grain} grain: subtract the period indices of ${name} and ${first}`,
        );
        entries?.push({
          label: `aggregate: periods since first ${entity} (${cohortSpec.grain})`,
          status: "supported_with_warning",
          note: "the generated temp column holds period labels, not offsets",
        });
        lines.push(`df[${py(temp)}] = ${stamps}.dt.to_period(${period})`);
        finishKey(temp, name, by, null);
      }
      return py(temp);
    }
    if (typeof by === "object" && "datePart" in by) {
      const temp = `_group${index}`;
      const accessor =
        by.datePart === "dow"
          ? "dayofweek"
          : by.datePart === "hour" || by.datePart === "minute" || by.datePart === "second" || by.datePart === "quarter" || by.datePart === "month"
            ? by.datePart
            : by.datePart === "dom"
              ? "day"
              : "isocalendar().week";
      lines.push(`df[${py(temp)}] = ${pandasDateRead(`df[${py(name)}]`, dateOrders?.[name]).expr}.dt.${accessor}`);
      finishKey(temp, name, by, datePartKeyLabel(py(temp), by.datePart));
      return py(temp);
    }
    if (typeof by === "object" && "bin" in by) {
      const temp = `_group${index}`;
      const source = `df[${py(name)}]`;
      if ("edges" in by.bin) {
        lines.push(`${temp} = pd.cut(${source}, bins=[${by.bin.edges.join(", ")}])`);
      } else if ("width" in by.bin) {
        lines.push(`# equal-width bins of ${by.bin.width} from the data minimum`);
        entries?.push({
          label: `aggregate: equal-width bins of ${by.bin.width}`,
          status: "supported_with_warning",
          note: "bin edges derive from the data minimum; fixed data required",
        });
        lines.push(
          `${temp} = pd.cut(${source}, bins=max(1, int((${source}.max() - ${source}.min()) / ${by.bin.width}) + 1))`,
        );
      } else {
        lines.push(`${temp} = pd.qcut(${source}, q=${by.bin.n}, duplicates="drop")`);
      }
      return temp;
    }
    return py(name);
  });

  const helperNames: string[] = [];
  const weightedHelpers: string[] = [];
  const weightedPost: string[] = [];
  const simpleNames = new Set(
    measures.filter((measure) => measure.agg !== "expr").map((measure) => measureName(measure, names)),
  );
  const emitted = new Set<string>();
  const emittedCheck = (set: Set<string>, key: string): boolean => {
    if (set.has(key)) return true;
    set.add(key);
    return false;
  };

  // Conditional measures: build a mask column, then aggregate a masked copy
  // (sum/mean ignore NaN; count only counts present values).
  const conditionHelpers = new Map<number, string>();
  measures.forEach((measure, index) => {
    const where = measure.where;
    if (where === undefined) return;
    const name = names[where.column] ?? `Column ${where.column + 1}`;
    const mask = `_mask_${index}`;
    if (where.isNull === true) {
      lines.push(`${mask} = df[${py(name)}].isna()`);
    } else if (where.values !== undefined) {
      lines.push(
        `${mask} = df[${py(name)}].isin([${where.values.map((value) => py(value)).join(", ")}])`,
      );
    } else {
      const numeric = `pd.to_numeric(df[${py(name)}], errors="coerce")`;
      const parts: string[] = [];
      if (where.min !== undefined) parts.push(`${numeric} >= ${where.min}`);
      if (where.max !== undefined) parts.push(`${numeric} <= ${where.max}`);
      lines.push(`${mask} = ${parts.length === 0 ? "True" : parts.join(" & ")}`);
    }
    if (measure.agg === "count" && measure.column === null) {
      conditionHelpers.set(index, `_cond_${index}`);
      lines.push(`df["_cond_${index}"] = df[${py(name)}].where(${mask})`);
      return;
    }
    if ((measure.agg === "sum" || measure.agg === "mean") && measure.column !== null) {
      conditionHelpers.set(index, `_cond_${index}`);
      lines.push(
        `df["_cond_${index}"] = pd.to_numeric(df[${py(names[measure.column] ?? "value")}], errors="coerce").where(${mask})`,
      );
      return;
    }
    lines.push(`# “only where” for this measure is not translated: ${measureName(measure, names)}`);
    entries?.push({
      label: `aggregate: “only where” on ${measureName(measure, names)}`,
      status: "manual_step_required",
      note: "this condition shape has no generated mask; apply it manually",
    });
  });

  // Weighted measures: pre-multiply value × weight so the groupby stays a
  // plain named aggregation; the ratio (mean) is computed afterwards.
  measures.forEach((measure, index) => {
    const weighted =
      measure.weight !== undefined &&
      measure.column !== null &&
      (measure.agg === "sum" || measure.agg === "mean");
    if (!weighted) return;
    const x = names[measure.column ?? -1];
    const weight = names[measure.weight ?? -1];
    if (x === undefined || weight === undefined) return;
    lines.push(
      `df["_wx_${index}"] = pd.to_numeric(df[${py(x)}], errors="coerce") * pd.to_numeric(df[${py(weight)}], errors="coerce")`,
    );
  });

  lines.push(`df = df.groupby([${groupExprs.join(", ")}], as_index=False).agg(**{`);
  for (const measure of measures) {
    if (measure.agg === "expr" && measure.expr !== undefined) {
      const compiled = compileExpression(measure.expr, names);
      if (compiled.ok) {
        for (const term of compiled.compiled.terms) {
          const key = termName(term, names);
          helperNames.push(key);
          if (emittedCheck(emitted, key)) continue;
          lines.push(`    ${py(key)}: ${pandasTermTuple(term, names)},`);
        }
      } else {
        lines.push(`    # expression could not be translated: ${measure.expr}`);
        entries?.push({
          label: `aggregate: expression ${measure.expr}`,
          status: "manual_step_required",
          note: "the expression references something the generator cannot name",
        });
      }
      continue;
    }
    const index = measures.indexOf(measure);
    const key = measureName(measure, names);
    const weighted =
      measure.weight !== undefined &&
      measure.column !== null &&
      (measure.agg === "sum" || measure.agg === "mean") &&
      names[measure.weight ?? -1] !== undefined;
    if (weighted) {
      const helper = `_agg_${index}`;
      const weightHelper = `_aggw_${index}`;
      weightedHelpers.push(helper, `_wx_${index}`);
      emittedCheck(emitted, helper);
      lines.push(`    ${py(helper)}: ("_wx_${index}", "sum"),`);
      if (measure.agg === "mean") {
        emittedCheck(emitted, weightHelper);
        lines.push(`    ${py(weightHelper)}: (${py(names[measure.weight ?? -1] ?? "?")}, "sum"),`);
        weightedHelpers.push(weightHelper);
        weightedPost.push(
          `df[${py(key)}] = df[${py(helper)}] / df[${py(weightHelper)}]`,
        );
      } else {
        weightedPost.push(`df[${py(key)}] = df[${py(helper)}]`);
      }
      continue;
    }
    if (emittedCheck(emitted, key)) continue;
    const conditionHelper = conditionHelpers.get(index);
    if (conditionHelper !== undefined) {
      const helper = `_agg_${index}`;
      const method =
        measure.agg === "mean" ? "mean" : measure.agg === "sum" ? "sum" : "count";
      lines.push(`    ${py(helper)}: (${py(conditionHelper)}, "${method}"),`);
      weightedHelpers.push(helper);
      weightedPost.push(`df[${py(key)}] = df[${py(helper)}]`);
      continue;
    }
    lines.push(`    ${py(key)}: ${pandasMeasure(measure, names)},`);
  }
  lines.push("})");

  // Expression measures: compute the arithmetic from the named term columns.
  for (const measure of measures) {
    if (measure.agg !== "expr" || measure.expr === undefined) continue;
    const translated = translateExpression(measure.expr, names);
    if (translated !== null) {
      lines.push(`df[${py(measure.expr)}] = ${translated}`);
    }
  }
  lines.push(...weightedPost);
  lines.push(...keyFinish);
  const dropped = [
    ...new Set([...helperNames, ...weightedHelpers]),
  ].filter((name) => !simpleNames.has(name) && !weightedHelpers.includes(name));
  if (dropped.length > 0) {
    lines.push(`df = df.drop(columns=[${dropped.map((name) => py(name)).join(", ")}])`);
  }
  if (weightedHelpers.length > 0) {
    lines.push(
      `df = df.drop(columns=[${[...new Set(weightedHelpers)].map((name) => py(name)).join(", ")}])`,
    );
  }

  measures.forEach((measure) => {
    for (const post of measure.post ?? []) {
      const column = target(measureName(measure, names));
      entries?.push({
        label: `aggregate: ${post.op} on ${measureName(measure, names)}`,
        status: "manual_step_required",
        note: "post-aggregation window ops stay comments; apply them after the groupby",
      });
      switch (post.op) {
        case "cumulative":
          lines.push(`# post-aggregation: ${column} = ${column}.cumsum()`);
          break;
        case "rolling": {
          // As the app: a sum waits for a full window, the other statistics start from the first period.
          const stat = post.stat ?? "mean";
          const call = stat === "sum" ? `rolling(${post.window}).sum()` : `rolling(${post.window}, min_periods=1).${stat}()`;
          lines.push(`# post-aggregation: ${column} = ${column}.${call}`);
          break;
        }
        case "diff":
          lines.push(`# post-aggregation: ${column} = ${column}.diff(${(post.lag ?? 1) === 1 ? "" : post.lag})`);
          break;
        case "pctChange":
          lines.push(`# post-aggregation: ${column} = ${column}.pct_change(${(post.lag ?? 1) === 1 ? "" : post.lag})`);
          break;
        case "pctTotal":
          lines.push(`# post-aggregation: ${column} = ${column} / ${column}.sum()`);
          break;
        case "rank":
          lines.push(`# post-aggregation: ${column} = ${column}.rank(ascending=False)`);
          break;
        case "yoy":
          lines.push(
            `# post-aggregation: ${column} = ${column}.pct_change(periods=12)  # align on the same period last year`,
          );
          break;
      }
    }
  });
  return lines;
}

/** The pandas recipe for one saved view (Copy as pandas in the Views lens). */
export function viewToPandas(view: ViewDef, columnNames: readonly string[]): string {
  const lines = [
    `# View: ${view.name}`,
    ...viewPandasLines(view.dimensions, view.measures, columnNames, view.fill),
  ];
  const pivot = view.pivot;
  const measure = view.measures[0];
  if (pivot !== undefined && pivot > 0 && view.dimensions.length >= 2 && measure !== undefined) {
    const dimRef = (index: number): string => {
      const spec = view.dimensions[index];
      if (spec === undefined) return "?";
      return spec.by === "value"
        ? columnNames[spec.column] ?? `Column ${spec.column + 1}`
        : `_group${index}`;
    };
    if (
      (measure.agg === "sum" && measure.column !== null) ||
      (measure.agg === "count" && measure.column === null)
    ) {
      lines.push(
        `df = df.pivot(index=${py(dimRef(0))}, columns=${py(dimRef(pivot))}, values=${py(measureName(measure, columnNames))}).fillna(0)`,
      );
    } else {
      lines.push(
        `# pivot rendering: df.pivot_table(index=..., columns=..., values=..., aggfunc=...)`,
      );
    }
  }
  if (view.partial === "exclude") {
    lines.push("# incomplete first/last periods were excluded in the app; trim the same edges here");
  }
  return joinScript(lines);
}

/** Accounting negatives: the app reads (1,234.50) as -1234.5, so the script must turn the brackets into a sign before it strips symbols. */
const PANDAS_NEGATIVE_BRACKETS = String.raw`.str.replace(r"^\s*\(([^()]*)\)\s*$", r"-\1", regex=True)`;

function cleanLines(
  name: string,
  ops: readonly CleanOp[],
  entries: SupportEntry[],
): string[] {
  const column = target(name);
  return ops.map((op) => {
    entries.push({ label: `${name}: ${describeCleanOp(op)}`, status: "supported" });
    switch (op.kind) {
      case "trim":
        return `${column} = ${column}.str.strip().str.replace(r"\\s+", " ", regex=True)`;
      case "case": {
        // pandas .str.title() also capitalises after an apostrophe or hyphen (People'S, Timor-Leste);
        // the app capitalises only the first letter of each whitespace-separated word.
        if (op.style === "title") {
          return [
            "def _tf_title(v):",
            "    return re.sub(r\"\\S+\", lambda m: m.group(0)[:1].upper() + m.group(0)[1:].lower(), v) if isinstance(v, str) else v",
            `${column} = ${column}.map(_tf_title)`,
          ].join("\n");
        }
        return `${column} = ${column}.str.${op.style}()`;
      }
      case "replace":
        if (op.ignoreCase) {
          return `${column} = ${column}.str.replace(r"(?i)${escapeRegex(op.find)}", ${py(op.replacement)}, regex=True)`;
        }
        return `${column} = ${column}.str.replace(${py(op.find)}, ${py(op.replacement)}, regex=False)`;
      case "toNumber":
        if (op.locale === "comma") {
          return `${column} = pd.to_numeric(${column}${PANDAS_NEGATIVE_BRACKETS}.str.replace(".", "", regex=False).str.replace(",", ".", regex=False).str.replace(r"[^0-9eE+\\-.]", "", regex=True), errors="coerce")`;
        }
        return `${column} = pd.to_numeric(${column}${PANDAS_NEGATIVE_BRACKETS}.str.replace(r"[^0-9eE+\\-.]", "", regex=True), errors="coerce")`;
      case "repairDecimal":
        if (op.locale === "dot") {
          return `${column} = ${column}.astype(str).str.replace(r"^([+-]?(?:\\d{1,3}(?:\\.\\d{3})+|\\d+)),(\\d{1,2})$", r"\\1.\\2", regex=True)`;
        }
        return `${column} = ${column}.astype(str).str.replace(r"^([+-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+))\\.(\\d{1,2})$", r"\\1,\\2", regex=True)`;
      case "escapeFormulas":
        // Mirrors looksLikeFormula(): =, @, tab and CR always; a leading sign
        // only when the rest is not a plain number.
        return `${column} = ${column}.map(lambda v: ("'" + v) if isinstance(v, str) and v != "" and (v[0] in "=@\\t\\r" or (v[0] in "+-" and v[1:] != "" and not re.fullmatch(r"[0-9.,\\s]+", v[1:]))) else v)`;
      case "signSuffix":
        return [
          "def _sign_suffix(v, negative):",
          "    m = re.match(r\"^\\s*(.*\\d)\\s*(DR|CR)\\.?\\s*$\", v, re.I) if isinstance(v, str) else None",
          "    if m is None:",
          "        return v",
          "    body = m.group(1).strip()",
          "    if m.group(2).upper() != negative:",
          "        return body",
          "    return body[1:] if body.startswith(\"-\") else \"-\" + body",
          `${column} = ${column}.map(lambda v: _sign_suffix(v, ${py(op.negative)}))`,
        ].join("\n");
      case "keepNumbers":
        return [
          "def _keep_number(v, mark):",
          "    out, digits, mark_used, minus, negative = [], False, False, False, False",
          "    for i, ch in enumerate(v):",
          "        if \"0\" <= ch <= \"9\":",
          "            if not digits and minus:",
          "                negative = True",
          "            out.append(ch)",
          "            digits = True",
          "        elif ch == mark and not mark_used and i + 1 < len(v) and \"0\" <= v[i + 1] <= \"9\" and (not digits or (i > 0 and \"0\" <= v[i - 1] <= \"9\")):",
          "            out.append(ch)",
          "            mark_used = True",
          "        elif not digits and ch in \"-\\u2212\":",
          "            minus = True",
          "        elif not digits and ch.isalpha():",
          "            minus = False",
          "    s = \"\".join(out)",
          "    return (\"-\" + s if negative else s) if s else None",
          `${column} = ${column}.map(lambda v: _keep_number(v, ${py(op.locale === "comma" ? "," : ".")}) if isinstance(v, str) else v)`,
        ].join("\n");
      case "keepText":
        return [
          "def _keep_text(v):",
          "    v = re.sub(r\"[^\\w'\\u2019\\-\\s]|[\\d_]\", \" \", v)",
          "    v = re.sub(r\"(^|[^\\w])['\\u2019-]+|['\\u2019-]+(?=$|[^\\w])\", r\"\\1\", v)",
          "    return re.sub(r\"\\s+\", \" \", v).strip() or None",
          `${column} = ${column}.map(lambda v: _keep_text(v) if isinstance(v, str) else v)`,
        ].join("\n");
      case "setCells":
        return op.edits
          .map((e) => `df.iloc[${e.row}, df.columns.get_loc(${py(name)})] = ${e.to === "" ? "None" : py(e.to)}  # was ${py(e.from)}`)
          .join("\n");
      case "recode":
        return [
          `_tf_recode = {${op.pairs.map(([from, to]) => `${py(from)}: ${py(to)}`).join(", ")}}`,
          `${column} = ${column}.map(lambda v: _tf_recode.get(v.strip(), v) if isinstance(v, str) else v)`,
        ].join("\n");
      case "mask":
        entries[entries.length - 1] = {
          ...entries[entries.length - 1],
          status: "manual_step_required",
          note: "TurboFuzz also leaves missing-value markers (N/A, null) unmasked; the generated function only skips blanks",
        };
        return [
          "def _tf_mask(v, first, last):",
          "    if not isinstance(v, str) or v.strip() == \"\":",
          "        return v",
          "    s = v.strip()",
          "    at = s.rfind(\"@\")",
          "    if at > 0:",
          "        return s[:max(1, first)] + \"***\" + s[at:]",
          "    if len(s) <= first + last:",
          "        return \"*\" * len(s)",
          "    return s[:first] + \"*\" * min(8, max(3, len(s) - first - last)) + (s[-last:] if last > 0 else \"\")",
          `${column} = ${column}.map(lambda v: _tf_mask(v, ${op.keepFirst}, ${op.keepLast}))`,
        ].join("\n");
      case "hash":
        entries[entries.length - 1] = {
          ...entries[entries.length - 1],
          status: "manual_step_required",
          note: "TurboFuzz also leaves missing-value markers (N/A, null) unhashed; the generated code only skips blanks",
        };
        return [
          "import hashlib",
          `${column} = ${column}.map(lambda v: hashlib.sha256((${py(op.salt)} + "\\x00" + v.strip()).encode("utf-8")).hexdigest()[:16] if isinstance(v, str) and v.strip() != "" else v)`,
        ].join("\n");
      case "fixMojibake":
        // The same two steps as the app; a cell that cannot be taken back exactly stays as it is.
        return [
          "def _tf_fix_mojibake(v):",
          "    if not isinstance(v, str):",
          "        return v",
          "    try:",
          '        return v.encode("cp1252").decode("utf-8")',
          "    except (UnicodeEncodeError, UnicodeDecodeError):",
          "        return v",
          `${column} = ${column}.map(_tf_fix_mojibake)`,
        ].join("\n");
      case "numberToDate": {
        // Same ranges as the app (the range fixes the digit count); a value outside them stays as it was.
        const lines: Record<NumericDateFormat, string[]> = {
          excelSerial: [
            `_n = pd.to_numeric(${column}, errors="coerce")`,
            `_ok = (_n == _n.round()) & _n.between(20000, 80000)`,
            `${column} = pd.to_datetime((_n - 25569) * 86400, unit="s", errors="coerce").dt.strftime("%Y-%m-%d").where(_ok, ${column})`,
          ],
          epochSeconds: [
            `_n = pd.to_numeric(${column}, errors="coerce")`,
            `_ok = (_n == _n.round()) & _n.between(946684800, 4102444800)`,
            `${column} = pd.to_datetime(_n, unit="s", errors="coerce").dt.strftime("%Y-%m-%dT%H:%M:%S.%f").str[:-3].str.replace(r"\.000$", "", regex=True).add("Z").where(_ok, ${column})`,
          ],
          epochMillis: [
            `_n = pd.to_numeric(${column}, errors="coerce")`,
            `_ok = (_n == _n.round()) & _n.between(946684800000, 4102444800000)`,
            `${column} = pd.to_datetime(_n, unit="ms", errors="coerce").dt.strftime("%Y-%m-%dT%H:%M:%S.%f").str[:-3].str.replace(r"\.000$", "", regex=True).add("Z").where(_ok, ${column})`,
          ],
          yyyymmdd: [
            `_n = pd.to_numeric(${column}, errors="coerce")`,
            `_p = pd.to_datetime(_n.astype("Int64").astype("string"), format="%Y%m%d", errors="coerce")`,
            `_ok = (_n == _n.round()) & _n.between(19000101, 21001231) & _p.notna()`,
            `${column} = _p.dt.strftime("%Y-%m-%d").where(_ok, ${column})`,
          ],
        };
        return lines[op.format].join("\n");
      }
      case "toDate":
      case "toDateTime": {
        const read = pandasDateRead(column, op.order, false);
        if (read.review !== null) entries[entries.length - 1] = { ...entries[entries.length - 1], status: "manual_step_required", note: read.review };
        // The app writes milliseconds only when there are some, and leaves a value it cannot read as it was.
        const text =
          op.kind === "toDateTime"
            ? `(_parsed.dt.strftime("%Y-%m-%dT%H:%M:%S.%f").str[:-3].str.replace(r"\\.000$", "", regex=True) + "Z")`
            : `_parsed.dt.strftime("%Y-%m-%d")`;
        return [
          `_parsed = ${read.expr}`,
          `${column} = ${text}.where(_parsed.notna(), ${column})`,
        ].join("\n");
      }
      case "cast":
        entries[entries.length - 1] = {
          ...entries[entries.length - 1],
          status: "manual_step_required",
          note: `cast to ${op.target} (${op.policy}) needs manual review`,
        };
        return `# cast ${column} to ${op.target} (${op.policy}) - review the conversion manually`;
    }
  });
}

function transformLines(
  transforms: readonly TransformOp[],
  schema: readonly ColumnSchema[],
  entries: SupportEntry[],
  dateOrders: RecipeInput["dateOrders"],
): string[] {
  const lines: string[] = [];
  let current = schema.slice();
  let formulaHelpers = false;
  let formulaCount = 0;
  for (const op of transforms) {
    const names = current.map((entry) => entry.name);
    const before = entries.length;
    switch (op.kind) {
      case "dedupe": {
        const keep = op.keep === "none" ? "False" : py(op.keep);
        // Smart Deduplicate compares every column but the ignored ids.
        const ignored = new Set(op.ignore ?? []);
        const subset = ignored.size === 0 ? "" : `subset=[${names.filter((_, index) => !ignored.has(index)).map(py).join(", ")}], `;
        lines.push(`df = df.drop_duplicates(${subset}keep=${keep})`);
        break;
      }
      case "drop": {
        const dropped = names[op.column];
        if (dropped === undefined) {
          lines.push("# drop skipped in the script: the column is no longer in the schema");
          entries.push({
            label: `drop: column ${op.column + 1}`,
            status: "manual_step_required",
            note: "the tracked schema no longer has this column",
          });
          break;
        }
        lines.push(`df = df.drop(columns=[${py(dropped)}])`);
        break;
      }
      case "round": {
        const rounded = names[op.column];
        if (rounded === undefined) {
          lines.push("# round skipped in the script: the column is no longer in the schema");
          entries.push({
            label: `round: column ${op.column + 1}`,
            status: "manual_step_required",
            note: "the tracked schema no longer has this column",
          });
          break;
        }
        lines.push(`${target(rounded)} = ${target(rounded)}.round(${op.decimals})`);
        break;
      }
      case "groupBy": {
        const dimensionName = names[op.dimension];
        const measureName = op.measure === null ? null : names[op.measure];
        if (dimensionName === undefined || (op.measure !== null && measureName === undefined)) {
          lines.push("# groupBy skipped in the script: a referenced column is gone");
          entries.push({
            label: `groupBy: column ${op.dimension + 1}${op.measure === null ? "" : ` by ${op.measure + 1}`}`,
            status: "manual_step_required",
            note: "the tracked schema no longer has the referenced columns",
          });
          break;
        }
        const dimension = py(dimensionName);
        const header =
          measureName === null
            ? op.aggregate.charAt(0).toUpperCase() + op.aggregate.slice(1)
            : `${op.aggregate.charAt(0).toUpperCase() + op.aggregate.slice(1)}(${measureName})`;
        if (op.measure === null || op.aggregate === "count") {
          lines.push(`df = df.groupby(${dimension}, as_index=False).size()`);
          lines.push(`df = df.rename(columns={"size": ${py(header)}})`);
        } else {
          const method = op.aggregate === "median" ? "median" : op.aggregate;
          lines.push(`df = df.groupby(${dimension}, as_index=False)[${py(measureName ?? "")}].${method}()`);
          lines.push(`df = df.rename(columns={${py(measureName ?? "")}: ${py(header)}})`);
        }
        break;
      }
      case "impute": {
        const columnName = names[op.column];
        if (columnName === undefined) {
          lines.push("# impute skipped in the script: the column is no longer in the schema");
          entries.push({
            label: `impute: column ${op.column + 1}`,
            status: "manual_step_required",
            note: "the tracked schema no longer has this column",
          });
          break;
        }
        const column = target(columnName);
        switch (op.strategy.kind) {
          case "constant":
            lines.push(`${column} = ${column}.fillna(${py(op.strategy.value)})`);
            break;
          case "mean":
          case "median":
            if (op.groupColumn !== null && names[op.groupColumn] !== undefined) {
              const group = target(names[op.groupColumn]);
              lines.push(
                `${column} = df.groupby(${group})[${py(columnName)}].transform(lambda s: s.fillna(s.${op.strategy.kind}()))`,
              );
            } else {
              lines.push(`${column} = ${column}.fillna(${column}.${op.strategy.kind}())`);
            }
            break;
          case "mode":
            if (op.groupOnly === true && op.groupColumn !== null && names[op.groupColumn] !== undefined) {
              // A lookup fill: each blank takes its group's most common value. Rows with a blank group get NaN from
              // the transform (pandas drops null keys), so fillna leaves them as they were.
              lines.push(
                `${column} = ${column}.fillna(df.groupby(${py(names[op.groupColumn])})[${py(columnName)}].transform(lambda s: s.mode().iloc[0] if not s.mode().empty else None))`,
              );
              entries.push({
                label: `impute: ${columnName} from ${names[op.groupColumn]} (lookup)`,
                status: "supported_with_warning",
                note: "pandas picks the smallest mode on ties; TurboFuzz picks the most frequent",
              });
            } else if (op.groupColumn !== null && names[op.groupColumn] !== undefined) {
              const group = target(names[op.groupColumn]);
              lines.push(
                `${column} = df.groupby(${group})[${py(columnName)}].transform(lambda s: s.fillna(s.mode().iloc[0]) if not s.mode().empty else s)`,
              );
              entries.push({
                label: `impute: mode of ${columnName} within ${names[op.groupColumn]}`,
                status: "supported_with_warning",
                note: "pandas picks the smallest mode on ties; TurboFuzz picks the most frequent",
              });
            } else {
              lines.push(`${column} = ${column}.fillna(${column}.mode().iloc[0])`);
            }
            break;
          case "forward":
            lines.push(`${column} = ${column}.ffill()`);
            break;
          case "backward":
            lines.push(`${column} = ${column}.bfill()`);
            break;
        }
        break;
      }
      case "knn": {
        lines.push(
          `# KNN impute ${op.fill.map((index) => names[index]).join(", ")} from ${
            op.predictors.map((index) => names[index]).join(", ") || "no predictors"
          } (k=${op.k}) — use sklearn.impute.KNNImputer`,
        );
        entries.push({
          label: `knn: impute ${op.fill.map((index) => names[index] ?? `column ${index + 1}`).join(", ")} (k=${op.k})`,
          status: "manual_step_required",
          note: "use sklearn.impute.KNNImputer with the generated predictor columns",
        });
        break;
      }
      case "melt": {
        const idVars = op.idVars.filter((index) => names[index] !== undefined);
        const idSet = new Set(idVars);
        const valueVars = (
          op.valueVars.length > 0
            ? op.valueVars
            : names.map((_, index) => index).filter((index) => !idSet.has(index))
        ).filter((index) => names[index] !== undefined);
        const ids = idVars.map((index) => py(names[index])).join(", ");
        const values = valueVars.map((index) => py(names[index])).join(", ");
        const varName = py(op.varName.trim() || "variable");
        const valueName = py(op.valueName.trim() || "value");
        lines.push(
          `df = df.melt(id_vars=[${ids}], value_vars=[${values}], var_name=${varName}, value_name=${valueName})`,
        );
        if (op.dropEmpty === true) lines.push(`df = df.dropna(subset=[${valueName}])`);
        if (op.strip !== undefined && op.strip.text !== "") {
          lines.push(`df[${varName}] = df[${varName}].str.replace(${py(op.strip.text)}, "", regex=${op.strip.regex ? "True" : "False"}).str.strip()`);
        }
        break;
      }
      case "spread": {
        const ids = op.index.filter((index) => index !== op.key && index !== op.value && names[index] !== undefined).map((index) => py(names[index])).join(", ");
        lines.push(
          `df = df.pivot_table(index=[${ids}], columns=${py(names[op.key] ?? "")}, values=${py(names[op.value] ?? "")}, aggfunc=${py(op.aggregate)}).reset_index()`,
        );
        lines.push("df.columns.name = None");
        break;
      }
      case "aggregate": {
        lines.push(...viewPandasLines(op.dimensions, op.measures, names, op.fill ?? "none", entries, dateOrders));
        break;
      }
      case "clip": {
        const columnName = names[op.column];
        if (columnName === undefined) {
          lines.push("# clip skipped in the script: the column is no longer in the schema");
          entries.push({
            label: `clip: column ${op.column + 1}`,
            status: "manual_step_required",
            note: "the tracked schema no longer has this column",
          });
          break;
        }
        const column = target(columnName);
        if (op.outside === "limit") {
          lines.push(
            `${column} = pd.to_numeric(${column}, errors="coerce").clip(lower=${op.min ?? "None"}, upper=${op.max ?? "None"})`,
          );
        } else {
          const outside = [
            ...(op.min === null ? [] : [`(${column} < ${op.min})`]),
            ...(op.max === null ? [] : [`(${column} > ${op.max})`]),
          ].join(" | ");
          lines.push(`${column} = pd.to_numeric(${column}, errors="coerce")`);
          lines.push(`${column} = ${column}.mask(${outside === "" ? "False" : outside})`);
        }
        break;
      }
      case "lookup": {
        const script = lookupScriptLines(op, names, "pandas");
        lines.push(...script.lines);
        entries.push({ label: `join: ${op.source.name}`, status: "supported_with_warning", note: script.note });
        break;
      }
      case "winsorize": {
        const columnName = names[op.column];
        if (columnName === undefined) {
          lines.push("# winsorize skipped in the script: the column is no longer in the schema");
          entries.push({
            label: `winsorize: column ${op.column + 1}`,
            status: "manual_step_required",
            note: "the tracked schema no longer has this column",
          });
          break;
        }
        const column = target(columnName);
        const q = op.percent / 100;
        lines.push(
          `${column} = pd.to_numeric(${column}, errors="coerce").clip(lower=${column}.quantile(${q}), upper=${column}.quantile(${1 - q}))`,
        );
        break;
      }
      case "derive": {
        const code = formulaPython(op.formula, current.map((c) => ({ name: c.name, type: c.type ?? (c.numeric ? "number" : "string") })));
        if (code === null) {
          lines.push(`# new column ${JSON.stringify(op.name)}: its formula no longer reads against these columns; add it by hand`);
          entries.push({ label: `derive: ${op.name}`, status: "manual_step_required", note: `formula ${op.formula} does not compile here` });
          break;
        }
        if (!formulaHelpers) {
          lines.push(...FORMULA_PRELUDE);
          formulaHelpers = true;
        }
        const fn = `_f${++formulaCount}`;
        const name = freeColumnName(op.name, names);
        const at = Math.max(0, Math.min(op.at, names.length));
        lines.push(`# new column ${JSON.stringify(name)} = ${op.formula.replace(/\n/g, " ")}`, `def ${fn}(r, i, W):`, `    return ${code.expr}`, `df.insert(${at}, ${py(name)}, _derive(df.to_dict("records"), ${fn}, ${py(code.type)}, ${code.windows}))`);
        entries.push({ label: `derive: ${name}`, status: "supported" });
        break;
      }
      case "cluster":
        lines.push(...clusterScriptLines(op, names, clusterOutputNames(op, names), "pandas"));
        entries.push({ label: `cluster: ${op.name}`, status: "supported" });
        break;
      case "flagOutliers":
        lines.push(`# outlier flags (${op.method}, top ${op.contamination * 100}%) on ${op.columns.map((index) => names[index]).join(", ")} come from the app's own seeded model; re-run the Outliers step, or use scikit-learn for similar (not identical) flags`);
        entries.push({ label: `flagOutliers: ${op.name}`, status: "manual_step_required", note: "the scores come from the app's model; scikit-learn's IsolationForest / LocalOutlierFactor give similar, not identical, flags" });
        break;
      case "flagAnomalies":
        lines.push(
          `# outlier flags for ${names[op.column]} depend on fences computed from the data (robust median/MAD or quantiles); recompute before exporting`,
        );
        entries.push({
          label: `flagAnomalies: ${names[op.column] ?? `column ${op.column + 1}`}`,
          status: "manual_step_required",
          note: "fences come from the data; recompute them or re-run the app's flag action",
        });
        break;
      case "combineDate": {
        const fields = new Map<string, string>();
        const prep: string[] = [];
        let temp = 0;
        op.parts.forEach((part) => {
          const partName = names[part.column];
          if (partName === undefined) {
            prep.push(`# column ${part.column + 1}: no longer in the schema — skipped`);
            entries.push({
              label: `combineDate: column ${part.column + 1}`,
              status: "manual_step_required",
              note: "the tracked schema no longer has this column",
            });
            return;
          }
          if (part.role === "auto") {
            prep.push(`# ${partName}: role auto-detected by TurboFuzz`);
            entries.push({
              label: `combineDate: auto role for ${partName}`,
              status: "manual_step_required",
              note: "re-run auto-detection or state the role explicitly",
            });
            return;
          }
          const source = target(partName);
          switch (part.role) {
            case "year":
            case "month":
            case "day":
            case "hour":
            case "minute":
            case "second":
              fields.set(part.role, source);
              break;
            case "millisecond":
              fields.set("microsecond", `${source}.astype(float).fillna(0) * 1000`);
              break;
            case "meridiem":
              prep.push(`# ${partName}: AM/PM column — merge into the hour before combining`);
              entries.push({
                label: `combineDate: AM/PM column ${partName}`,
                status: "manual_step_required",
                note: "merge the meridian into the hour before combining",
              });
              break;
            case "offset":
              prep.push(`# ${partName}: UTC offset column — use dt.tz_localize after combining`);
              entries.push({
                label: `combineDate: UTC offset column ${partName}`,
                status: "manual_step_required",
                note: "apply the offset with dt.tz_localize after combining",
              });
              break;
            case "epoch": {
              const name = `_part${temp++}`;
              prep.push(`${name} = pd.to_datetime(${source}, unit="s", errors="coerce")`);
              fields.set("year", `${name}.dt.year`);
              fields.set("month", `${name}.dt.month`);
              fields.set("day", `${name}.dt.day`);
              fields.set("hour", `${name}.dt.hour`);
              fields.set("minute", `${name}.dt.minute`);
              fields.set("second", `${name}.dt.second`);
              break;
            }
            default: {
              const name = `_part${temp++}`;
              prep.push(
                `${name} = ${pandasMixedDates(source, `dayfirst=${(op.order === "auto" ? dateOrders?.[partName] ?? "dmy" : op.order) === "mdy" ? "False" : "True"}`)}`,
              );
              if (part.role === "datetime" || part.role === "date") {
                fields.set("year", `${name}.dt.year`);
                fields.set("month", `${name}.dt.month`);
                fields.set("day", `${name}.dt.day`);
              }
              if (part.role === "datetime" || part.role === "time") {
                fields.set("hour", `${name}.dt.hour`);
                fields.set("minute", `${name}.dt.minute`);
                fields.set("second", `${name}.dt.second`);
              }
              break;
            }
          }
        });
        lines.push(...prep);
        const outputName = op.outputName.trim() || (op.output === "date" ? "date" : "datetime");
        const output = target(outputName);
        const dict = [...fields].map(([key, value]) => `${key}=${value}`).join(", ");
        lines.push(`${output} = pd.to_datetime(dict(${dict}), errors="coerce")`);
        if (op.output === "date") {
          lines.push(`${output} = ${output}.dt.date`);
        } else if (op.timeZone.trim() !== "" && op.timeZone.trim().toLowerCase() !== "naive") {
          lines.push(
            `# timezone: offsets found in the data win; otherwise localize the naive values`,
          );
          lines.push(
            `${output} = ${output}.dt.tz_localize(${py(op.timeZone.trim())}, nonexistent="shift_forward", ambiguous="Naive")`,
          );
          entries.push({
            label: `combineDate: timezone ${op.timeZone.trim()}`,
            status: "supported_with_warning",
            note: "offsets already present in the source data win over localisation",
          });
        }
        if (op.dropParts) {
          const droppedParts = [...new Set(op.parts.map((part) => names[part.column]))].filter(
            (partName): partName is string => partName !== undefined && partName !== outputName,
          );
          if (droppedParts.length > 0) {
            lines.push(`df = df.drop(columns=[${droppedParts.map((partName) => py(partName)).join(", ")}])`);
          }
        }
        break;
      }
      case "explodeColumn": {
        const sourceName = names[op.column];
        if (sourceName === undefined) {
          lines.push("# explode skipped in the script: the column is no longer in the schema");
          entries.push({
            label: `explodeColumn: column ${op.column + 1}`,
            status: "manual_step_required",
            note: "the tracked schema no longer has this column",
          });
          break;
        }
        const source = target(sourceName);
        lines.push(`${source} = ${source}.str.split(${py(op.pattern)}, regex=${op.regex ? "True" : "False"})`);
        lines.push(`df = df.explode(${py(sourceName)}, ignore_index=True)`);
        if (op.trim) lines.push(`${source} = ${source}.str.strip()`);
        if (op.dropEmpty) lines.push(`df = df[${source} != ""].reset_index(drop=True)`);
        break;
      }
      case "splitColumn": {
        const sourceName = names[op.column];
        if (sourceName === undefined) {
          lines.push("# split skipped in the script: the column is no longer in the schema");
          entries.push({
            label: `splitColumn: column ${op.column + 1}`,
            status: "manual_step_required",
            note: "the tracked schema no longer has this column",
          });
          break;
        }
        const source = target(sourceName);
        const prefix = op.prefix.trim() === "" ? sourceName : op.prefix.trim();
        if (op.regex) {
          lines.push(`# capture groups of ${py(op.pattern)} become columns`);
          lines.push(`_split = ${source}.str.extract(${py(op.pattern)})`);
        } else {
          lines.push(`_split = ${source}.str.split(${py(op.pattern)}, expand=True)`);
        }
        lines.push(`_split.columns = [f${py(`${prefix}_{i + 1}`)} for i in range(_split.shape[1])]`);
        lines.push(`df = pd.concat([df, _split], axis=1)`);
        if (op.dropOriginal) {
          lines.push(`df = df.drop(columns=[${py(sourceName)}])`);
        }
        if (op.dropEmpty) {
          lines.push(
            "# drop-empty parts are packed per row in TurboFuzz; pandas keeps the split positions",
          );
          entries.push({
            label: `splitColumn: ${sourceName} (drop empty parts)`,
            status: "manual_step_required",
            note: "per-row packing has no direct pandas equivalent; positions are preserved here",
          });
        }
        break;
      }
    }
    if (entries.length === before) {
      entries.push({ label: describeTransformOp(op, names), status: "supported" });
    }
    current = schemaAfter(current, op);
  }
  return lines;
}

/** Per-column missing-value policy lines, applied right after the read. */
function nullPolicyLines(
  nulls: NonNullable<RecipeInput["nulls"]>,
  entries: SupportEntry[],
): string[] {
  const lines: string[] = [];
  for (const { name, extra, keep } of nulls) {
    if (extra.length > 0) {
      // The column may arrive as text or as numbers (pandas types it from the file), so the
      // code is matched both as text and, when it is a number, by value: -999 and -999.0 alike.
      const column = target(name);
      const numbers = numericTokens(extra);
      const byValue = numbers.length === 0 ? "" : ` | pd.to_numeric(${column}, errors="coerce").isin([${numbers.join(", ")}])`;
      lines.push(`${column} = ${column}.mask(${column}.astype(str).str.strip().isin([${extra.map((token) => py(token)).join(", ")}])${byValue})`);
      entries.push({
        label: `nulls: treat ${extra.map((token) => `“${token}”`).join(", ")} as missing in “${name}”`,
        status: "supported",
      });
    }
    for (const token of keep) {
      lines.push(
        `# “${name}”: “${token}” stays a value — read with keep_default_na=False and list the real missing tokens of this column in na_values`,
      );
      entries.push({
        label: `nulls: keep “${token}” as a value in “${name}”`,
        status: "manual_step_required",
        note: "the default reader nulls it before the value can be recovered; adjust the reader",
      });
    }
  }
  return lines;
}

/** Logical-type conversions, applied after the value cleans. */
function typeLines(
  types: NonNullable<RecipeInput["types"]>,
  entries: SupportEntry[],
  dateOrders: RecipeInput["dateOrders"],
): string[] {
  const lines: string[] = [];
  for (const { name, type } of types) {
    const column = target(name);
    switch (type) {
      case "integer":
      case "number":
        lines.push(`${column} = pd.to_numeric(${column}, errors="coerce")`);
        entries.push({ label: `type: ${name} → ${type}`, status: "supported" });
        break;
      case "date": {
        const read = pandasDateRead(column, dateOrders?.[name]);
        lines.push(`${column} = ${read.expr}.dt.date`);
        entries.push(typeDateEntry(name, "date", dateOrders?.[name], read.review));
        break;
      }
      case "datetime": {
        const read = pandasDateRead(column, dateOrders?.[name], false);
        lines.push(`${column} = ${read.expr.replaceAll(", utc=True", "")}`);
        entries.push(typeDateEntry(name, "datetime", dateOrders?.[name], read.review));
        break;
      }
      case "time":
        lines.push(`${column} = pd.to_datetime(${column}, errors="coerce", format="mixed").dt.time`);
        entries.push({
          label: `type: ${name} → time`,
          status: "supported_with_warning",
          note: "requires pandas 2.0+ for format=\"mixed\"",
        });
        break;
      case "duration":
        lines.push(`${column} = pd.to_timedelta(${column}, errors="coerce")`);
        entries.push({
          label: `type: ${name} → duration`,
          status: "supported_with_warning",
          note: "colon and unit forms parse; verify unusual spellings",
        });
        break;
      case "category":
        lines.push(`${column} = ${column}.astype("category")`);
        entries.push({ label: `type: ${name} → category`, status: "supported" });
        break;
      case "boolean":
        lines.push(
          `# “${name}” was read as boolean; map the source spellings (yes/no, y/n, 1/0) to true/false explicitly`,
        );
        entries.push({
          label: `type: ${name} → boolean`,
          status: "manual_step_required",
          note: "map the exact source spellings",
        });
        break;
      case "identifier":
      case "string":
        lines.push(`# “${name}” stays text; read it with dtype=str if the reader would coerce it`);
        entries.push({
          label: `type: ${name} → ${type}`,
          status: "supported_with_warning",
          note: "read the column as text so leading zeroes survive",
        });
        break;
    }
  }
  return lines;
}

/**
 * The app counts N/A, null, unknown, tbc, "-" and similar (any case, padded) as missing in every
 * column, and exports them as blanks. pandas' own list is shorter (no "unknown", "-", "?"; case
 * sensitive), so the text columns are blanked here. Tokens the user chose to keep stay.
 */
function pandasMissingLines(nulls: NonNullable<RecipeInput["nulls"]>): string[] {
  const { tokens, keep } = missingTokenSetup(nulls);
  return [
    "",
    "# Missing values as TurboFuzz counts them (any case, padded with spaces)",
    `_tf_missing = ${tokens}`,
    `_tf_keep = ${keep}`,
    "for _c in df.columns:",
    "    if df[_c].dtype == object or pd.api.types.is_string_dtype(df[_c]):",
    "        df[_c] = df[_c].mask(df[_c].str.strip().str.lower().isin(_tf_missing) & ~df[_c].isin(_tf_keep.get(_c, [])))",
  ];
}

/**
 * The reader call. Columns the app holds as text or identifiers are read as text so
 * 0800 does not become 800. `str` (not "string") keeps missing values as NaN, which
 * the generated steps expect.
 */
function pandasReadLines(schema: readonly ColumnSchema[], source?: RecipeSource): string[] {
  const text = readAsTextColumns(schema);
  // low_memory=False types each column from all of its rows. Without it pandas types a long
  // file in chunks, so one stray word gives a column ints in some chunks and text in others,
  // and equal rows stop comparing equal (drop_duplicates keeps both copies).
  const dtype = [...(text.length === 0 ? [] : [`dtype={${text.map((name) => `${py(name)}: str`).join(", ")}}`]), "low_memory=False"];
  const plan = readerPlan(source);
  if (plan === null) return [`df = pd.read_csv(${["\"input.csv\"", ...dtype].join(", ")})`];
  // The same reader choices the importer made. Empty lines are not rows for TurboFuzz, so the rows to
  // skip are turned into a line count first (pandas counts every line).
  const lines = [...plan.notes, ...plan.codecSetup];
  if (plan.skipRecords > 0) {
    lines.push(...SKIP_LINES_HELPER, `_tf_skip = _tf_skip_lines("input.csv", ${plan.skipRecords}, ${py(plan.sep)}, ${plan.codec})`);
  }
  // The importer's own column names (a blank header cell is "Column 3", not "Unnamed: 2") and its width:
  // cells past the last column are dropped, so a wider totals row cannot stop the read.
  const names = plan.names ?? (plan.fileHeader ? null : schema.map((entry) => entry.name));
  const args = [
    '"input.csv"',
    ...(plan.sep === "," ? [] : [`sep=${py(plan.sep)}`]),
    ...plan.pandasEncoding,
    ...(plan.skipRecords > 0 ? ["skiprows=_tf_skip"] : []),
    ...(names === null ? [] : [plan.fileHeader ? "header=0" : "header=None", `names=[${names.map((name) => py(name)).join(", ")}]`, `usecols=range(${names.length})`]),
    ...dtype,
  ];
  return [...lines, `df = pd.read_csv(${args.join(", ")})`, ...afterReadLines(plan, "pandas")];
}

/**
 * Generates a pandas script from the applied steps, plus a per-step support
 * report. Never silently drops a step: anything the generator cannot express
 * appears as a comment and in the report (and the header warning list).
 */
export function pandasRecipeScript(input: RecipeInput): RecipeScript {
  const entries: SupportEntry[] = [];
  const body: string[] = [];

  for (const { name, ops } of input.cleans) {
    if (ops.length === 0) continue;
    body.push("", `# Clean: ${name}`);
    body.push(...cleanLines(name, ops, entries));
  }

  const nulls = input.nulls ?? [];
  if (nulls.length > 0) {
    const lines = nullPolicyLines(nulls, entries);
    if (lines.length > 0) {
      body.push("", "# Missing-value policy");
      body.push(...lines);
    }
  }

  const types = input.types ?? [];
  if (types.length > 0) {
    const lines = typeLines(types, entries, input.dateOrders);
    if (lines.length > 0) {
      body.push("", "# Logical types");
      body.push(...lines);
    }
  }

  const transforms = transformLines(input.transforms, input.schema, entries, input.dateOrders);
  if (transforms.length > 0) {
    body.push("", "# Transform");
    body.push(...transforms);
  }

  if ((input.deletedRows ?? 0) > 0) {
    body.push(
      "",
      `# ${input.deletedRows?.toLocaleString()} rows were deleted interactively; they are not in this script`,
    );
    entries.push({
      label: `rows: ${input.deletedRows?.toLocaleString()} deleted`,
      status: "manual_step_required",
      note: "row deletions are data-dependent and cannot be regenerated",
    });
  }

  body.push("", 'df.to_csv("cleaned.csv", index=False)');

  const needsRe = body.some((line) => /\bre\./.test(line));
  const needsUnicode = body.some((line) => /\bunicodedata\./.test(line));
  const header = [
    "# TurboFuzz pandas recipe — generated from the applied Recipe.",
    ...versionHeaderLines("pandas"),
    "#   Dates: year-first values are read with format=\"ISO8601\" before format=\"mixed\", because on",
    "#   pandas 3 format=\"mixed\" with dayfirst=True reads 2024-03-05 as 3 May (both need pandas >= 2.0).",
    ...(readerPlan(input.source) === null
      ? ["# Input: the app does not record the source file format; point the reader at your data."]
      : [
          "# Input: the reader below repeats how TurboFuzz read your file (delimiter, encoding, rows above the header,",
          "#   rows after the data). Point \"input.csv\" at your own file; a different export may need different options.",
        ]),
    "# Conventions: date → Python date objects (datetime64, midnight);",
    "#   datetime → datetime64 (naive timestamps are read as UTC; pandas 3 stores µs, 2.x ns);",
    "#   time → Python time; duration → timedelta64.",
    "# Nulls: pandas NaN/NaT; unparseable values become NaN/NaT via errors=\"coerce\".",
    ...supportHeaderLines(entries),
  ];
  const setup = [
    ...(needsRe ? ["import re", ""] : []),
    ...(needsUnicode ? ["import unicodedata", ""] : []),
    "import pandas as pd",
    "",
    readerPlan(input.source) === null
      ? "# Input: replace with your own path/reader (CSV, Excel, JSON, Parquet…)."
      : "# Input: change the path to your own file; keep the options.",
    ...pandasReadLines(input.schema, input.source),
    ...pandasMissingLines(input.nulls ?? []),
  ];
  const code = joinScript([...header, "", ...setup, ...body]);
  return { target: "pandas", code, entries };
}

/** Back-compat wrapper used by the Recipe drawer's Copy button. */
export function pandasRecipe(input: RecipeInput): string {
  return pandasRecipeScript(input).code;
}
