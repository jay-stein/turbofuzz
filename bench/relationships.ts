/**
 * Relationships page: what the worker computes for the rebuilt page, on a 100,000-row × 20-column table shaped like
 * the real ones (numbers that move together, one number in two units, region › country › province, products in
 * categories with a misspelling and blanks, a 1–5 rating, free text). Each piece has a p95 budget; the page shows each
 * section as its own answer arrives, so no one of them may hold the page up.
 *
 *   npm run bench:relationships [-- --rows=100000]
 */

import { buildDataset } from "../src/data/build.js";
import { computeCorrelation } from "../src/data/chart-stats.js";
import { correlationChecks } from "../src/data/correlation-checks.js";
import { computeDependencies } from "../src/data/dependencies.js";
import { computeDrivers } from "../src/data/drivers.js";
import { buildHierarchy } from "../src/data/hierarchy.js";
import { computeRuleFindings } from "../src/data/rule-findings.js";
import { count, measure, ms } from "./bench-utils.js";

const rows = Number(process.argv.find((a) => a.startsWith("--rows="))?.slice(7) ?? 100_000);

/**
 * p95 budgets in ms at 100,000 rows: about 2.5× what each took when written (2026-12-05: 27, 368, 294, 393 and 7 ms),
 * so a real slowdown fails while a busy machine does not. Rule findings were 2.3 s before one-pass counting.
 */
const BUDGET = { correlation: 100, dependencies: 1000, ruleFindings: 750, drivers: 1000, hierarchy: 50 };

const regions = ["Europe", "Asia", "Americas", "Africa"];
const header = [
  "spend", "visits", "price", "weight_lb", "weight_t", "margin", "discount", "stock", "lead_days", "returns",
  "region", "country", "province", "product", "category", "channel", "rating", "note", "store", "batch",
];
const data: string[][] = [];
for (let i = 0; i < rows; i++) {
  const c = (i * 7919) % 40, p = c * 10 + ((i * 31) % 10), prod = (i * 104729) % 300;
  const spend = 100 + (i % 1000) * 3 + ((i * 13) % 41);
  const lb = 1000 + ((i * 31) % 500) * 12;
  const category = prod === 7 && i % 997 === 0 ? "Kitchn" : i % 1013 === 0 ? "" : `Cat ${prod % 25}`;
  data.push([
    String(spend), String(Math.round(spend / 10 + ((i * 104729) % 61))), (500 - spend / 2 + ((i * 2654435761) % 301)).toFixed(1),
    String(lb), (lb / 2204.62).toFixed(2), ((i * 17) % 100 / 3).toFixed(2), String((i * 3) % 30), String((i * 11) % 900),
    String(1 + ((i * 5) % 20)), String((i * 23) % 7),
    regions[c % 4]!, `Country ${c}`, `Province ${p}`, `Product ${prod}`, category, ["web", "store", "phone"][i % 3]!,
    String(1 + ((spend + i) % 5)), `note ${i} about order ${(i * 37) % 100000}`, `Store ${(i * 3) % 120}`, `B${(i * 7) % 5000}`,
  ]);
}
const ds = buildDataset("bench", header, data);
const ids = Uint32Array.from({ length: ds.rowCount }, (_, i) => i);
const col = (name: string): number => header.indexOf(name);
const numbers = header.slice(0, 10).map((name) => ds.columns[col(name)]!.numbers());

let failed = false;
const report = (name: keyof typeof BUDGET, what: string, fn: () => void): void => {
  const t = measure(fn, { iterations: 5, warmup: 1 });
  const budget = BUDGET[name] * (rows / 100_000);
  const over = t.p95 > budget;
  if (over) failed = true;
  console.log(`${over ? "OVER" : "ok  "} relationships ${name} ${count(rows)} rows (${what})  p50 ${ms(t.p50)} ms  p95 ${ms(t.p95)} ms  budget ${count(Math.round(budget))} ms`);
};

report("correlation", "10 numbers, with halves and same-number checks", () => {
  correlationChecks(numbers, ids, computeCorrelation(numbers, ids));
});
let pairs: { determinant: number; dependent: number }[] = [];
report("dependencies", "12 keys × 12 columns", () => {
  pairs = computeDependencies(ds.columns, ds.rowCount, { maxDeterminants: 12, maxDependents: 12, maxPairs: 40 }, ids)
    .map((p) => ({ determinant: p.determinantColumn, dependent: p.dependentColumn }));
});
report("ruleFindings", `${pairs.length} rules`, () => {
  computeRuleFindings(ds.columns, pairs, ids);
});
const candidates = header.map((name, c) => ({ column: c, kind: (c < 10 || name === "rating" ? "number" : "category") as "number" | "category" }))
  .filter((c) => c.column !== col("spend") && c.column !== col("note") && c.column !== col("batch"));
report("drivers", `${candidates.length} columns against spend`, () => {
  computeDrivers(ds.columns, col("spend"), candidates, ids);
});
report("hierarchy", "region › country › province, by spend", () => {
  buildHierarchy([col("region"), col("country"), col("province")].map((c) => ds.columns[c]!), numbers[0]!, ids);
});

if (failed) {
  console.error("Relationships latency gate failed: a section is over its p95 budget.");
  process.exitCode = 1;
}
