import assert from "node:assert/strict";
import { test } from "node:test";
import { ColumnData } from "../src/data/column.js";
import { analysisOutputNames, applyTransformOps, describeTransformOp, schemaAfter, type FlagOutliersOp } from "../src/data/transform-ops.js";

/** 300 ordinary rows and three that are far out on "amount"; row 10 has no amount. */
function table(): ColumnData[] {
  const id: string[] = [];
  const amount: string[] = [];
  const qty: string[] = [];
  for (let i = 0; i < 303; i++) {
    id.push(`r${i}`);
    const wobble = ((i * 7919) % 97) / 97;
    amount.push(i === 10 ? "" : i >= 300 ? String(5000 + i) : String(100 + wobble * 20));
    qty.push(String(5 + (((i * 104729) % 13) - 6) * 0.3));
  }
  return [ColumnData.create("id", id), ColumnData.create("amount", amount), ColumnData.create("qty", qty)];
}

const op = (extra: Partial<FlagOutliersOp> = {}): FlagOutliersOp => ({
  kind: "flagOutliers",
  method: "isolationForest",
  columns: [1, 2],
  contamination: 0.01,
  trees: 100,
  seed: 42,
  name: "is_outlier",
  values: "bool",
  ...extra,
});

test("the outlier step flags the far-out rows true, the rest false, and leaves a missing value empty", () => {
  const out = applyTransformOps("t", table(), [op()]);
  const flag = out.columns[3];
  assert.equal(flag.name, "is_outlier");
  for (const row of [300, 301, 302]) assert.equal(flag.raw[row], "true", `row ${row}`);
  assert.equal(flag.raw[10], "");
  assert.equal(flag.raw[0], "false");
  const flagged = flag.raw.filter((value) => value === "true").length;
  assert.ok(flagged >= 3 && flagged <= 4, `${flagged} flagged`);
});

test("1/0 values, a score, method agreement and a reason, each as its own column", () => {
  const out = applyTransformOps("t", table(), [op({ values: "number", scoreName: "outlier_score", methodsName: "outlier_methods", reasonName: "outlier_reason" })]);
  assert.deepEqual(out.columns.slice(3).map((column) => column.name), ["is_outlier", "outlier_score", "outlier_methods", "outlier_reason"]);
  assert.equal(out.columns[3].raw[301], "1");
  assert.equal(out.columns[3].raw[0], "0");
  assert.ok(Number(out.columns[4].raw[301]) > Number(out.columns[4].raw[0]));
  assert.match(out.columns[5].raw[301], /^[1-3] of 3$/);
  assert.match(out.columns[6].raw[301], /^amount high \(\+\d+(\.\d)? robust z\)$/);
  assert.equal(out.columns[6].raw[0], "", "a row that is not flagged has no reason");
});

test("both mode writes true/false and, next to it, 1/0", () => {
  const out = applyTransformOps("t", table(), [op({ values: "both" })]);
  assert.deepEqual(out.columns.slice(3).map((column) => column.name), ["is_outlier", "is_outlier_flag"]);
  const map: Record<string, string> = { true: "1", false: "0", "": "" };
  out.columns[3].raw.forEach((value, row) => assert.equal(out.columns[4].raw[row], map[value]));
  assert.equal(out.columns[4].raw[301], "1");
  const schema = schemaAfter([{ name: "id", numeric: false }], op({ values: "both" }));
  assert.deepEqual(schema.slice(1), [{ name: "is_outlier", numeric: false }, { name: "is_outlier_flag", numeric: true }]);
});

test("the same table gives the same flags (seeded), and the step describes itself", () => {
  const a = applyTransformOps("t", table(), [op()]).columns[3].raw;
  const b = applyTransformOps("t", table(), [op()]).columns[3].raw;
  assert.deepEqual(a, b);
  assert.match(describeTransformOp(op(), ["id", "amount", "qty"]), /Isolation Forest flags the top 1% of rows on “amount”, “qty”/);
  const schema = schemaAfter([{ name: "id", numeric: false }, { name: "amount", numeric: true }, { name: "is_outlier", numeric: false }], op({ scoreName: "outlier_score" }));
  assert.deepEqual(schema.map((c) => c.name), ["id", "amount", "is_outlier", "is_outlier (2)", "outlier_score"]);
});

test("with fewer than two usable columns the step leaves the table as it was", () => {
  const columns = table();
  const out = applyTransformOps("t", columns, [op({ columns: [1] })]);
  assert.equal(out.columns.length, columns.length);
});

test("the columns Cluster and Outlier steps add are named, so the Clusters page can leave them out", () => {
  const base = [{ name: "id", numeric: false }, { name: "amount", numeric: true }, { name: "qty", numeric: true }];
  const names = analysisOutputNames(base, [op({ values: "both", scoreName: "outlier_score" }), { kind: "drop", column: 0 }]);
  assert.deepEqual(names, ["is_outlier", "is_outlier_flag", "outlier_score"]);
});
