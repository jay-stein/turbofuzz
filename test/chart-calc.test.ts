import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultChartConfig } from "../src/ui/chart-builder.js";
import { calcLabel, calcPost, cleanPeriods } from "../src/ui/chart-calc.js";
import { spacingGrain } from "../src/ui/chart-card-data.js";

const weeks = (n: number): string => (n === 1 ? "week" : "weeks");

test("a chart saved with the old fixed rolling mean still runs over 7 periods", () => {
  const config = { ...defaultChartConfig(), valueCalc: "rolling7" as const };
  assert.deepEqual(calcPost(config), { op: "rolling", window: 7 });
  assert.equal(calcLabel(config, weeks), "Rolling mean of 7 weeks");
});

test("the Calc says its window, statistic and look-back in words", () => {
  const base = defaultChartConfig();
  assert.equal(calcLabel({ ...base, valueCalc: "rolling7", valueCalcWindow: 4, valueCalcStat: "sum" }, weeks), "Rolling sum of 4 weeks");
  assert.deepEqual(calcPost({ ...base, valueCalc: "rolling7", valueCalcWindow: 4, valueCalcStat: "sum" }), { op: "rolling", window: 4, stat: "sum" });
  assert.equal(calcLabel({ ...base, valueCalc: "diff" }, weeks), "Difference from the previous week");
  assert.equal(calcLabel({ ...base, valueCalc: "pctChange", valueCalcLag: 4 }, weeks), "% change from 4 weeks before");
  assert.deepEqual(calcPost({ ...base, valueCalc: "pctChange", valueCalcLag: 4 }), { op: "pctChange", lag: 4 });
  assert.equal(calcLabel({ ...base, valueCalc: "rank" }, weeks), "Rank");
  assert.equal(calcLabel(base, weeks), "");
  assert.equal(calcPost(base), undefined);
});

test("Auto never buckets time finer than the dates are apart", () => {
  assert.equal(spacingGrain(517, 18), "month", "18 monthly readings over 17 months");
  assert.equal(spacingGrain(546, 79), "week", "weekly readings");
  assert.equal(spacingGrain(1826, 21), "quarter", "quarterly readings over 5 years");
  assert.equal(spacingGrain(3653, 11), "year", "yearly readings over 10 years");
  assert.equal(spacingGrain(714, 120), "week", "every 6 days");
  assert.equal(spacingGrain(700, 701), "day", "daily readings");
  assert.equal(spacingGrain(700, 1), "day");
});

test("a typed window or look-back is kept whole and in range; the default is stored as unset", () => {
  assert.equal(cleanPeriods("4", 2, 7), 4);
  assert.equal(cleanPeriods("7", 2, 7), undefined);
  assert.equal(cleanPeriods("1", 2, 7), 2);
  assert.equal(cleanPeriods("3.9", 1, 1), 3);
  assert.equal(cleanPeriods("99999", 1, 1), 1000);
  assert.equal(cleanPeriods("", 1, 1), undefined);
  assert.equal(cleanPeriods("abc", 1, 1), undefined);
});
