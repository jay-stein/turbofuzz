import { test } from "node:test";
import assert from "node:assert/strict";
import { growKey, growMode } from "../src/ui/chart-grow-in.js";
import type { ChartCardConfig } from "../src/ui/chart-card-types.js";
import type { RefAxis } from "../src/ui/chart-ref-lines.js";

const base = {
  kind: "bar",
  source: "",
  column: 2,
  x: -1,
  y: -1,
  groupColumn: -1,
  title: "",
  color: "#4f7cff",
} as unknown as ChartCardConfig;

const axis = (across: boolean): RefAxis => ({
  left: 120,
  top: 40,
  plotW: 400,
  plotH: 300,
  y: { min: 0, max: 10, from: 120, to: 520, across },
});

test("a chart is a new chart when its type, source or fields change, not its look", () => {
  const key = growKey(base);
  assert.equal(growKey({ ...base, title: "Sales", color: "#ff0000", topN: 5 } as ChartCardConfig), key);
  assert.notEqual(growKey({ ...base, kind: "line" }), key);
  assert.notEqual(growKey({ ...base, column: 3 }), key);
  assert.notEqual(growKey({ ...base, source: "view-1" }), key);
  assert.notEqual(growKey({ ...base, valueColumn: 4 }), key);
});

test("bars rise, bars on their side and lines come from the left, the rest fade, KPI and maps stay still", () => {
  assert.equal(growMode("bar", null), "up");
  assert.equal(growMode("histogram", axis(true)), "up");
  assert.equal(growMode("bar", axis(false)), "right");
  assert.equal(growMode("line", axis(true)), "right");
  assert.equal(growMode("scatter", null), "fade");
  assert.equal(growMode("treemap", null), "fade");
  assert.equal(growMode("kpi", null), null);
  assert.equal(growMode("map", null), null);
});
