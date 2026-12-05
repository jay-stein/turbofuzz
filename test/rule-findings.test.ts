import { test } from "node:test";
import assert from "node:assert/strict";
import type { ColumnData } from "../src/data/column.js";
import { computeRuleFindings, looksLikeTypo } from "../src/data/rule-findings.js";

/** Just the fields the findings read. */
function column(raw: string[]): ColumnData {
  return { raw, nullMask: { get: (row: number) => raw[row] === "" } } as unknown as ColumnData;
}

// 200 rows: city decides state. Two rows misspell California, one row files Portland under Maine (a real
// other Portland), and four rows leave the state blank.
const cities = ["Napa", "Sonoma", "Portland", "Salem"];
const states: Record<string, string> = { Napa: "California", Sonoma: "California", Portland: "Oregon", Salem: "Oregon" };
const city: string[] = [], state: string[] = [];
for (let i = 0; i < 200; i++) {
  const c = cities[i % 4]!;
  city.push(c);
  state.push(states[c]!);
}
state[0] = "Calfornia";
state[4] = "california ";
state[2] = "Maine";
for (const i of [10, 11, 13, 22]) state[i] = "";

const [f] = computeRuleFindings([column(city), column(state)], [{ determinant: 0, dependent: 1 }], Uint32Array.from({ length: 200 }, (_, i) => i));

test("a misspelling of the usual value is a fix; a different value is not", () => {
  assert.equal(f!.typoRows, 2);
  assert.deepEqual(f!.typos.map((t) => [t.key, t.odd, t.usual]).sort(), [["Napa", "Calfornia", "California"], ["Napa", "california", "California"]]);
  assert.equal(f!.otherRows, 1);
  assert.deepEqual(f!.others[0], { key: "Portland", usual: "Oregon", odd: "Maine", rows: 1 });
});

test("a rare value misspelling another key's value is a fix too, and says which value it looks like", () => {
  // California on five rows: common enough (5 times the odd value's one row) to be what Califronia meant.
  const c = ["Napa", "Napa", "Napa", "Napa", "Napa", "Salem", "Salem", "Salem", "Salem"];
  const s = ["California", "California", "California", "California", "California", "Oregon", "Oregon", "Oregon", "Califronia"];
  const [g] = computeRuleFindings([column(c), column(s)], [{ determinant: 0, dependent: 1 }], Uint32Array.from({ length: 9 }, (_, i) => i));
  assert.deepEqual(g!.typos, [{ key: "Salem", usual: "Oregon", odd: "Califronia", rows: 1, like: "California" }]);
  assert.equal(g!.otherRows, 0);
});

test("blanks the rule can fill, and how often it is right on rows it never saw", () => {
  assert.equal(f!.fillRows, 4);
  assert.deepEqual(f!.fills.find((x) => x.key === "Portland"), { key: "Portland", value: "Oregon", rows: 2 }, "rows 10 and 22");
  assert.ok(f!.fillAccuracy > 0.97 && f!.fillAccuracy < 1, `accuracy ${f!.fillAccuracy}`);
});

test("typos need some length and a close spelling", () => {
  assert.equal(looksLikeTypo("Untied States", "United States"), true);
  assert.equal(looksLikeTypo("NY", "NJ"), false);
  assert.equal(looksLikeTypo("Oregon", "Maine"), false);
  assert.equal(looksLikeTypo("SAN  JOSE", "San Jose"), true);
});
