import { test } from "node:test";
import assert from "node:assert/strict";
import { holdLevel, statCase } from "../src/ui/timeseries-answer.js";
import type { Stationarity } from "../src/data/timeseries/engine.js";

test("new data: good keeps half its edge, weaker keeps some, poor keeps none", () => {
  assert.equal(holdLevel(0.57, 0.26), "good"); // AirPassengers: better on the hidden year
  assert.equal(holdLevel(0.6, 0.79), "good"); // kept 0.21 of a 0.40 edge: over half
  assert.equal(holdLevel(0.6, 0.85), "weaker");
  assert.equal(holdLevel(0.6, 1.08), "poor"); // ice cream: lost the whole edge
  assert.equal(holdLevel(1.1, 0.9), "poor"); // no edge on the data it was picked on
  assert.equal(holdLevel(0.6, null), "untested");
});

const st = (o: Partial<Stationarity>): Stationarity => ({ kpss: 0.1, critical: 0.463, stationary: true, trendKpss: 0.05, trendCritical: 0.146, trendStationary: true, d: 0, D: 0, m: 12, strength: 0.2, ...o });

test("stationarity follows the differences needed, not the raw test a strong season fails", () => {
  assert.equal(statCase(st({})), "steady");
  // Ice cream: the raw level test fails because of the season; after the seasonal difference nothing more is needed.
  assert.equal(statCase(st({ kpss: 2.9, stationary: false, trendKpss: 1.1, trendStationary: false, D: 1, d: 0, strength: 0.93 })), "seasonal");
  assert.equal(statCase(st({ kpss: 1.2, stationary: false, trendStationary: true, d: 1 })), "trend");
  // AirPassengers: a seasonal and a plain difference, the airline model's (0,1,1)(0,1,1).
  assert.equal(statCase(st({ kpss: 4.3, stationary: false, trendStationary: true, D: 1, d: 1 })), "wanders");
  assert.equal(statCase(st({ kpss: 1.2, stationary: false, trendStationary: false, d: 1 })), "wanders");
});
