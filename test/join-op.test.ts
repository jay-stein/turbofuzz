import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDataset } from "../src/data/build.js";
import { buildLookupOp } from "../src/data/join-op.js";
import { applyTransformOps, describeTransformOp, schemaAfter } from "../src/data/transform-ops.js";
import { pandasRecipeScript } from "../src/data/recipe.js";
import { polarsRecipeScript } from "../src/data/recipe-polars.js";

const orders = buildDataset("orders", ["order_id", "customer_id", "revenue", "segment"], [
  ["O1", "C-01482", "10", "x"],
  ["O2", "c-00921 ", "20", "x"],
  ["O3", "C-0O482", "30", "x"],
  ["O4", "C-09911", "40", "x"],
  ["O5", "", "50", "x"],
  ["O6", "C-01482", "60", "x"],
]);
const customers = buildDataset("customers", ["customer_id", "segment", "tier", "score"], [
  ["C-01482", "Enterprise", "Gold", "9"],
  ["C-00921", "SMB", "Silver", "7"],
  ["C-00482", "Mid", "Bronze", "5"],
  ["C-01482", "Duplicate", "Never", "0"],
]);
const source = { name: "customers.xlsx", sheet: "Customers" };
const column = (ds: ReturnType<typeof buildDataset>, name: string) => ds.columns.map((c) => c.name).indexOf(name);

test("a join keeps every row, adds the chosen columns after yours, and a key written twice uses its first row", () => {
  const op = buildLookupOp(orders.columns[1]!, 1, customers.columns, 0, [1, 2, 3], { mode: "exact", caseSensitive: true, strictness: 1 }, true, source);
  const out = applyTransformOps("joined", orders.columns, [op]);
  assert.equal(out.rowCount, 6);
  assert.deepEqual(out.columns.map((c) => c.name), ["order_id", "customer_id", "revenue", "segment", "segment (2)", "tier", "score"]);
  assert.deepEqual(out.columns[5]!.raw, ["Gold", "", "", "", "", "Gold"], "exact: only C-01482, its first row");
  assert.equal(out.columns[6]!.type, "integer");
  assert.match(describeTransformOp(op, orders.columns.map((c) => c.name)), /^Joined “segment”, “tier”, “score” from “customers.xlsx” by “customer_id”$/);
  assert.deepEqual(schemaAfter(orders.columns.map((c) => ({ name: c.name, numeric: false })), op).slice(4).map((s) => [s.name, s.numeric]), [["segment (2)", false], ["tier", false], ["score", true]]);
});

test("looser settings pair more, the typo pairs are carried for the script, and left-out rows go", () => {
  const op = buildLookupOp(orders.columns[1]!, 1, customers.columns, 0, [2], { mode: "fuzzy", caseSensitive: false, strictness: 1 }, false, source);
  assert.deepEqual(op.pairs, [["C-0O482", "C-00482"]]);
  const out = applyTransformOps("joined", orders.columns, [op]);
  assert.deepEqual(out.columns[0]!.raw, ["O1", "O2", "O3", "O6"], "the unmatched and the blank key are left out");
  assert.deepEqual(out.columns[4]!.raw, ["Gold", "Silver", "Bronze", "Gold"]);
});

test("the exported scripts read the look-up file, match keys as the step did and list its typo pairs", () => {
  const op = buildLookupOp(orders.columns[1]!, 1, customers.columns, 0, [2, 3], { mode: "fuzzy", caseSensitive: false, strictness: 1 }, true, source);
  const input = { cleans: [], transforms: [op], schema: orders.columns.map((c) => ({ name: c.name, numeric: column(orders, c.name) === 2, type: c.type })) };
  const pandas = pandasRecipeScript(input as never).code;
  assert.match(pandas, /^import unicodedata$/m);
  assert.match(pandas, /_tf_lookup = pd\.read_excel\("customers\.xlsx", sheet_name="Customers", dtype=str\)\[\["customer_id", "tier", "score"\]\]\.copy\(\)/);
  assert.match(pandas, /_tf_pairs = \{"C-0O482": "C-00482"\}/);
  assert.match(pandas, /df = df\.merge\(_tf_lookup, on="_tf_key", how="left", validate="many_to_one"\)/);
  assert.match(pandas, /df\["score"\] = pd\.to_numeric/);
  const polars = polarsRecipeScript(input as never).code;
  assert.match(polars, /\.unique\(subset="_tf_key", keep="first", maintain_order=True\)/);
  assert.match(polars, /how="left", validate="m:1"\)\.sort\("_tf_row"\)/);
});
