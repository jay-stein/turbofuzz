import { test } from "node:test";
import assert from "node:assert/strict";
import { rowMatcher } from "../src/ui/chart-peek.js";
import type { ColumnMeta } from "../src/worker/protocol.js";

const column = (name: string, type: ColumnMeta["type"], labels: string[] | null = null): ColumnMeta =>
  ({ name, type, numberLocale: "dot", dateOrder: "dmy", categories: labels === null ? null : { labels, counts: labels.map(() => 1) } }) as unknown as ColumnMeta;

const columns = [column("region", "category", ["North", "South"]), column("sales", "number"), column("date", "date"), column("note", "string")];
const rows = [
  ["North", "120", "2024-01-05", "Big order"],
  ["South", "80", "2024-02-10", "small"],
  ["North", "", "2024-03-01", ""],
];
const lit = (match: ((row: readonly string[]) => boolean) | null): number[] => rows.flatMap((row, i) => (match?.(row) === true ? [i] : []));

test("a bar's category lights the rows with that value", () => {
  assert.deepEqual(lit(rowMatcher([{ kind: "values", column: 0, code: 0 }], columns)), [0, 2]);
});

test("a bin lights the rows in its range, both ends included, as filtering to it does; an empty value is in none", () => {
  assert.deepEqual(lit(rowMatcher([{ kind: "range", column: 1, min: 80, max: 120 }], columns)), [0, 1]);
  assert.deepEqual(lit(rowMatcher([{ kind: "range", column: 1, min: 100, max: null }], columns)), [0]);
});

test("a date bin compares the dates, not their text", () => {
  const feb = Date.UTC(2024, 1, 1);
  const mar = Date.UTC(2024, 2, 1) - 1;
  assert.deepEqual(lit(rowMatcher([{ kind: "range", column: 2, min: feb, max: mar }], columns)), [1]);
});

test("a stacked bar's two parts must both hold, and words match inside text", () => {
  assert.deepEqual(lit(rowMatcher([{ kind: "values", column: 0, code: 0 }, { kind: "range", column: 1, min: 100, max: null }], columns)), [0]);
  assert.deepEqual(lit(rowMatcher([{ kind: "text", column: 3, query: "ORDER" }], columns)), [0]);
});

test("a mark that cannot be told from the shown text lights nothing rather than a guess", () => {
  assert.equal(rowMatcher([{ kind: "values", column: 0, code: 9 }], columns), null);
  assert.equal(rowMatcher([{ kind: "range", column: 3, min: 0, max: 1 }], columns), null);
  assert.equal(rowMatcher([{ kind: "values", column: 12, code: 0 }], columns), null);
});
