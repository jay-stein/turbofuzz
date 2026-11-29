/**
 * The Clusters step in a pandas or Polars script: the model fitted in the app is written out and
 * applied with numpy, so the script gives every row the same cluster as the app.
 */
import { CLUSTER_METHOD_LABELS } from "./cluster.js";
import type { ClusterOp } from "./transform-ops.js";

/** A Python list literal; each value converted on its own, so a column called "nullable" stays as it is. */
const pyList = (values: readonly (string | number | boolean)[]): string =>
  `[${values.map((value) => (typeof value === "boolean" ? (value ? "True" : "False") : typeof value === "number" ? (Number.isFinite(value) ? String(value) : "float('nan')") : JSON.stringify(value))).join(", ")}]`;
/** Full precision, so the script's distances match the app's to the last digit that matters. */
const pyMatrix = (rows: readonly (readonly number[])[]): string => `[${rows.map((row) => `[${row.map((v) => String(v)).join(", ")}]`).join(", ")}]`;

export function clusterScriptLines(
  op: ClusterOp,
  names: readonly string[],
  outputs: { label: string; title?: string; distance?: string; confidence?: string },
  target: "pandas" | "polars",
): string[] {
  const columns = op.columns.map((index) => names[index] ?? `column ${index + 1}`);
  const model = op.model;
  const read =
    target === "pandas"
      ? `_X = df[${pyList(columns)}].apply(pd.to_numeric, errors="coerce").to_numpy(dtype=float)`
      : `_X = df.select([pl.col(c).cast(pl.Float64, strict=False) for c in ${pyList(columns)}]).to_numpy().astype(float)`;
  const lines = [
    `# Clusters (${CLUSTER_METHOD_LABELS[model.method]}, ${model.k} cluster${model.k === 1 ? "" : "s"}) from ${columns.join(", ")}: the model fitted in TurboFuzz, applied as it was`,
    "import numpy as np",
    read,
    `_log = np.array(${pyList(model.log)}, dtype=bool)`,
    "_X[:, _log] = np.sign(_X[:, _log]) * np.log1p(np.abs(_X[:, _log]))",
    `_Z = (_X - np.array(${pyList(model.center)})) / np.array(${pyList(model.scale)})`,
    "_ok = ~np.isnan(_Z).any(axis=1)",
    "_Z = np.nan_to_num(_Z)",
    `_P = np.array(${pyMatrix(model.points)}, dtype=float).reshape(-1, _Z.shape[1])`,
    `_PL = np.array(${pyList(model.pointLabels)}, dtype=int)`,
    "_lab = np.full(len(_Z), -1)",
    "_dist = np.full(len(_Z), np.nan)",
    "_conf = np.full(len(_Z), np.nan)",
  ];
  if (model.method === "gmm") {
    lines.push(
      `_V = np.array(${pyMatrix(model.variances ?? [])}, dtype=float).reshape(-1, _Z.shape[1])`,
      `_W = np.array(${pyList(model.weights ?? [])}, dtype=float)`,
      "_c = np.log(np.maximum(_W, 1e-12)) - 0.5 * np.log(2 * np.pi * _V).sum(axis=1)",
    );
  }
  lines.push("for _s in range(0, len(_Z), 5000):", "    _z = _Z[_s:_s + 5000]");
  if (model.method === "gmm") {
    lines.push(
      "    _lp = _c - 0.5 * (((_z[:, None, :] - _P[None, :, :]) ** 2) / _V[None, :, :]).sum(axis=2)",
      "    _lp = np.exp(_lp - _lp.max(axis=1, keepdims=True))",
      "    _r = _lp / _lp.sum(axis=1, keepdims=True)",
      "    _b = _r.argmax(axis=1)",
      "    _lab[_s:_s + 5000] = _PL[_b]",
      "    _conf[_s:_s + 5000] = _r.max(axis=1)",
      "    _dist[_s:_s + 5000] = np.sqrt(((_z - _P[_b]) ** 2).sum(axis=1))",
    );
  } else {
    lines.push(
      "    _d2 = np.maximum((_z ** 2).sum(axis=1)[:, None] + (_P ** 2).sum(axis=1)[None, :] - 2 * _z @ _P.T, 0)",
      "    _b = _d2.argmin(axis=1)",
      "    _near = _d2[np.arange(len(_z)), _b]",
    );
    if (model.method === "dbscan") {
      lines.push(
        `    _in = _near <= ${model.eps ?? 1} ** 2`,
        "    _lab[_s:_s + 5000] = np.where(_in, _PL[_b], -1)",
        "    _dist[_s:_s + 5000] = np.where(_in, np.sqrt(_near), np.nan)",
      );
    } else {
      lines.push("    _lab[_s:_s + 5000] = _PL[_b]", "    _dist[_s:_s + 5000] = np.sqrt(_near)");
    }
  }
  lines.push("_lab[~_ok] = -1", "_dist[~_ok] = np.nan", "_conf[~_ok] = np.nan");
  const id = "np.where(_lab >= 0, (_lab + 1).astype(str), None)";
  const title = `np.where(_lab >= 0, np.array(${pyList(op.names)} + [None], dtype=object)[np.where(_lab >= 0, _lab, ${op.names.length})], None)`;
  const assign = (name: string, values: string): string =>
    target === "pandas" ? `df[${JSON.stringify(name)}] = ${values}` : `df = df.with_columns(pl.Series(${JSON.stringify(name)}, (${values}).tolist()))`;
  lines.push(assign(outputs.label, op.values === "name" ? title : id));
  if (outputs.title !== undefined) lines.push(assign(outputs.title, title));
  if (outputs.distance !== undefined) lines.push(assign(outputs.distance, "np.round(_dist, 3)"));
  if (outputs.confidence !== undefined) lines.push(assign(outputs.confidence, "np.round(_conf, 3)"));
  return lines;
}
