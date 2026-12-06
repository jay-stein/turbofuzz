import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedLevel, LookupIndex, NO_MATCH, editDistance } from "../src/data/join-match.js";
import { buildJoinProfile, joinCounts, pairVerdict, suggestJoinKeys, type PlanColumn } from "../src/data/join-plan.js";

const LOOKUP = ["C-01482", "C-00921", "C-00513", "C-00482", "C-01483", "Müller GmbH", "C-01482"];

test("each kind of key difference needs its own level, the design's examples one by one", () => {
  const cs = new LookupIndex(LOOKUP, true);
  const ci = new LookupIndex(LOOKUP, false);
  assert.equal(cs.match("C-01482").level, 0, "identical");
  assert.equal(ci.match("c-00921").level, 0, "capitals only, capitals ignored");
  assert.equal(cs.match("c-00921").level, NO_MATCH, "capitals only, capitals matter: never a typo either");
  assert.equal(cs.match("C-00921 ").level, 1, "a trailing space");
  assert.equal(cs.match("Muller GmbH").level, 1, "an accent");
  assert.equal(cs.match("C00513").level, 2, "a missing hyphen");
  assert.equal(cs.match("C-0O482").level, 3, "the letter O for a zero");
  const digit = cs.match("C-00514");
  assert.equal(digit.level, 4, "a different digit: only Loose");
  assert.equal(digit.risky, true);
  assert.equal(cs.match("C-01484").level, NO_MATCH, "one digit from both C-01482 and C-01483: no guess");
  assert.equal(cs.match("C-99999").level, NO_MATCH);
});

test("a key written twice in the look-up keeps its first row and is counted; ties between typos are no match", () => {
  const index = new LookupIndex(LOOKUP, true);
  assert.equal(index.duplicates, 1);
  assert.equal(index.match("C-01482").row, 0);
  // "C-0148" is one edit from both C-01482 and C-01483: no guess.
  assert.equal(index.match("C-0148").level, NO_MATCH);
});

test("a setting allows levels up to its own, and Strict / Normal / Loose step through the typo levels", () => {
  assert.equal(allowedLevel({ mode: "exact", caseSensitive: true, strictness: 1 }), 0);
  assert.equal(allowedLevel({ mode: "normal", caseSensitive: true, strictness: 1 }), 1);
  assert.deepEqual([0, 1, 2].map((s) => allowedLevel({ mode: "fuzzy", caseSensitive: true, strictness: s as 0 | 1 | 2 })), [2, 3, 4]);
  assert.equal(editDistance("c00482", "c0o482").distance, 1);
  assert.equal(editDistance("c01482", "c01428").distance, 1, "a transposition is one edit");
});

function column(name: string, raw: string[], type = "string"): PlanColumn {
  return { name, type, raw, isBlank: (row) => raw[row]!.trim() === "", distinct: new Set(raw).size };
}

test("the profile answers every setting: counts, reasons and gains add up to the rows", () => {
  const keys = ["C-01482", "C-01482", "c-00921", "C-00921 ", "C00513", "C-0O482", "C-00514", "C-77777", ""];
  const main = [column("customer_id", keys), column("revenue", keys.map((_, i) => String(i * 10)), "number")];
  const lookup = [column("customer_id", LOOKUP), column("segment", LOOKUP.map((_, i) => `S${i}`))];
  const profile = buildJoinProfile(main, 0, lookup, 0);
  assert.equal(profile.rows, 9);
  assert.equal(profile.blankRows, 1);
  assert.equal(profile.duplicatesCS, 1);
  const exact = joinCounts(profile, { mode: "exact", caseSensitive: true, strictness: 1 });
  assert.equal(exact.matchedRows, 2);
  assert.equal(exact.blankRows + exact.writtenRows + exact.typoRows + exact.notFoundRows, exact.unmatchedRows);
  assert.deepEqual([exact.writtenRows, exact.typoRows, exact.notFoundRows], [3, 2, 1]);
  const loose = joinCounts(profile, { mode: "fuzzy", caseSensitive: false, strictness: 2 });
  assert.equal(loose.matchedRows, 7);
  assert.equal(loose.riskyKeys, 1);
  assert.equal(loose.gainedRows, 5);
  assert.deepEqual(profile.missing, [{ key: "C-77777", rows: 1 }]);
  // One example per kind found, in order, and the verdict follows the setting.
  assert.deepEqual(profile.examples.map((p) => p.main), ["C-01482", "c-00921", "C-00921 ", "C00513", "C-0O482", "C-00514"]);
  const risky = profile.examples.at(-1)!;
  assert.equal(pairVerdict(risky, { mode: "fuzzy", caseSensitive: true, strictness: 1 }).matches, false);
  assert.deepEqual(pairVerdict(risky, { mode: "fuzzy", caseSensitive: true, strictness: 2 }), { matches: true, level: 4, risky: true });
  // The preview carries the look-up rows it shows.
  assert.ok(profile.preview.length >= 3);
  for (const row of profile.preview) if (row.cs.row >= 0) assert.ok(profile.lookupRows[row.cs.row] !== undefined);
});

test("the key pair is suggested: a unique look-up column whose values your table mostly holds", () => {
  const main = [column("order_id", ["O1", "O2", "O3", "O4"]), column("cust", ["C-1", "C-2", "c-3", "C-9"]), column("qty", ["1", "2", "3", "4"], "integer")];
  const lookup = [column("segment", ["A", "A", "B"]), column("customer_id", ["C-1", "C-2", "C-3"])];
  const [best] = suggestJoinKeys(main, lookup);
  assert.deepEqual(best, { main: 1, lookup: 1, share: 0.75 });
});
