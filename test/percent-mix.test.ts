import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPercentMix } from "../src/data/plausibility.js";
import { buildDataset } from "../src/data/build.js";
import { computeRowsAffected } from "../src/data/dq-rows.js";

const none = (): boolean => false;

test("percentages beside fractions are found in a column of any name, with each spelling rewritten as a fraction", () => {
  const raw = ["0.05", "10%", "0.1", "5%", "0.2", "10%", "0", "15%"];
  const mix = checkPercentMix("number", raw, none, "dot");
  assert.equal(mix?.percent, 4);
  assert.equal(mix?.plain, 4);
  assert.deepEqual(mix?.pairs, [
    { from: "10%", to: "0.1", count: 2 },
    { from: "5%", to: "0.05", count: 1 },
    { from: "15%", to: "0.15", count: 1 },
  ]);
});

test("the examples are percentages the scale changes, not 0%, even when 0% is the most common", () => {
  const raw = ["0.05", "0%", "0%", "0.1", "10%", "0.2", "20%", "30%"];
  assert.deepEqual(checkPercentMix("number", raw, none, "dot")?.examples, ["10%", "20%", "30%"]);
});

test("the same scale written with and without the sign (10 and 10%) is not a scale mix", () => {
  assert.equal(checkPercentMix("number", ["10", "10%", "20", "5%", "35"], none, "dot"), null);
});

test("small percentages (0.5%) beside fractions are not called a mix; text columns are ignored", () => {
  assert.equal(checkPercentMix("number", ["0.05", "0.5%", "0.25%", "0.1"], none, "dot"), null);
  assert.equal(checkPercentMix("string", ["0.05", "10%"], none, "dot"), null);
});

test("a decimal-comma column gets its fractions written with a comma", () => {
  const mix = checkPercentMix("number", ["0,05", "12,5%", "0,2"], none, "comma");
  assert.deepEqual(mix?.pairs, [{ from: "12,5%", to: "0,125", count: 1 }]);
});

test("a loaded column carries the mix, and its percentage rows count as rows needing a fix", () => {
  const rows = Array.from({ length: 40 }, (_, i) => [String(i), i % 2 === 0 ? "0.05" : "10%"]);
  const ds = buildDataset("t", ["id", "discount"], rows);
  const discount = ds.columns[1];
  assert.equal(discount.stats.percentMix?.percent, 20);
  const affected = computeRowsAffected(ds.columns, ds.rowCount, ds.columns.map(() => null), ds.columns.map(() => null));
  assert.equal(affected.count, 20);
});
