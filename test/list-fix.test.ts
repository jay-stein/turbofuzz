import { test } from "node:test";
import assert from "node:assert/strict";
import { buildListFixProfile, describeListFix, listFixMatch, planListFix, type ListFixProfile } from "../src/data/list-fix.js";
import type { JoinMatchSettings } from "../src/data/join-match.js";
import { describeRule, parseRulesFile, type Rule } from "../src/data/rules.js";

const LIST = ["CC-1000", "CC-2210", "CC-3150", "CC-4100", "CC-7731", "Müller"];
// Each failing value once per kind: capitals, accents, punctuation, a letter O for a zero, a digit, nothing close.
const COLUMN = [
  "CC-1000", "CC-1000", " CC-2210 ", "", "cc-2210", "cc-2210", "Muller", "CC3150", "CC3150", "CC3150",
  "CC-41O0", "CC-7730", "CC-9999", "CC-9999", "TBC",
];
const profile = (): ListFixProfile => buildListFixProfile("cost_centre", COLUMN, (row) => COLUMN[row]!.trim() === "", LIST);
const at = (mode: JoinMatchSettings["mode"], caseSensitive = false, strictness: 0 | 1 | 2 = 1): JoinMatchSettings => ({ mode, caseSensitive, strictness });

test("only values the rule fails are listed, trimmed and counted like the rule", () => {
  const p = profile();
  assert.equal(p.compared, 14);
  // " CC-2210 " passes once trimmed, as it does in the rule.
  assert.equal(p.failRows, 11);
  assert.deepEqual(p.entries.map((e) => [e.value, e.rows]), [
    ["CC3150", 3], ["cc-2210", 2], ["CC-9999", 2], ["CC-41O0", 1], ["CC-7730", 1], ["Muller", 1], ["TBC", 1],
  ]);
  assert.equal(p.listSize, 6);
  assert.ok(p.fuzzyAvailable);
});

test("each setting pairs what Join two tables would pair, and a digit change is flagged", () => {
  const p = profile();
  const pairs = (settings: JoinMatchSettings) =>
    p.entries.flatMap((e) => {
      const m = listFixMatch(e, settings);
      return m === null ? [] : [`${e.value}→${m.to}${m.risky ? "?" : ""}`];
    });
  assert.deepEqual(pairs(at("exact")), ["cc-2210→CC-2210"]);
  assert.deepEqual(pairs(at("exact", true)), []);
  assert.deepEqual(pairs(at("normal")), ["cc-2210→CC-2210", "Muller→Müller"]);
  assert.deepEqual(pairs(at("fuzzy", false, 0)), ["CC3150→CC-3150", "cc-2210→CC-2210", "Muller→Müller"]);
  assert.deepEqual(pairs(at("fuzzy")), ["CC3150→CC-3150", "cc-2210→CC-2210", "CC-41O0→CC-4100", "Muller→Müller"]);
  assert.deepEqual(pairs(at("fuzzy", false, 2)), ["CC3150→CC-3150", "cc-2210→CC-2210", "CC-41O0→CC-4100", "CC-7730→CC-7731?", "Muller→Müller"]);
  // Capitals mattering: "cc-2210" is another value and is never a typo of "CC-2210".
  assert.ok(!pairs(at("fuzzy", true, 2)).some((pair) => pair.startsWith("cc-2210")));
});

test("the plan recodes ticked pairs only: a digit change starts unticked, and the counts add up", () => {
  const p = profile();
  const loose = at("fuzzy", false, 2);
  const plan = planListFix(p, loose, new Map());
  assert.deepEqual(plan.pairs, [["CC3150", "CC-3150"], ["cc-2210", "CC-2210"], ["CC-41O0", "CC-4100"], ["Muller", "Müller"]]);
  assert.equal(plan.fixedRows, 7);
  assert.equal(plan.closeRows, 1);
  assert.equal(plan.noneRows, 3);
  assert.equal(plan.remaining, 4);
  assert.equal(plan.fixedRows + plan.closeRows + plan.noneRows, p.failRows);

  const ticked = planListFix(p, loose, new Map([["CC-7730", true], ["CC3150", false]]));
  assert.deepEqual(ticked.pairs.map(([from]) => from), ["cc-2210", "CC-41O0", "CC-7730", "Muller"]);
  assert.equal(ticked.remaining, 11 - 5);
  assert.equal(describeListFix("CC-7730", listFixMatch(p.entries[4]!, loose)!), "a digit differs: may be another value");
  assert.equal(describeListFix("CC3150", listFixMatch(p.entries[0]!, loose)!), "punctuation differs");
});

test("a profile shows the commonest failing values and counts the rest as not fixed", () => {
  const many = Array.from({ length: 5_003 }, (_, i) => `X-${i}`);
  const p = buildListFixProfile("code", many, () => false, ["ZZZZZZZZ"]);
  assert.equal(p.entries.length, 5_000);
  assert.equal(p.hiddenValues, 3);
  assert.equal(p.hiddenRows, 3);
  assert.equal(planListFix(p, at("fuzzy"), new Map()).noneRows, 5_003);
});

test("a list loaded from a file keeps where it came from, in the rules file too", () => {
  const rule: Rule = { id: "r1", type: "inList", column: "cost_centre", severity: "major", allowedFailure: 0.005, values: LIST, source: { name: "cost_centres.xlsx", sheet: "Codes", column: "code" } };
  assert.equal(describeRule(rule), "“cost_centre” is one of the 6 values in cost_centres.xlsx › Codes · code");
  const parsed = parseRulesFile(JSON.stringify({ version: 1, rules: [rule, { ...rule, type: "notNull" }] }));
  assert.ok(!("error" in parsed));
  assert.deepEqual(parsed.file.rules[0]!.source, rule.source);
  assert.deepEqual(parsed.file.rules[0]!.values, LIST);
  // Only a list rule keeps a source.
  assert.equal(parsed.file.rules[1]!.source, undefined);
});
