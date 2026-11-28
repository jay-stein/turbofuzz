import assert from "node:assert/strict";
import { test } from "node:test";
import { adjustedRand, assignRaw, computeClusterAnalysis, mulberry32, type ClusterAnalysisOptions, type ClusterMethod } from "../src/data/cluster.js";

/** Three well-separated blobs in three columns, with a known group per row. */
function blobs(rows: number, seed = 1): { raw: Float64Array[]; truth: Int32Array } {
  const rng = mulberry32(seed);
  const gauss = (): number => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
  const centres = [
    [0, 0, 0],
    [8, 8, 0],
    [0, 8, 8],
  ];
  const raw = [new Float64Array(rows), new Float64Array(rows), new Float64Array(rows)];
  const truth = new Int32Array(rows);
  for (let i = 0; i < rows; i++) {
    const g = i % 3;
    truth[i] = g;
    for (let j = 0; j < 3; j++) raw[j][i] = centres[g][j] + gauss();
  }
  return { raw, truth };
}

const options = (method: ClusterMethod, extra: Partial<ClusterAnalysisOptions> = {}): ClusterAnalysisOptions => ({
  method,
  k: 3,
  eps: 1,
  minPts: 10,
  seed: 42,
  scaling: "z",
  autoLog: false,
  epsOverride: null,
  withKCurve: false,
  withCompare: false,
  ...extra,
});

const ids = (n: number): Uint32Array => Uint32Array.from({ length: n }, (_, i) => i);

for (const method of ["kmeans", "gmm", "dbscan"] as const) {
  test(`${method} recovers well-separated groups`, () => {
    const { raw, truth } = blobs(1500);
    const result = computeClusterAnalysis(raw, raw, ids(1500), 1500, options(method));
    assert.equal(result.model.k, 3);
    const labels = assignRaw(result.model, raw, 1500).labels;
    const assigned = Array.from(labels.keys()).filter((i) => labels[i] >= 0);
    assert.ok(assigned.length > 1500 * 0.9, `${assigned.length} rows assigned`);
    const ari = adjustedRand(assigned.map((i) => labels[i]), assigned.map((i) => truth[i]));
    assert.ok(ari > 0.95, `ARI ${ari}`);
    assert.ok(result.silhouette > 0.5, `silhouette ${result.silhouette}`);
    assert.ok(result.stability > 0.9, `stability ${result.stability}`);
  });
}

test("clusters are numbered by size and the table counts add up", () => {
  const { raw } = blobs(900);
  // Make group 0 the biggest by duplicating its rows.
  const extra = raw.map((column) => Float64Array.from([...column, ...Array.from(column).filter((_, i) => i % 3 === 0)]));
  const n = extra[0].length;
  const result = computeClusterAnalysis(extra, extra, ids(n), n, options("kmeans"));
  assert.deepEqual([...result.counts].sort((a, b) => b - a), result.counts);
  assert.equal(result.tableCounts.reduce((s, v) => s + v, 0) + result.tableNoise + result.tableMissing, n);
});

test("the same input and seed give the same model; the column matches the page", () => {
  const { raw } = blobs(600);
  const a = computeClusterAnalysis(raw, raw, ids(600), 600, options("gmm"));
  const b = computeClusterAnalysis(raw, raw, ids(600), 600, options("gmm"));
  assert.deepEqual(a.model, b.model);
  const column = assignRaw(a.model, raw, 600).labels;
  for (let t = 0; t < a.visualRows.length; t++) assert.equal(column[a.visualRows[t]], a.visualLabels[t]);
  // A JSON round trip (the Recipe file) assigns the same way.
  const copy = JSON.parse(JSON.stringify(a.model));
  assert.deepEqual(assignRaw(copy, raw, 600).labels, column);
});

test("rows with a missing value get no cluster and are counted", () => {
  const { raw } = blobs(300);
  raw[1][5] = NaN;
  const result = computeClusterAnalysis(raw, raw, ids(300), 300, options("kmeans"));
  assert.equal(result.excluded, 1);
  assert.equal(result.tableMissing, 1);
  assert.equal(assignRaw(result.model, raw, 300).labels[5], -2);
});

test("a rule picks out each cluster in the columns' own units", () => {
  const { raw } = blobs(900);
  const result = computeClusterAnalysis(raw, raw, ids(900), 900, options("kmeans"));
  for (const rule of result.rules) {
    assert.ok(rule !== null);
    assert.ok(rule.recall > 0.9 && rule.precision > 0.9, JSON.stringify(rule));
    for (const part of rule.parts) assert.ok(part.threshold > -5 && part.threshold < 13);
  }
});

test("the k curve peaks at the true number of groups and the comparison covers every method", () => {
  const { raw } = blobs(1200);
  const result = computeClusterAnalysis(raw, raw, ids(1200), 1200, options("kmeans", { withKCurve: true, withCompare: true }));
  assert.ok(result.kCurve !== null);
  const best = result.kCurve.reduce((a, b) => (b.silhouette > a.silhouette ? b : a));
  assert.equal(best.k, 3);
  assert.deepEqual(result.compare?.map((row) => row.method), ["kmeans", "gmm", "dbscan"]);
});

test("a right-skewed column is logged when asked", () => {
  const rng = mulberry32(3);
  const n = 400;
  const skewed = Float64Array.from({ length: n }, () => Math.exp(rng() * 6));
  const plain = Float64Array.from({ length: n }, () => rng());
  const result = computeClusterAnalysis([skewed, plain], [skewed, plain], ids(n), n, options("kmeans", { k: 2, autoLog: true }));
  assert.deepEqual(result.log, [true, false]);
});

test("PCA keeps a share of variation between 0 and 1 on each axis", () => {
  const { raw } = blobs(600);
  const result = computeClusterAnalysis(raw, raw, ids(600), 600, options("kmeans"));
  const [a, b] = result.pcaShare;
  assert.ok(a >= b && a > 0 && a + b <= 1.0000001, `${a} ${b}`);
  assert.equal(result.visualX.length, 600);
});
