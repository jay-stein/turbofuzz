import { describeCleanOp, type CleanOp } from "./clean-ops.js";
import { FORMULA_PRELUDE, formulaPython } from "./formula-export.js";
import {
  compileExpression,
  type ExprTerm,
  type DimensionSpec,
  type MeasureSpec,
} from "./aggregate.js";
import {
  schemaAfter,
  freeColumnName,
  clusterOutputNames,
  describeTransformOp,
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
import { dimensionTitle, type RecipeInput } from "./recipe.js";
import { polarsDateExpr } from "../parse/date-format.js";

function py(value: string): string {
  return JSON.stringify(value);
}

function col(name: string): string {
  return `pl.col(${py(name)})`;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const GRAIN_INTERVAL: Record<string, string> = {
  minute: "1m",
  hour: "1h",
  day: "1d",
  week: "1w",
  month: "1mo",
  quarter: "1q",
  year: "1y",
};

const POLARS_AGG: Record<string, string> = {
  sum: "sum",
  mean: "mean",
  min: "min",
  max: "max",
  median: "median",
  stddev: "std",
  variance: "var",
  first: "first",
  last: "last",
  distinct: "n_unique",
};

function captureGroupCount(source: string): number {
  let count = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] === "\\") {
      i++;
      continue;
    }
    if (source[i] === "(" && source[i + 1] !== "?") count++;
  }
  return count;
}

/** `df = df.with_columns(expr.alias("name"))` for one column update. */
function assign(expression: string, name: string): string {
  return `df = df.with_columns(${expression}.alias(${py(name)}))`;
}

/** The first of `_tf_formats` that reads each value of the column. */
function mixedDateExpr(name: string): string {
  return `pl.coalesce([_tf_read(${py(name)}, f) for f in _tf_formats])`;
}

/**
 * Reads the text column `name` as UTC datetimes in this order. Day-first and month-first
 * orders read every layout the app does (`setup` defines the reader); an explicit format
 * reads that one format.
 */
function dateReader(name: string, order: string | undefined): { setup: string[]; expr: string; review: string | null } {
  if (order !== undefined && order.startsWith("fmt:")) {
    const { expr, review } = polarsDateExpr(col(name), order, ", time_zone=\"UTC\"");
    return { setup: [], expr, review };
  }
  return { setup: mixedDateReader(order === "mdy"), expr: mixedDateExpr(name), review: null };
}

/** The app's text for a parsed value: yyyy-mm-dd, or ISO with milliseconds only when there are some. */
function stampText(parsed: string, kind: "toDate" | "toDateTime"): string {
  if (kind === "toDate") return `${parsed}.dt.strftime("%Y-%m-%d")`;
  return `pl.concat_str([${parsed}.dt.strftime("%Y-%m-%dT%H:%M:%S%.3f").str.replace(r"\\.000$", ""), pl.lit("Z")])`;
}

/** Writes the parsed date as text and leaves a value that did not parse as it was, like the app. */
function keepUnreadable(formatted: string, column: string, name: string): string {
  return assign(`pl.coalesce(${formatted}, ${column})`, name);
}

/**
 * Every layout the app reads on its own, as strptime formats (day-first or month-first
 * decides the numeric d/m/y order). `_tf_formats` is tried in order; the first that
 * reads a value wins.
 */
function mixedDateReader(monthFirst: boolean): string[] {
  const dm = (sep: string, year: string): string => (monthFirst ? `%m${sep}%d${sep}${year}` : `%d${sep}%m${sep}${year}`);
  const formats = [
    "%Y-%m-%d", "%Y/%m/%d", "%Y.%m.%d",
    "%Y-%m-%d %H:%M:%S%.f", "%Y-%m-%dT%H:%M:%S%.f", "%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M",
    "%Y-%m-%d %H:%M:%S%.f%#z", "%Y-%m-%dT%H:%M:%S%.f%#z",
    dm("/", "%Y"), dm("-", "%Y"), dm(".", "%Y"),
    `${dm("/", "%Y")} %H:%M`, `${dm("/", "%Y")} %H:%M:%S`,
    dm("/", "%y"), dm("-", "%y"), dm(".", "%y"),
    "%d %b %Y", "%d-%b-%Y", "%b %d, %Y", "%d %B %Y", "%B %d, %Y",
  ];
  return [
    `_tf_formats = [${formats.map(py).join(", ")}]`,
    "def _tf_read(name, fmt):",
    "    parsed = pl.col(name).cast(pl.Utf8).str.to_datetime(fmt, strict=False, time_zone=\"UTC\")",
    "    return pl.when(parsed.dt.year() >= 100).then(parsed)  # %Y also takes 2-digit years; %y reads those",
  ];
}

function polarsCleanLines(
  name: string,
  ops: readonly CleanOp[],
  entries: SupportEntry[],
): string[] {
  const column = col(name);
  return ops.map((op) => {
    entries.push({ label: `${name}: ${describeCleanOp(op)}`, status: "supported" });
    switch (op.kind) {
      case "trim":
        return assign(`${column}.str.strip_chars().str.replace_all(r"\\s+", " ")`, name);
      case "case": {
        // to_titlecase() also capitalises after a hyphen or apostrophe (Timor-Leste); the app
        // capitalises only the first letter of each whitespace-separated word.
        if (op.style === "title") {
          return [
            "import re",
            "def _tf_title(v):",
            "    return re.sub(r\"\\S+\", lambda m: m.group(0)[:1].upper() + m.group(0)[1:].lower(), v)",
            assign(`${column}.map_elements(_tf_title, return_dtype=pl.Utf8)`, name),
          ].join("\n");
        }
        const method = op.style === "upper" ? "to_uppercase" : "to_lowercase";
        return assign(`${column}.str.${method}()`, name);
      }
      case "replace":
        if (op.ignoreCase) {
          return assign(
            `${column}.str.replace_all(${py(`(?i)${escapeRegex(op.find)}`)}, ${py(op.replacement)})`,
            name,
          );
        }
        return assign(`${column}.str.replace_all(${py(op.find)}, ${py(op.replacement)}, literal=True)`, name);
      case "toNumber": {
        // The app reads (1,234.50) as -1234.5: turn the brackets into a sign before symbols are stripped.
        const unbracketed = `${column}.str.replace(${py(String.raw`^\s*\(([^()]*)\)\s*$`)}, ${py("-${1}")})`;
        const base =
          op.locale === "comma"
            ? `${unbracketed}.str.replace_all(".", "", literal=True).str.replace_all(",", ".", literal=True)`
            : unbracketed;
        return assign(
          `${base}.str.replace_all(r"[^0-9eE+\\-.]", "").cast(pl.Float64, strict=False)`,
          name,
        );
      }
      case "repairDecimal": {
        // Runtime replaces only values written in the other convention; the
        // regex mirrors the pandas generator's anchored pattern.
        const pattern =
          op.locale === "dot"
            ? String.raw`^([+-]?(?:\d{1,3}(?:\.\d{3})+|\d+)),(\d{1,2})$`
            : String.raw`^([+-]?(?:\d{1,3}(?:,\d{3})+|\d+))\.(\d{1,2})$`;
        const replacement = op.locale === "dot" ? "${1}.${2}" : "${1},${2}";
        return assign(`${column}.str.replace_all(${py(pattern)}, ${py(replacement)})`, name);
      }
      case "signSuffix":
        return [
          "import re",
          "def _sign_suffix(v, negative):",
          "    m = re.match(r\"^\\s*(.*\\d)\\s*(DR|CR)\\.?\\s*$\", v, re.I) if isinstance(v, str) else None",
          "    if m is None:",
          "        return v",
          "    body = m.group(1).strip()",
          "    if m.group(2).upper() != negative:",
          "        return body",
          "    return body[1:] if body.startswith(\"-\") else \"-\" + body",
          assign(`${column}.map_elements(lambda v: _sign_suffix(v, ${py(op.negative)}), return_dtype=pl.Utf8)`, name),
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
          assign(`${column}.map_elements(lambda v: _keep_number(v, ${py(op.locale === "comma" ? "," : ".")}), return_dtype=pl.Utf8)`, name),
        ].join("\n");
      case "keepText":
        return [
          "import re",
          "def _keep_text(v):",
          "    v = re.sub(r\"[^\\w'\\u2019\\-\\s]|[\\d_]\", \" \", v)",
          "    v = re.sub(r\"(^|[^\\w])['\\u2019-]+|['\\u2019-]+(?=$|[^\\w])\", r\"\\1\", v)",
          "    return re.sub(r\"\\s+\", \" \", v).strip() or None",
          assign(`${column}.map_elements(_keep_text, return_dtype=pl.Utf8)`, name),
        ].join("\n");
      case "escapeFormulas": {
        const text = `${column}.cast(pl.Utf8, strict=False)`;
        return [
          `df = df.with_columns(`,
          `    pl.when(`,
          `        ${text}.str.contains(r"^[=@\\t\\r]")`,
          `        | (`,
          `            ${text}.str.contains(r"^[+-]")`,
          `            & (${text}.str.len_chars() > 1)`,
          `            & ~${text}.str.contains(r"^[+-][0-9.,\\s]+$")`,
          `        )`,
          `    )`,
          `    .then("'" + ${text})`,
          `    .otherwise(${column})`,
          `    .alias(${py(name)})`,
          `)`,
        ].join("\n");
      }
      case "setCells":
        return op.edits
          .map((e) => assign(`pl.when(pl.int_range(pl.len()) == ${e.row}).then(pl.lit(${e.to === "" ? "None" : py(e.to)})).otherwise(${column})`, name) + `  # was ${py(e.from)}`)
          .join("\n");
      case "recode":
        return [
          `_tf_recode = {${op.pairs.map(([from, to]) => `${py(from)}: ${py(to)}`).join(", ")}}`,
          assign(
            `${column}.map_elements(lambda v: _tf_recode.get(v.strip(), v) if v is not None else v, return_dtype=pl.Utf8)`,
            name,
          ),
        ].join("\n");
      case "mask":
        entries[entries.length - 1] = {
          ...entries[entries.length - 1],
          status: "manual_step_required",
          note: "TurboFuzz also leaves missing-value markers (N/A, null) unmasked; the generated function only skips blanks",
        };
        return [
          "def _tf_mask(v, first, last):",
          "    if v is None or v.strip() == \"\":",
          "        return v",
          "    s = v.strip()",
          "    at = s.rfind(\"@\")",
          "    if at > 0:",
          "        return s[:max(1, first)] + \"***\" + s[at:]",
          "    if len(s) <= first + last:",
          "        return \"*\" * len(s)",
          "    return s[:first] + \"*\" * min(8, max(3, len(s) - first - last)) + (s[-last:] if last > 0 else \"\")",
          assign(
            `${column}.map_elements(lambda v: _tf_mask(v, ${op.keepFirst}, ${op.keepLast}), return_dtype=pl.Utf8)`,
            name,
          ),
        ].join("\n");
      case "hash":
        entries[entries.length - 1] = {
          ...entries[entries.length - 1],
          status: "manual_step_required",
          note: "TurboFuzz also leaves missing-value markers (N/A, null) unhashed; the generated code only skips blanks",
        };
        return [
          "import hashlib",
          assign(
            `${column}.map_elements(lambda v: hashlib.sha256((${py(op.salt)} + "\\x00" + v.strip()).encode("utf-8")).hexdigest()[:16] if v is not None and v.strip() != "" else v, return_dtype=pl.Utf8)`,
            name,
          ),
        ].join("\n");
      case "fixMojibake":
        // The same two steps as the app; a cell that cannot be taken back exactly stays as it is.
        return [
          "def _tf_fix_mojibake(v):",
          "    if v is None:",
          "        return v",
          "    try:",
          '        return v.encode("cp1252").decode("utf-8")',
          "    except (UnicodeEncodeError, UnicodeDecodeError):",
          "        return v",
          assign(`${column}.map_elements(_tf_fix_mojibake, return_dtype=pl.Utf8)`, name),
        ].join("\n");
      case "numberToDate": {
        // Same ranges as the app; a value outside them stays as it was.
        const text = `${column}.cast(pl.Utf8).str.strip_chars()`;
        const whole = `${text}.cast(pl.Int64, strict=False)`;
        const ranges = {
          excelSerial: { ok: `${text}.str.len_chars().is_between(5, 5) & ${whole}.is_between(20000, 80000)`, to: `(pl.date(1899, 12, 30) + pl.duration(days=${whole})).dt.strftime("%Y-%m-%d")` },
          epochSeconds: { ok: `${text}.str.len_chars().eq(10) & ${whole}.is_between(946684800, 4102444800)`, to: stampText(`pl.from_epoch(${whole}, time_unit="s")`, "toDateTime") },
          epochMillis: { ok: `${text}.str.len_chars().eq(13) & ${whole}.is_between(946684800000, 4102444800000)`, to: stampText(`pl.from_epoch(${whole}, time_unit="ms")`, "toDateTime") },
          yyyymmdd: { ok: `${text}.str.len_chars().eq(8) & ${text}.str.to_date("%Y%m%d", strict=False).dt.year().is_between(1900, 2100)`, to: `${text}.str.to_date("%Y%m%d", strict=False).dt.strftime("%Y-%m-%d")` },
        }[op.format];
        return assign(`pl.when(${ranges.ok}).then(${ranges.to}).otherwise(${column}.cast(pl.Utf8))`, name);
      }
      case "toDate":
      case "toDateTime": {
        // A column can mix layouts, and one format would null the rest.
        const reader = dateReader(name, op.order);
        if (reader.review !== null) entries[entries.length - 1] = { ...entries[entries.length - 1], status: "manual_step_required", note: reader.review };
        return [...reader.setup, keepUnreadable(stampText(reader.expr, op.kind), column, name)].join("\n");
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

function polarsNullLines(
  nulls: NonNullable<RecipeInput["nulls"]>,
  entries: SupportEntry[],
): string[] {
  const lines: string[] = [];
  for (const { name, extra, keep } of nulls) {
    if (extra.length > 0) {
      // Matched as text and, for a numeric code, by value: the reader may have typed the column as numbers.
      const numbers = numericTokens(extra).map((token) => (token.includes(".") ? token : `${token}.0`));
      const byValue = numbers.length === 0 ? "" : ` | ${col(name)}.cast(pl.Float64, strict=False).is_in([${numbers.join(", ")}])`;
      lines.push(
        `df = df.with_columns(pl.when(${col(name)}.cast(pl.Utf8).str.strip_chars().is_in([${extra.map((token) => py(token)).join(", ")}])${byValue}).then(None).otherwise(${col(name)}).alias(${py(name)}))`,
      );
      entries.push({
        label: `nulls: treat ${extra.map((token) => `“${token}”`).join(", ")} as missing in “${name}”`,
        status: "supported",
      });
    }
    for (const token of keep) {
      lines.push(
        `# “${name}”: “${token}” stays a value — read with null_values=[] and list the real missing tokens for this column`,
      );
      entries.push({
        label: `nulls: keep “${token}” as a value in “${name}”`,
        status: "manual_step_required",
        note: "the default reader maps it to null before the value can be recovered; adjust the reader",
      });
    }
  }
  return lines;
}

function polarsTypeLines(
  types: NonNullable<RecipeInput["types"]>,
  entries: SupportEntry[],
  dateOrders: RecipeInput["dateOrders"],
): string[] {
  const lines: string[] = [];
  for (const { name, type } of types) {
    const column = col(name);
    switch (type) {
      case "integer":
        lines.push(assign(`${column}.cast(pl.Int64, strict=False)`, name));
        entries.push({ label: `type: ${name} → integer`, status: "supported" });
        break;
      case "number":
        lines.push(assign(`${column}.cast(pl.Float64, strict=False)`, name));
        entries.push({ label: `type: ${name} → number`, status: "supported" });
        break;
      case "date":
      {
        const reader = dateReader(name, dateOrders?.[name] ?? "dmy");
        lines.push(...reader.setup, assign(`${reader.expr}.dt.replace_time_zone(None).dt.date()`, name));
        entries.push(typeDateEntry(name, "date", dateOrders?.[name], reader.review));
        break;
      }
      case "datetime":
      {
        const reader = dateReader(name, dateOrders?.[name] ?? "dmy");
        lines.push(...reader.setup, assign(`${reader.expr}.dt.replace_time_zone(None)`, name));
        entries.push(typeDateEntry(name, "datetime", dateOrders?.[name], reader.review));
        break;
      }
      case "time":
        lines.push(assign(`${column}.str.to_time(strict=False)`, name));
        entries.push({ label: `type: ${name} → time`, status: "supported" });
        break;
      case "duration":
        lines.push(assign(`${column}.str.to_duration(strict=False)`, name));
        entries.push({
          label: `type: ${name} → duration`,
          status: "supported_with_warning",
          note: "ISO 8601 and humantime durations parse; verify app-style spellings",
        });
        break;
      case "category":
        lines.push(assign(`${column}.cast(pl.Categorical)`, name));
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
        lines.push(`# “${name}” stays text; read the column with schema_overrides={${py(name)}: pl.Utf8}`);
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

function polarsMeasureExpression(measure: MeasureSpec, names: readonly string[]): string | null {
  const source = measure.column === null ? null : names[measure.column];
  if (measure.column !== null && source === undefined) return null;
  if (measure.agg === "count") {
    return source === undefined || source === null ? "pl.len()" : `${col(source)}.count()`;
  }
  if (source === undefined || source === null) return null;
  if (measure.agg === "mode") return `${col(source)}.mode().first()`;
  const percentile = /^p(\d+(?:\.\d+)?)$/.exec(measure.agg);
  if (percentile !== null) return `${col(source)}.quantile(${Number(percentile[1]) / 100})`;
  const method = POLARS_AGG[measure.agg];
  return method === undefined ? null : `${col(source)}.${method}()`;
}

function polarsTermExpression(term: ExprTerm, names: readonly string[]): string | null {
  const source = term.column === null ? null : names[term.column];
  if (term.column !== null && source === undefined) return null;
  if (term.agg === "count") {
    return source === undefined || source === null ? "pl.len()" : `${col(source)}.count()`;
  }
  if (source === undefined || source === null) return null;
  if (term.agg === "mode") return `${col(source)}.mode().first()`;
  const percentile = /^p(\d+(?:\.\d+)?)$/.exec(term.agg);
  if (percentile !== null) return `${col(source)}.quantile(${Number(percentile[1]) / 100})`;
  const method = POLARS_AGG[term.agg];
  return method === undefined ? null : `${col(source)}.${method}()`;
}

/** Rewrites `sum(amount)` inside an expression to a reference of the agg column. */
function translateExpressionPolars(expr: string, names: readonly string[]): string | null {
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
      if (arg === "*" || arg === "") return col("count(*)");
      const index = names.indexOf(arg);
      if (index < 0) {
        failed = true;
        return match;
      }
      return col(`${name}(${names[index]})`);
    },
  );
  return failed ? null : translated;
}

function measureKey(measure: MeasureSpec, names: readonly string[]): string {
  if (measure.agg === "expr") return measure.expr ?? "expr";
  const source = measure.column === null ? null : names[measure.column];
  return source === undefined || source === null ? "count(*)" : `${measure.agg}(${source})`;
}

/** Polars equivalents of viewPandasLines for aggregate transforms. */
const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW_ABBR = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Polars text for a bucket start, the way the app writes it (2024-03, 2024 Q1, 2024-03-05 14:00). */
function timeKeyLabel(key: string, grain: string): string {
  switch (grain) {
    case "second": return `${key}.dt.strftime("%Y-%m-%d %H:%M:%S")`;
    case "minute": return `${key}.dt.strftime("%Y-%m-%d %H:%M")`;
    case "hour": return `${key}.dt.strftime("%Y-%m-%d %H:00")`;
    case "month": return `${key}.dt.strftime("%Y-%m")`;
    case "quarter": return `pl.format("{} Q{}", ${key}.dt.year(), ${key}.dt.quarter())`;
    case "year": return `${key}.dt.strftime("%Y")`;
    default: return `${key}.dt.strftime("%Y-%m-%d")`;
  }
}

/** Polars text for a date part, the way the app writes it (Jan, Q1, Mon, 07, W05). */
function datePartKeyLabel(key: string, part: string): string {
  const mapped = (values: readonly string[], offset: number): string =>
    `${key}.replace_strict({${values.map((value, index) => `${index + offset}: ${py(value)}`).join(", ")}}, return_dtype=pl.Utf8)`;
  switch (part) {
    case "month": return mapped(MONTH_ABBR, 1);
    case "dow": return mapped(DOW_ABBR, 0);
    case "quarter": return `pl.format("Q{}", ${key})`;
    case "week": return `pl.format("W{}", ${key}.cast(pl.Utf8).str.zfill(2))`;
    default: return `${key}.cast(pl.Utf8).str.zfill(2)`;
  }
}

function polarsAggregateLines(
  dimensions: readonly DimensionSpec[],
  measures: readonly MeasureSpec[],
  names: readonly string[],
  fill: "none" | "zero" | "carry",
  entries: SupportEntry[],
  dateOrders: RecipeInput["dateOrders"],
): string[] {
  const lines: string[] = [];
  const pre: string[] = [];

  if (fill !== "none") {
    lines.push(
      `# empty periods: ${fill === "carry" ? "carried forward" : "filled with zero"} — join the group axis to a complete calendar before the post steps`,
    );
    entries.push({
      label: `aggregate: fill empty periods (${fill === "carry" ? "carry forward" : "zero"})`,
      status: "manual_step_required",
      note: "the group axis is not completed in the generated code",
    });
  }

  const groupKeys: string[] = [];
  // Date buckets, date parts and cohorts are grouped on a temp key, then written as the app
  // labels them and given the app's column name.
  const keyFinish: string[] = [];
  const finishKey = (temp: string, name: string, by: DimensionSpec["by"], label: string | null): void => {
    if (label !== null) keyFinish.push(`df = df.with_columns(${label}.alias(${py(temp)}))`);
    keyFinish.push(`df = df.rename({${py(temp)}: ${py(dimensionTitle(name, by, names))}})`);
  };
  const groupExprs = dimensions.map((spec, index) => {
    const name = names[spec.column] ?? `Column ${spec.column + 1}`;
    const by = spec.by;
    if (typeof by === "object" && "time" in by) {
      const temp = `_group${index}`;
      if (by.fiscalStartMonth !== undefined && by.fiscalStartMonth !== 1) {
        lines.push(`# fiscal year starts in month ${by.fiscalStartMonth}: re-label Y/Q buckets after the group_by`);
        entries.push({
          label: `aggregate: fiscal year starts month ${by.fiscalStartMonth}`,
          status: "supported_with_warning",
          note: "calendar Y/Q labels need re-labelling for the fiscal calendar",
        });
      }
      if (by.tz !== undefined && by.tz.trim() !== "") {
        lines.push(
          `# timezone ${by.tz}: convert timestamps before truncating, e.g. ${col(name)}.str.to_datetime(strict=False).dt.convert_time_zone(${py(by.tz)})`,
        );
        entries.push({
          label: `aggregate: timezone ${by.tz}`,
          status: "supported_with_warning",
          note: "convert the timestamp column to the zone before the group_by",
        });
      }
      if (by.time === "week" && by.weekStart === 0) {
        entries.push({
          label: "aggregate: weeks start Sunday",
          status: "supported_with_warning",
          note: "Polars weeks start Monday; shift the bucket labels",
        });
      }
      const width = by.every !== undefined && Number.isFinite(by.every) && by.every >= 2 ? Math.floor(by.every) : 1;
      const interval = (GRAIN_INTERVAL[by.time] ?? "1d").replace(/^1/, String(width));
      const reader = dateReader(name, dateOrders?.[name] ?? "dmy");
      lines.push(...reader.setup);
      groupKeys.push(temp);
      finishKey(temp, name, by, timeKeyLabel(col(temp), by.time));
      return `${reader.expr}.dt.replace_time_zone(None).dt.truncate(${py(interval)}).alias(${py(temp)})`;
    }
    if (typeof by === "object" && ("cohort" in by || "since" in by)) {
      const spec2 = "cohort" in by ? by.cohort : by.since;
      const entity = names[spec2.entity] ?? `Column ${spec2.entity + 1}`;
      const temp = `_group${index}`;
      const reader = dateReader(name, dateOrders?.[name] ?? "dmy");
      lines.push(...reader.setup);
      const stamp = `${reader.expr}.dt.replace_time_zone(None)`;
      const first = `${stamp}.min().over(${col(entity)})`;
      groupKeys.push(temp);
      if ("cohort" in by) {
        finishKey(temp, name, by, timeKeyLabel(col(temp), spec2.grain));
        return `${first}.dt.truncate(${py(GRAIN_INTERVAL[spec2.grain] ?? "1mo")}).alias(${py(temp)})`;
      }
      if (spec2.grain === "month") {
        finishKey(temp, name, by, `pl.format("P{}", ${col(temp)})`);
        return `((${stamp}.dt.year() - ${first}.dt.year()) * 12 + (${stamp}.dt.month() - ${first}.dt.month())).alias(${py(temp)})`;
      }
      entries.push({
        label: `aggregate: periods since first ${entity} (${spec2.grain})`,
        status: "manual_step_required",
        note: "only month offsets are generated; compute the period difference for this grain",
      });
      lines.push(`# periods since first ${entity} at ${spec2.grain} grain: subtract the period indices explicitly`);
      return `${first}.dt.truncate(${py(GRAIN_INTERVAL[spec2.grain] ?? "1mo")}).alias(${py(temp)})`;
    }
    if (typeof by === "object" && "datePart" in by) {
      const temp = `_group${index}`;
      const reader = dateReader(name, dateOrders?.[name] ?? "dmy");
      lines.push(...reader.setup);
      const base = `${reader.expr}.dt.replace_time_zone(None).dt`;
      const accessor =
        by.datePart === "dow"
          ? "weekday() - 1"
          : by.datePart === "hour" || by.datePart === "minute" || by.datePart === "second" || by.datePart === "quarter" || by.datePart === "month"
            ? `${by.datePart}()`
            : by.datePart === "dom"
              ? "day()"
              : "week()";
      groupKeys.push(temp);
      finishKey(temp, name, by, datePartKeyLabel(col(temp), by.datePart));
      return `${base}.${accessor}.alias(${py(temp)})`;
    }
    if (typeof by === "object" && "bin" in by) {
      const temp = `_group${index}`;
      if ("edges" in by.bin) {
        lines.push(`${col(name)}.cut([${by.bin.edges.join(", ")}]).alias(${py(temp)})`);
      } else if ("width" in by.bin) {
        lines.push(
          `_edges${index} = [df[${py(name)}].min() + i * ${by.bin.width} for i in range(int((df[${py(name)}].max() - df[${py(name)}].min()) / ${by.bin.width}) + 2)]`,
        );
        lines.push(`${col(name)}.cut(_edges${index}).alias(${py(temp)})`);
        entries.push({
          label: `aggregate: equal-width bins of ${by.bin.width}`,
          status: "supported_with_warning",
          note: "bin edges derive from the data minimum; fixed data required",
        });
      } else {
        lines.push(`${col(name)}.qcut(${by.bin.n}).alias(${py(temp)})`);
        entries.push({
          label: `aggregate: quantile bins (${by.bin.n})`,
          status: "supported_with_warning",
          note: "duplicate edges raise in Polars; allow_duplicates may be needed on tied data",
        });
      }
      groupKeys.push(temp);
      return temp;
    }
    groupKeys.push(name);
    return col(name);
  });

  const weighted: { helper: string; weightHelper: string | null; key: string }[] = [];
  const aggs: string[] = [];
  const emitted = new Set<string>();
  measures.forEach((measure, index) => {
    const key = measureKey(measure, names);
    if (emitted.has(key)) return;
    emitted.add(key);
    if (measure.agg === "expr" && measure.expr !== undefined) {
      const compiled = compileExpression(measure.expr, names);
      if (compiled.ok) {
        for (const term of compiled.compiled.terms) {
          const termKey = term.column === null ? "count(*)" : `${term.agg}(${names[term.column]})`;
          if (emitted.has(termKey)) continue;
          emitted.add(termKey);
          const expression = polarsTermExpression(term, names);
          if (expression !== null) aggs.push(`${expression}.alias(${py(termKey)})`);
        }
      } else {
        lines.push(`# expression could not be translated: ${measure.expr}`);
        entries.push({
          label: `aggregate: expression ${measure.expr}`,
          status: "manual_step_required",
          note: "the expression references something the generator cannot name",
        });
      }
      return;
    }

    const where = measure.where;
    const source = measure.column === null ? null : names[measure.column];
    if (where !== undefined) {
      const whereName = names[where.column];
      let mask: string | null = null;
      if (whereName !== undefined) {
        if (where.isNull === true) mask = `${col(whereName)}.is_null()`;
        else if (where.values !== undefined) {
          mask = `${col(whereName)}.is_in([${where.values.map((value) => py(value)).join(", ")}])`;
        } else {
          const numeric = `${col(whereName)}.cast(pl.Float64, strict=False)`;
          const parts: string[] = [];
          if (where.min !== undefined) parts.push(`${numeric} >= ${where.min}`);
          if (where.max !== undefined) parts.push(`${numeric} <= ${where.max}`);
          mask = parts.length === 0 ? "True" : parts.join(" & ");
        }
      }
      if (mask !== null && measure.agg === "count" && measure.column === null) {
        aggs.push(`pl.when(${mask}).then(1).otherwise(0).sum().alias(${py(key)})`);
        return;
      }
      if (mask !== null && (measure.agg === "sum" || measure.agg === "mean") && source !== undefined && source !== null) {
        aggs.push(`pl.when(${mask}).then(${col(source)}).otherwise(None).${measure.agg}().alias(${py(key)})`);
        return;
      }
      lines.push(`# “only where” for this measure is not translated: ${key}`);
      entries.push({
        label: `aggregate: “only where” on ${key}`,
        status: "manual_step_required",
        note: "this condition shape has no generated mask; apply it manually",
      });
      return;
    }

    const weightName = measure.weight === undefined ? undefined : names[measure.weight];
    if (
      measure.weight !== undefined &&
      source !== undefined &&
      source !== null &&
      weightName !== undefined &&
      (measure.agg === "sum" || measure.agg === "mean")
    ) {
      const helper = `_agg_${index}`;
      const helperExpr = `(${col(source)}.cast(pl.Float64, strict=False) * ${col(weightName)}.cast(pl.Float64, strict=False))`;
      pre.push(`df = df.with_columns(${helperExpr}.alias(${py(`_wx_${index}`)}))`);
      if (measure.agg === "mean") {
        const weightHelper = `_aggw_${index}`;
        aggs.push(`${col(`_wx_${index}`)}.sum().alias(${py(helper)})`);
        aggs.push(`${col(weightName)}.cast(pl.Float64, strict=False).sum().alias(${py(weightHelper)})`);
        weighted.push({ helper, weightHelper, key });
      } else {
        aggs.push(`${col(`_wx_${index}`)}.sum().alias(${py(helper)})`);
        weighted.push({ helper, weightHelper: null, key });
      }
      return;
    }

    const expression = polarsMeasureExpression(measure, names);
    if (expression === null) {
      lines.push(`# measure skipped in the script: ${key}`);
      entries.push({
        label: `aggregate: ${key}`,
        status: "manual_step_required",
        note: "a referenced column is gone from the tracked schema",
      });
      return;
    }
    aggs.push(`${expression}.alias(${py(key)})`);
  });

  lines.push(...pre);
  lines.push(`df = df.group_by([${groupExprs.join(", ")}]).agg([`);
  lines.push(...aggs.map((agg) => `    ${agg},`));
  lines.push(`])`);
  if (groupKeys.length > 0) {
    // Polars group_by keeps encounter order; sort to match the app's ascending
    // group order (pandas groupby sorts by keys by default).
    lines.push(`df = df.sort(${py(groupKeys[0])})`);
  }
  lines.push(...keyFinish);

  for (const measure of measures) {
    if (measure.agg !== "expr" || measure.expr === undefined) continue;
    const translated = translateExpressionPolars(measure.expr, names);
    if (translated !== null) {
      lines.push(`df = df.with_columns(${translated}.alias(${py(measure.expr)}))`);
    }
  }

  let droppedHelpers = weighted.flatMap((entry) =>
    entry.weightHelper === null ? [entry.helper, entry.key] : [entry.helper, entry.weightHelper, entry.key],
  );
  for (const entry of weighted) {
    const left = entry.weightHelper === null ? col(entry.helper) : `${col(entry.helper)} / ${col(entry.weightHelper)}`;
    lines.push(`df = df.with_columns((${left}).alias(${py(entry.key)}))`);
  }
  droppedHelpers = [...new Set(droppedHelpers)].filter((name) => !names.includes(name));
  if (droppedHelpers.length > 0) {
    lines.push(`df = df.drop([${droppedHelpers.map((name) => py(name)).join(", ")}])`);
  }

  measures.forEach((measure) => {
    for (const post of measure.post ?? []) {
      const key = measureKey(measure, names);
      entries.push({
        label: `aggregate: ${post.op} on ${key}`,
        status: "manual_step_required",
        note: "post-aggregation window ops stay comments; apply them after the group_by",
      });
      const column = col(key);
      switch (post.op) {
        case "cumulative":
          lines.push(`# post-aggregation: ${key} = cum_sum(${column})`);
          break;
        case "rolling": {
          // As the app: a sum waits for a full window, the other statistics start from the first period.
          const stat = post.stat ?? "mean";
          const minPeriods = stat === "sum" ? "" : ", min_samples=1";
          lines.push(`# post-aggregation: ${key} = ${column}.rolling_${stat}(window_size=${post.window}${minPeriods})`);
          break;
        }
        case "diff":
          lines.push(`# post-aggregation: ${key} = ${column}.diff(${post.lag ?? 1})`);
          break;
        case "pctChange":
          lines.push(`# post-aggregation: ${key} = ${column}.pct_change(${post.lag ?? 1})`);
          break;
        case "pctTotal":
          lines.push(`# post-aggregation: ${key} = ${column} / ${column}.sum()`);
          break;
        case "rank":
          lines.push(`# post-aggregation: ${key} = rank(descending=True)`);
          break;
        case "yoy":
          lines.push(`# post-aggregation: ${key} = pct_change over 12 periods — align on the same period last year`);
          break;
      }
    }
  });
  return lines;
}

function polarsTransformLines(
  transforms: readonly TransformOp[],
  schema: RecipeInput["schema"],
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
        const keep = op.keep === "none" ? "None" : py(op.keep);
        // Smart Deduplicate compares every column but the ignored ids.
        const ignored = new Set(op.ignore ?? []);
        const subset = ignored.size === 0 ? "" : `subset=[${names.filter((_, index) => !ignored.has(index)).map(py).join(", ")}], `;
        lines.push(`df = df.unique(${subset}keep=${keep}, maintain_order=True)`);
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
        lines.push(`df = df.drop(${py(dropped)})`);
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
        lines.push(assign(`${col(rounded)}.round(${op.decimals})`, rounded));
        if (op.decimals < 0) {
          entries.push({
            label: `round: ${rounded} to ${op.decimals} decimals`,
            status: "supported_with_warning",
            note: "negative rounding may be unsupported by Polars; verify",
          });
        }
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
        const header =
          measureName === null
            ? op.aggregate.charAt(0).toUpperCase() + op.aggregate.slice(1)
            : `${op.aggregate.charAt(0).toUpperCase() + op.aggregate.slice(1)}(${measureName})`;
        if (op.measure === null || op.aggregate === "count") {
          lines.push(`df = df.group_by(${py(dimensionName)}).agg(pl.len().alias(${py(header)}))`);
        } else {
          lines.push(
            `df = df.group_by(${py(dimensionName)}).agg(${col(measureName ?? "")}.${op.aggregate}().alias(${py(header)}))`,
          );
        }
        lines.push(`df = df.sort(${py(dimensionName)})`);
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
        const groupName = op.groupColumn === null ? undefined : names[op.groupColumn];
        const within = groupName === undefined ? "" : `.over(${py(groupName)})`;
        switch (op.strategy.kind) {
          case "constant":
            lines.push(assign(`${col(columnName)}.fill_null(${py(op.strategy.value)})`, columnName));
            break;
          case "mean":
          case "median":
            lines.push(
              assign(
                `${col(columnName)}.fill_null(${col(columnName)}.${op.strategy.kind}()${within})`,
                columnName,
              ),
            );
            break;
          case "mode":
            if (groupName !== undefined && op.groupOnly === true) {
              // A lookup fill: only rows whose group is known, from that group's most common value.
              lines.push(
                assign(
                  `pl.when(${col(groupName)}.is_not_null()).then(${col(columnName)}.fill_null(${col(columnName)}.mode().sort().first().over(${py(groupName)}))).otherwise(${col(columnName)})`,
                  columnName,
                ),
              );
              entries.push({
                label: `impute: ${columnName} from ${groupName} (lookup)`,
                status: "supported_with_warning",
                note: "Polars picks the smallest mode on ties; TurboFuzz picks the most frequent",
              });
            } else if (groupName !== undefined) {
              lines.push(
                assign(
                  `${col(columnName)}.fill_null(${col(columnName)}.mode().sort().first().over(${py(groupName)}))`,
                  columnName,
                ),
              );
              entries.push({
                label: `impute: mode of ${columnName} within ${groupName}`,
                status: "supported_with_warning",
                note: "Polars picks the smallest mode on ties; TurboFuzz picks the most frequent",
              });
            } else {
              lines.push(assign(`${col(columnName)}.fill_null(${col(columnName)}.mode().sort().first())`, columnName));
            }
            break;
          case "forward":
            lines.push(assign(`${col(columnName)}.forward_fill()`, columnName));
            break;
          case "backward":
            lines.push(assign(`${col(columnName)}.backward_fill()`, columnName));
            break;
        }
        break;
      }
      case "knn": {
        lines.push(
          `# KNN impute ${op.fill.map((index) => names[index]).join(", ")} from ${
            op.predictors.map((index) => names[index]).join(", ") || "no predictors"
          } (k=${op.k}) — no Polars builtin; use the same neighbour logic or scikit-learn`,
        );
        entries.push({
          label: `knn: impute ${op.fill.map((index) => names[index] ?? `column ${index + 1}`).join(", ")} (k=${op.k})`,
          status: "manual_step_required",
          note: "Polars has no KNNImputer; translate the neighbour logic explicitly",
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
        lines.push(
          `df = df.unpivot(index=[${ids}], on=[${values}], variable_name=${py(op.varName.trim() || "variable")}, value_name=${py(op.valueName.trim() || "value")})`,
        );
        if (op.dropEmpty === true) lines.push(`df = df.drop_nulls(${py(op.valueName.trim() || "value")})`);
        if (op.strip !== undefined && op.strip.text !== "") {
          const variable = py(op.varName.trim() || "variable");
          lines.push(`df = df.with_columns(pl.col(${variable}).str.replace_all(${py(op.strip.text)}, "", literal=${op.strip.regex ? "False" : "True"}).str.strip_chars())`);
        }
        break;
      }
      case "spread": {
        const ids = op.index.filter((index) => index !== op.key && index !== op.value && names[index] !== undefined).map((index) => py(names[index])).join(", ");
        const aggregate = op.aggregate === "count" ? "len" : op.aggregate;
        lines.push(
          `df = df.pivot(on=${py(names[op.key] ?? "")}, index=[${ids}], values=${py(names[op.value] ?? "")}, aggregate_function=${py(aggregate)})`,
        );
        break;
      }
      case "aggregate": {
        lines.push(...polarsAggregateLines(op.dimensions, op.measures, names, op.fill ?? "none", entries, dateOrders));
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
        if (op.outside === "limit") {
          lines.push(
            assign(
              `${col(columnName)}.clip(${op.min ?? "None"}, ${op.max ?? "None"})`,
              columnName,
            ),
          );
        } else {
          const outside = [
            ...(op.min === null ? [] : [`(${col(columnName)} < ${op.min})`]),
            ...(op.max === null ? [] : [`(${col(columnName)} > ${op.max})`]),
          ].join(" | ");
          lines.push(
            assign(
              `pl.when(${outside === "" ? "pl.lit(False)" : outside}).then(None).otherwise(${col(columnName)})`,
              columnName,
            ),
          );
        }
        break;
      }
      case "lookup": {
        const script = lookupScriptLines(op, names, "polars");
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
        const q = op.percent / 100;
        lines.push(
          assign(
            `${col(columnName)}.clip(${col(columnName)}.quantile(${q}), ${col(columnName)}.quantile(${1 - q}))`,
            columnName,
          ),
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
        lines.push(`# new column ${JSON.stringify(name)} = ${op.formula.replace(/\n/g, " ")}`, `def ${fn}(r, i, W):`, `    return ${code.expr}`, `df = df.insert_column(${at}, pl.Series(${py(name)}, _derive(df.iter_rows(named=True), ${fn}, ${py(code.type)}, ${code.windows}), dtype=pl.Utf8))`);
        entries.push({ label: `derive: ${name}`, status: "supported" });
        break;
      }
      case "cluster":
        lines.push(...clusterScriptLines(op, names, clusterOutputNames(op, names), "polars"));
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
        const fields: { role: string; expr: string }[] = [];
        const prep: string[] = [];
        let usesDay = false;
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
          switch (part.role) {
            case "auto":
              prep.push(`# ${partName}: role auto-detected by TurboFuzz`);
              entries.push({
                label: `combineDate: auto role for ${partName}`,
                status: "manual_step_required",
                note: "re-run auto-detection or state the role explicitly",
              });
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
              prep.push(`# ${partName}: UTC offset column — adjust the time zone after combining`);
              entries.push({
                label: `combineDate: UTC offset column ${partName}`,
                status: "manual_step_required",
                note: "apply the offset with the time-zone argument after combining",
              });
              break;
            case "year":
            case "month":
            case "day":
            case "hour":
            case "minute":
            case "second":
              if (part.role === "day") usesDay = true;
              fields.push({
                role: part.role,
                expr: `${col(partName)}.cast(pl.Int32, strict=False)`,
              });
              break;
            case "millisecond":
              fields.push({
                role: "microsecond",
                expr: `${col(partName)}.cast(pl.Int32, strict=False) * 1000`,
              });
              break;
            case "epoch":
              fields.push({
                role: "__epoch",
                expr: `pl.from_epoch(${col(partName)}.cast(pl.Int64, strict=False), time_unit="s")`,
              });
              break;
            case "date":
            case "datetime": {
              const reader = dateReader(partName, op.order === "auto" ? dateOrders?.[partName] ?? "dmy" : op.order);
              prep.push(...reader.setup);
              fields.push({
                role: "__stamp",
                expr: `${reader.expr}.dt.replace_time_zone(None)`,
              });
              break;
            }
            case "time":
              prep.push(`# ${partName}: time-only column — split into hour/minute/second before combining`);
              entries.push({
                label: `combineDate: time column ${partName}`,
                status: "manual_step_required",
                note: "extract hour/minute/second with dt accessors before combining",
              });
              break;
          }
        });
        const hasStamp = fields.some((field) => field.role === "__stamp" || field.role === "__epoch");
        const hasParts =
          fields.some((field) => field.role === "year") &&
          fields.some((field) => field.role === "month");
        lines.push(...prep);
        const outputName = op.outputName.trim() || (op.output === "date" ? "date" : "datetime");
        if (!hasStamp && !hasParts) {
          lines.push(
            `# combineDate output ${py(outputName)}: needs year and month parts (or a full timestamp part) — build it explicitly`,
          );
          entries.push({
            label: `combineDate: output ${outputName}`,
            status: "manual_step_required",
            note: "year and month parts (or a full timestamp role) are required",
          });
          break;
        }
        const stamp = fields.find((field) => field.role === "__stamp" || field.role === "__epoch");
        let expression: string;
        if (stamp !== undefined) {
          expression = stamp.expr;
        } else {
          const args: string[] = [
            `year=${(fields.find((field) => field.role === "year") as { expr: string }).expr}`,
            `month=${(fields.find((field) => field.role === "month") as { expr: string }).expr}`,
          ];
          args.push(
            usesDay
              ? `day=${(fields.find((field) => field.role === "day") as { expr: string }).expr}`
              : "day=1",
          );
          for (const role of ["hour", "minute", "second", "microsecond"]) {
            const field = fields.find((entry) => entry.role === role);
            if (field !== undefined) args.push(`${role}=${field.expr}`);
          }
          const zone =
            op.timeZone.trim() !== "" && op.timeZone.trim().toLowerCase() !== "naive"
              ? `, time_zone=${py(op.timeZone.trim())}`
              : "";
          expression = `pl.datetime(${args.join(", ")}${zone})`;
        }
        if (op.output === "date") {
          lines.push(assign(`${expression}.dt.date()`, outputName));
        } else {
          lines.push(assign(expression, outputName));
          if (op.timeZone.trim() !== "" && op.timeZone.trim().toLowerCase() !== "naive") {
            entries.push({
              label: `combineDate: timezone ${op.timeZone.trim()}`,
              status: "supported_with_warning",
              note: "source offsets in the data win over the time-zone argument",
            });
          }
        }
        if (op.dropParts) {
          const droppedParts = [...new Set(op.parts.map((part) => names[part.column]))].filter(
            (partName): partName is string => partName !== undefined && partName !== outputName,
          );
          if (droppedParts.length > 0) {
            lines.push(`df = df.drop([${droppedParts.map((partName) => py(partName)).join(", ")}])`);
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
        if (op.regex) {
          lines.push(`# regex explode: split ${col(sourceName)} on ${py(op.pattern)} with a regex-aware step, then .explode(${py(sourceName)})`);
          entries.push({
            label: `explodeColumn: ${sourceName} (regex)`,
            status: "manual_step_required",
            note: "Polars str.split is literal; split on the pattern explicitly before exploding",
          });
          break;
        }
        lines.push(`df = df.with_columns(${col(sourceName)}.str.split(${py(op.pattern)})).explode(${py(sourceName)})`);
        if (op.trim) lines.push(`df = df.with_columns(${col(sourceName)}.str.strip_chars())`);
        if (op.dropEmpty) lines.push(`df = df.filter((${col(sourceName)} != "") | ${col(sourceName)}.is_null())`);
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
        const prefix = op.prefix.trim() === "" ? sourceName : op.prefix.trim();
        const groups = op.regex ? captureGroupCount(op.pattern) : 0;
        if (op.regex && groups > 0) {
          lines.push(`_split = [`);
          for (let i = 1; i <= groups; i++) {
            lines.push(
              `    ${col(sourceName)}.str.extract(r${py(op.pattern)}, group_index=${i}).alias(f${py(`${prefix}_{i}`)}),`,
            );
          }
          lines.push(`]`);
          lines.push(`df = df.with_columns(_split)`);
          entries.push({
            label: `splitColumn: ${sourceName} (regex, ${groups} group${groups === 1 ? "" : "s"})`,
            status: "supported_with_warning",
            note: "new columns are appended at the end of the frame",
          });
        } else if (!op.regex) {
          lines.push(`_split = ${col(sourceName)}.str.split(${py(op.pattern)})`);
          lines.push(
            `_split_width = int(df[${py(sourceName)}].str.split(${py(op.pattern)}).list.len().max() or 0)`,
          );
          lines.push(`_split_fields = [f${py(`${prefix}_{i + 1}`)} for i in range(_split_width)]`);
          lines.push(
            `df = df.with_columns(_split.list.to_struct(fields=_split_fields).alias("_split"))`,
          );
          lines.push(`df = df.unnest("_split")`);
          entries.push({
            label: `splitColumn: ${sourceName}`,
            status: "supported_with_warning",
            note: "new columns are appended at the end of the frame",
          });
        } else {
          lines.push(
            `# regex split without capture groups: use ${col(sourceName)}.str.split(...) per match or extract groups`,
          );
          entries.push({
            label: `splitColumn: ${sourceName} (regex, no groups)`,
            status: "manual_step_required",
            note: "switch to capture groups or split explicitly",
          });
        }
        if (op.dropOriginal) {
          lines.push(`df = df.drop(${py(sourceName)})`);
        }
        if (op.dropEmpty) {
          lines.push(
            "# drop-empty parts are packed per row in TurboFuzz; Polars keeps the split positions",
          );
          entries.push({
            label: `splitColumn: ${sourceName} (drop empty parts)`,
            status: "manual_step_required",
            note: "per-row packing has no direct Polars equivalent; positions are preserved here",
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

/**
 * Generates an idiomatic Polars script from the applied steps, plus the same
 * per-step support report the pandas generator produces. Native pl.Date /
 * pl.Datetime / pl.Time / pl.Duration are used; naive timestamps stay naive.
 */
/**
 * The app counts N/A, null, unknown, tbc, "-" and similar (any case, padded) as missing in every
 * column, and exports them as blanks. pl.read_csv only reads empty cells as null, so the text
 * columns are blanked here. Tokens the user chose to keep stay.
 */
function polarsMissingLines(nulls: NonNullable<RecipeInput["nulls"]>): string[] {
  const { tokens, keep } = missingTokenSetup(nulls);
  return [
    "",
    "# Missing values as TurboFuzz counts them (any case, padded with spaces)",
    `_tf_missing = ${tokens}`,
    `_tf_keep = ${keep}`,
    "df = df.with_columns([",
    "    pl.when(pl.col(c).str.strip_chars().str.to_lowercase().is_in(_tf_missing) & ~pl.col(c).is_in(_tf_keep.get(c, [])))",
    "    .then(None).otherwise(pl.col(c)).alias(c)",
    "    for c in df.columns if df.schema[c] == pl.Utf8",
    "])",
  ];
}

/** The reader call: text and identifier columns stay text (0800 does not become 800). */
function polarsReadLines(schema: RecipeInput["schema"], source?: RecipeSource): string[] {
  const text = readAsTextColumns(schema);
  const overrides = text.length === 0 ? [] : [`schema_overrides={${text.map((name) => `${py(name)}: pl.Utf8`).join(", ")}}`];
  const plan = readerPlan(source);
  // Polars types a column from its first 100 rows by default; one word further down then stops the
  // read. infer_schema_length=None types every column from all of its rows, as the importer does.
  if (plan === null) return [`df = pl.read_csv(${["\"input.csv\"", "infer_schema_length=None", ...overrides].join(", ")})`];
  const lines = [...plan.notes, ...plan.codecSetup];
  if (plan.skipRecords > 0) {
    lines.push(...SKIP_LINES_HELPER, `_tf_skip = _tf_skip_lines("input.csv", ${plan.skipRecords}, ${py(plan.sep)}, ${plan.codec})`);
  }
  // pl.read_csv reads UTF-8 only: other encodings are decoded here and handed over as UTF-8 bytes.
  let path = '"input.csv"';
  if (plan.transcode) {
    lines.push(
      "import io",
      "# Polars reads UTF-8 only: decode the file here and pass it on as UTF-8 bytes.",
      `_tf_raw = open("input.csv", "rb").read().decode(${plan.codec}, errors="replace")`,
    );
    path = 'io.BytesIO(_tf_raw.encode("utf-8"))';
  }
  const names = plan.names ?? (plan.fileHeader ? null : schema.map((entry) => entry.name));
  const args = [
    path,
    ...(plan.sep === "," ? [] : [`separator=${py(plan.sep)}`]),
    ...(plan.polarsEncoding === "utf8-lossy" ? ['encoding="utf8-lossy"'] : []),
    ...(plan.skipRecords > 0 ? ["skip_rows=_tf_skip"] : []),
    ...(plan.fileHeader ? [] : ["has_header=False"]),
    ...(names === null ? [] : [`new_columns=[${names.map((name) => py(name)).join(", ")}]`]),
    // Cells past the last column are dropped, as the importer does; a wider totals row cannot stop the read.
    "truncate_ragged_lines=True",
    // Every row types its column: a word past row 100 (or a "Total" label in the rows cut after the read) cannot stop the read.
    "infer_schema_length=None",
    ...overrides,
  ];
  return [...lines, `df = pl.read_csv(${args.join(", ")})`, ...afterReadLines(plan, "polars")];
}

export function polarsRecipeScript(input: RecipeInput): RecipeScript {
  const entries: SupportEntry[] = [];
  const body: string[] = [];

  for (const { name, ops } of input.cleans) {
    if (ops.length === 0) continue;
    body.push("", `# Clean: ${name}`);
    body.push(...polarsCleanLines(name, ops, entries));
  }

  const nulls = input.nulls ?? [];
  if (nulls.length > 0) {
    const lines = polarsNullLines(nulls, entries);
    if (lines.length > 0) {
      body.push("", "# Missing-value policy");
      body.push(...lines);
    }
  }

  const types = input.types ?? [];
  if (types.length > 0) {
    const lines = polarsTypeLines(types, entries, input.dateOrders);
    if (lines.length > 0) {
      body.push("", "# Logical types");
      body.push(...lines);
    }
  }

  const transforms = polarsTransformLines(input.transforms, input.schema, entries, input.dateOrders);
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

  body.push("", 'df.write_csv("cleaned.csv")');

  const header = [
    "# TurboFuzz Polars recipe — generated from the applied Recipe.",
    ...versionHeaderLines("polars"),
    ...(readerPlan(input.source) === null
      ? ["# Input: the app does not record the source file format; point the reader at your data."]
      : [
          "# Input: the reader below repeats how TurboFuzz read your file (delimiter, encoding, rows above the header,",
          "#   rows after the data). Point \"input.csv\" at your own file; a different export may need different options.",
        ]),
    "# Conventions: date → pl.Date; datetime → pl.Datetime (naive stays naive);",
    "#   time → pl.Time; duration → pl.Duration; unparseable values → null (strict=False).",
    ...supportHeaderLines(entries),
  ];
  const setup = [
    ...(body.some((line) => /\bunicodedata\./.test(line)) ? ["import unicodedata", ""] : []),
    "import polars as pl",
    "",
    readerPlan(input.source) === null
      ? "# Input: replace with your own path/reader (CSV, Excel, JSON, Parquet…)."
      : "# Input: change the path to your own file; keep the options.",
    ...polarsReadLines(input.schema, input.source),
    ...polarsMissingLines(input.nulls ?? []),
  ];
  const code = joinScript([...header, "", ...setup, ...body]);
  return { target: "polars", code, entries };
}
