import { test } from "node:test";
import assert from "node:assert/strict";
import { rowsToCsv } from "../src/ui/chart-export.js";

test("chart CSV rows escape separators, quotes and newlines", () => {
  assert.equal(
    rowsToCsv([
      ["x", "y"],
      ["plain", "a,b"],
      ['quote"inside', "line\nbreak"],
    ]),
    'x,y\r\nplain,"a,b"\r\n"quote""inside","line\nbreak"',
  );
});

test("chart CSV rows keep spreadsheet formulas from running, and numbers as numbers", () => {
  assert.equal(
    rowsToCsv([
      ["label", "value"],
      ["=HYPERLINK(\"x\")", "-12.5"],
      ["@SUM(A1)", "+3"],
      ["-cmd|' /C calc'!A0", "1e3"],
    ]),
    "label,value\r\n\"'=HYPERLINK(\"\"x\"\")\",-12.5\r\n'@SUM(A1),+3\r\n'-cmd|' /C calc'!A0,1e3",
  );
});
