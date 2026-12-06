import type { LookupOp } from "./join-op.js";
import { lookupColumnNames, lookupColumnNumeric } from "./join-op.js";

/**
 * The "Join two tables" step in an exported script. The script reads the look-up file itself (so next month's
 * customer list is used), matches keys the way the step did (spaces and accents, capitals), and lists the typo
 * pairs the step found on this file, since pandas and Polars have no typo matching: new keys next time are
 * matched exactly or ignoring spaces only. A key written twice keeps its first row; rows keep their order.
 */

const py = (value: string): string => JSON.stringify(value);

function extension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot).toLowerCase();
}

/** Accents dropped the way the page drops them (every Unicode mark), for both targets. */
const STRIP_MARKS = `"".join(c for c in unicodedata.normalize("NFD", v) if not unicodedata.category(c).startswith("M"))`;

function pandasReader(op: LookupOp): string {
  const path = py(op.source.name);
  const ext = extension(op.source.name);
  if (ext === ".xlsx" || ext === ".xls") return `pd.read_excel(${path}, sheet_name=${op.source.sheet === undefined ? "0" : py(op.source.sheet)}, dtype=str)`;
  if (ext === ".parquet") return `pd.read_parquet(${path}).astype("string")`;
  if (ext === ".json") return `pd.read_json(${path}, dtype=False).astype("string")`;
  if (ext === ".jsonl" || ext === ".ndjson") return `pd.read_json(${path}, lines=True, dtype=False).astype("string")`;
  const sep = ext === ".tsv" ? `, sep="\\t"` : ext === ".psv" ? `, sep="|"` : ext === ".csv" ? "" : `, sep=None, engine="python"`;
  return `pd.read_csv(${path}${sep}, dtype=str)`;
}

function polarsReader(op: LookupOp): string {
  const path = py(op.source.name);
  const ext = extension(op.source.name);
  const asText = `.select(pl.all().cast(pl.Utf8))`;
  if (ext === ".xlsx" || ext === ".xls") return `pl.read_excel(${path}${op.source.sheet === undefined ? "" : `, sheet_name=${py(op.source.sheet)}`})${asText}`;
  if (ext === ".parquet") return `pl.read_parquet(${path})${asText}`;
  if (ext === ".json") return `pl.read_json(${path})${asText}`;
  if (ext === ".jsonl" || ext === ".ndjson") return `pl.read_ndjson(${path})${asText}`;
  const sep = ext === ".tsv" ? `, separator="\\t"` : ext === ".psv" ? `, separator="|"` : "";
  return `pl.read_csv(${path}${sep}, infer_schema_length=0)`;
}

function describeMatch(op: LookupOp): string {
  const how = op.settings.mode === "exact" ? "exactly" : op.settings.mode === "normal" ? "ignoring spaces and accents" : `allowing typos (${["Strict", "Normal", "Loose"][op.settings.strictness]})`;
  return `${how}, capitals ${op.settings.caseSensitive ? "matter" : "ignored"}`;
}

export function lookupScriptLines(op: LookupOp, names: readonly string[], target: "pandas" | "polars"): { lines: string[]; note: string } {
  const keyName = names[op.key] ?? op.source.key;
  const added = lookupColumnNames(op, names);
  const plain = op.settings.mode !== "exact";
  const lower = !op.settings.caseSensitive;
  const pairs = op.settings.mode === "fuzzy" ? (op.pairs ?? []) : [];
  const how = op.keepUnmatched ? "left" : "inner";
  const lines = [
    `# Join ${op.table.columns.map((c) => c.name).join(", ")} from ${op.source.name} by ${keyName} = ${op.source.key}: ${describeMatch(op)}; ${op.keepUnmatched ? "rows with no match keep empty columns" : "rows with no match are left out"}.`,
    `# Keep ${op.source.name} beside this script. A key written twice there keeps its first row, so no row is copied.`,
  ];
  if (pairs.length > 0) {
    lines.push(`# The ${pairs.length} typo pair${pairs.length === 1 ? "" : "s"} TurboFuzz found on this file (yours -> the look-up's). New keys next time are matched only ${plain ? "ignoring spaces and accents" : "exactly"}.`);
    lines.push(`_tf_pairs = {${pairs.map(([from, to]) => `${py(from)}: ${py(to)}`).join(", ")}}`);
  }
  const selected = [op.source.key, ...op.table.columns.map((c) => c.name)];
  const numeric = op.table.columns.map((c, i) => (lookupColumnNumeric(c.values) ? added[i]! : null)).filter((name): name is string => name !== null);
  if (target === "pandas") {
    lines.push(
      `def _tf_join_key(s):`,
      `    s = s.astype("string")`,
      ...(plain
        ? [
            `    s = s.map(lambda v: ${STRIP_MARKS} if isinstance(v, str) else v).astype("string")`,
            `    s = s.str.strip().str.replace(r"\\s+", " ", regex=True)`,
          ]
        : []),
      ...(lower ? [`    s = s.str.lower()`] : []),
      `    return s.mask((s.str.strip() == "").fillna(False))`,
      `_tf_lookup = ${pandasReader(op)}[[${selected.map(py).join(", ")}]].copy()`,
      `_tf_lookup.columns = ["_tf_key", ${added.map(py).join(", ")}]`,
      `_tf_lookup["_tf_key"] = _tf_join_key(_tf_lookup["_tf_key"])`,
      `_tf_lookup = _tf_lookup.dropna(subset=["_tf_key"]).drop_duplicates("_tf_key", keep="first")`,
      ...(op.keepUnmatched ? [] : [`_tf_lookup["_tf_hit"] = True`]),
      `df["_tf_key"] = _tf_join_key(df[${py(keyName)}]${pairs.length > 0 ? ".replace(_tf_pairs)" : ""})`,
      // A left merge keeps your rows in their order (an inner merge would group them by key); unmatched rows go after.
      `df = df.merge(_tf_lookup, on="_tf_key", how="left", validate="many_to_one").drop(columns="_tf_key")`,
      ...(op.keepUnmatched ? [] : [`df = df[df["_tf_hit"].notna()].drop(columns="_tf_hit").reset_index(drop=True)`]),
      ...numeric.map((name) => `df[${py(name)}] = pd.to_numeric(df[${py(name)}], errors="coerce")`),
    );
  } else {
    const keyExpr = (source: string): string =>
      [
        `${source}.cast(pl.Utf8)`,
        ...(plain ? [`.map_elements(lambda v: ${STRIP_MARKS}, return_dtype=pl.Utf8).str.strip_chars().str.replace_all(r"\\s+", " ")`] : []),
        ...(lower ? [`.str.to_lowercase()`] : []),
      ].join("");
    const mainKey = `pl.col(${py(keyName)})${pairs.length > 0 ? ".cast(pl.Utf8).replace(_tf_pairs)" : ""}`;
    lines.push(
      `_tf_lookup = ${polarsReader(op)}.select([pl.col(${py(op.source.key)}).alias("_tf_key"), ${op.table.columns.map((c, i) => `pl.col(${py(c.name)}).alias(${py(added[i]!)})`).join(", ")}])`,
      `_tf_lookup = _tf_lookup.with_columns(_tf_key=${keyExpr(`pl.col("_tf_key")`)}).filter(pl.col("_tf_key").str.strip_chars() != "").unique(subset="_tf_key", keep="first", maintain_order=True)`,
      `df = df.with_row_index("_tf_row").with_columns(_tf_key=${keyExpr(mainKey)})`,
      `df = df.join(_tf_lookup, on="_tf_key", how=${py(how)}, validate="m:1").sort("_tf_row").drop(["_tf_key", "_tf_row"])`,
      ...numeric.map((name) => `df = df.with_columns(pl.col(${py(name)}).cast(pl.Float64, strict=False))`),
    );
  }
  const note = pairs.length > 0 ? `reads ${op.source.name}; ${pairs.length} typo pairs listed as found on this file` : `reads ${op.source.name}, kept beside the script`;
  return { lines, note };
}
