import { assignRaw, computeClusterAnalysis, mulberry32, type ClusterMethod } from "../src/data/cluster.js";
import { count, measure, ms } from "./bench-utils.js";

/**
 * Clusters page latency. A change of k, method or columns re-fits and redraws: the page's whole
 * analysis (fit, every row assigned, plot sample, profiles, rules, silhouette, stability) must stay
 * interactive. The first open also scores k = 2..8 and compares the three methods.
 */
interface Case {
  method: ClusterMethod;
  rows: number;
  features: number;
  first: boolean;
  budget: number;
}

const CASES: readonly Case[] = [
  { method: "kmeans", rows: 50_000, features: 8, first: false, budget: 1_000 },
  { method: "kmeans", rows: 50_000, features: 8, first: true, budget: 3_000 },
  { method: "kmeans", rows: 500_000, features: 8, first: false, budget: 4_000 },
  { method: "gmm", rows: 200_000, features: 8, first: false, budget: 3_000 },
  // DBSCAN compares rows pairwise on its 4,000-row sample and matches every row to a core point: heavier.
  { method: "dbscan", rows: 200_000, features: 8, first: false, budget: 4_000 },
];

function buildColumns(rows: number, features: number): Float64Array[] {
  const rng = mulberry32(7);
  const gauss = (): number => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
  const columns = Array.from({ length: features }, () => new Float64Array(rows));
  for (let row = 0; row < rows; row++) {
    const group = row % 5;
    for (let j = 0; j < features; j++) columns[j][row] = ((group * (j + 3)) % 7) * 2 + gauss();
  }
  return columns;
}

let failed = false;
for (const entry of CASES) {
  const raw = buildColumns(entry.rows, entry.features);
  const ids = Uint32Array.from({ length: entry.rows }, (_, i) => i);
  let clusters = 0;
  const timing = measure(
    () => {
      const result = computeClusterAnalysis(raw, raw, ids, entry.rows, {
        method: entry.method,
        k: 5,
        eps: 1,
        minPts: 10,
        seed: 42,
        scaling: "z",
        autoLog: true,
        epsOverride: null,
        withKCurve: entry.first,
        withCompare: entry.first,
      });
      clusters = result.model.k;
    },
    { iterations: 3, warmup: 1 },
  );
  const over = timing.p95 > entry.budget;
  if (over) failed = true;
  console.log(
    `${over ? "OVER" : "ok  "} clusters ${entry.method}${entry.first ? " first open" : ""} ${count(entry.rows)}×${entry.features} (${clusters} clusters)  p50 ${ms(timing.p50)} ms  p95 ${ms(timing.p95)} ms  budget ${count(entry.budget)} ms`,
  );
}

// The Recipe step assigns every row of a large table from the stored model.
{
  const rows = 1_000_000;
  const raw = buildColumns(rows, 8);
  const ids = Uint32Array.from({ length: 50_000 }, (_, i) => i * 20);
  const { model } = computeClusterAnalysis(raw, raw, ids, 50_000, { method: "kmeans", k: 5, eps: 1, minPts: 10, seed: 42, scaling: "z", autoLog: true, epsOverride: null, withKCurve: false, withCompare: false });
  const budget = 1_500;
  const timing = measure(() => void assignRaw(model, raw, rows), { iterations: 3, warmup: 1 });
  const over = timing.p95 > budget;
  if (over) failed = true;
  console.log(`${over ? "OVER" : "ok  "} clusters assign column ${count(rows)}×8  p50 ${ms(timing.p50)} ms  p95 ${ms(timing.p95)} ms  budget ${count(budget)} ms`);
}

if (failed) {
  console.error("Clusters latency gate failed.");
  process.exitCode = 1;
}
