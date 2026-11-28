import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ColumnData } from "../src/data/column.js";
import { assignRaw, computeClusterAnalysis, mulberry32, type ClusterMethod } from "../src/data/cluster.js";
import { clusterScriptLines } from "../src/data/recipe-cluster.js";
import { applyTransformOps, clusterOutputNames, describeTransformOp, schemaAfter, type ClusterOp } from "../src/data/transform-ops.js";

function table(rows: number): { columns: ColumnData[]; raw: Float64Array[] } {
  const rng = mulberry32(5);
  const gauss = (): number => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
  const a: string[] = [];
  const b: string[] = [];
  const id: string[] = [];
  for (let i = 0; i < rows; i++) {
    const g = i % 3;
    a.push(String(Math.exp(g * 2 + gauss() * 0.3)));
    b.push(i === 7 ? "" : String(g * 5 + gauss()));
    id.push(`r${i}`);
  }
  const columns = [ColumnData.create("id", id), ColumnData.create("spend", a), ColumnData.create("visits", b)];
  return { columns, raw: [columns[1].numbers(), columns[2].numbers()] };
}

function opFor(method: ClusterMethod, raw: Float64Array[], rows: number): ClusterOp {
  const ids = Uint32Array.from({ length: rows }, (_, i) => i);
  const result = computeClusterAnalysis(raw, raw, ids, rows, { method, k: 3, eps: 1, minPts: 8, seed: 42, scaling: "z", autoLog: true, epsOverride: null, withKCurve: false, withCompare: false });
  return { kind: "cluster", columns: [1, 2], model: result.model, name: "segment", values: "name", names: ["Big", "Mid", "Small"], distanceName: "distance_to_centre", confidenceName: "cluster_confidence" };
}

test("the cluster step adds the page's labels, a distance and (for a mixture) a confidence", () => {
  const { columns, raw } = table(300);
  const op = opFor("gmm", raw, 300);
  const out = applyTransformOps("t", columns, [op]);
  const names = out.columns.map((column) => column.name);
  assert.deepEqual(names, ["id", "spend", "visits", "segment", "distance_to_centre", "cluster_confidence"]);
  const expected = assignRaw(op.model, raw, 300).labels;
  const written = out.columns[3].raw;
  for (let i = 0; i < 300; i++) assert.equal(written[i], expected[i] < 0 ? "" : op.names[expected[i]]);
  assert.equal(written[7], "", "a missing value gets no cluster");
  assert.deepEqual(schemaAfter([{ name: "id", numeric: false }, { name: "spend", numeric: true }, { name: "visits", numeric: true }], op).map((c) => c.name), names);
  assert.match(describeTransformOp(op, ["id", "spend", "visits"]), /Gaussian mixture, 3 clusters from “spend”, “visits”/);
});

test("numbers mode writes 1..k and a taken name gets a suffix", () => {
  const { columns, raw } = table(120);
  const op: ClusterOp = { ...opFor("kmeans", raw, 120), values: "number", name: "spend", distanceName: undefined, confidenceName: undefined };
  const out = applyTransformOps("t", columns, [op]);
  assert.equal(out.columns[3].name, "spend (2)");
  assert.ok(out.columns[3].raw.every((value) => value === "" || ["1", "2", "3"].includes(value)));
});

test("column names that look like Python words stay as they are in the script", () => {
  const { raw } = table(120);
  const op = { ...opFor("kmeans", raw, 120), names: ["true story", "null island", "False"] };
  const script = clusterScriptLines(op, ["id", "nullable", "is_true"], { label: "segment" }, "pandas").join("\n");
  assert.match(script, /\["nullable", "is_true"\]/);
  assert.match(script, /\["true story", "null island", "False"\]/);
  assert.match(script, /_log = np\.array\(\[(True|False), (True|False)\]/);
});

const python = spawnSync("python", ["-c", "import numpy, polars"], { encoding: "utf8" }).status === 0;

for (const method of ["kmeans", "gmm", "dbscan"] as const) {
  test(`the Polars script rebuilds the ${method} column exactly`, { skip: python ? false : "python with numpy and polars is not installed" }, () => {
    const rows = 400;
    const { columns, raw } = table(rows);
    const op = opFor(method, raw, rows);
    const app = applyTransformOps("t", columns, [op]);
    const dir = mkdtempSync(join(tmpdir(), "tf-cluster-"));
    const csv = ["id,spend,visits", ...Array.from({ length: rows }, (_, i) => `${columns[0].raw[i]},${columns[1].raw[i]},${columns[2].raw[i]}`)].join("\n");
    writeFileSync(join(dir, "in.csv"), csv);
    const outputs = clusterOutputNames(op, ["id", "spend", "visits"]);
    const script = [
      "import json, polars as pl",
      `df = pl.read_csv(${JSON.stringify(join(dir, "in.csv"))}, infer_schema_length=0)`,
      ...clusterScriptLines(op, ["id", "spend", "visits"], outputs, "polars"),
      `print(json.dumps(df[${JSON.stringify(outputs.label)}].to_list()))`,
    ].join("\n");
    writeFileSync(join(dir, "run.py"), script);
    const run = spawnSync("python", [join(dir, "run.py")], { encoding: "utf8", cwd: dir });
    assert.equal(run.status, 0, run.stderr);
    const fromScript = (JSON.parse(run.stdout) as (string | null)[]).map((value) => value ?? "");
    assert.deepEqual(fromScript, app.columns[3].raw);
  });
}
