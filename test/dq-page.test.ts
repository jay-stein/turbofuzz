import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { ColumnData } from "../src/data/column.js";
import { IMPACT, TITLES, maskToWords, percentLabel, plural, pointsLabel } from "../src/data/dq-copy.js";
import { buildColumnHealth, buildIssues, type PageIssue } from "../src/data/dq-issues.js";
import { computeDQScore, overallIfPassed, pointsIfPassed } from "../src/data/score.js";
import { captureBaseline } from "../src/data/dq-baseline.js";
import { nearDuplicateFinding } from "../src/data/near-duplicates.js";
import type { DatasetStats } from "../src/data/stats.js";
import { QualityPage } from "../src/ui/quality-page.js";
import { buildCleanHero, groupIssues } from "../src/ui/quality-layout.js";
import { renderDistCompare } from "../src/ui/dist-compare.js";
import { openFixPreview } from "../src/ui/fix-preview-dialog.js";
import type { ColumnMeta } from "../src/worker/protocol.js";

function setupDom(): Window {
  const window = new Window();
  const globals = globalThis as Record<string, unknown>;
  globals.window = window;
  globals.document = window.document;
  globals.HTMLElement = window.HTMLElement;
  globals.MutationObserver = window.MutationObserver;
  return window;
}

const rows = (n: number, make: (i: number) => string): string[] => Array.from({ length: n }, (_, i) => make(i));

function metaOf(column: ColumnData): ColumnMeta {
  return {
    name: column.name,
    type: column.type,
    numberLocale: column.numberLocale,
    dateOrder: column.dateOrder,
    stats: column.stats,
    anomalyCounts: { values: 0, lengths: 0 },
    similarGroups: 0,
    categories: null,
    histogram: null,
    valueFence: null,
    lengthFence: null,
    nullPolicy: { extra: [], keep: [] },
    nullTokens: [...column.nullTokens],
    suggestions: column.suggestions,
    typeDowngrade: column.typeDowngrade,
    conformance: column.conformance,
    semantic: column.semantic,
    variants: column.type === "string" ? column.spellingVariants() : null,
  };
}

const stats = (rowsCount: number): DatasetStats => ({
  duplicateRows: 0, duplicateGroups: 0, rowsInDuplicateGroups: 0, emptyRows: 0, rowsWithNulls: 0,
  totalNullCells: 0, totalCells: rowsCount, valueAnomalyRows: 0, lengthAnomalyRows: 0, computeMs: 1,
});

/** Dataset-B style status: three spellings plus two placeholders. */
function messy(n = 400): ColumnMeta[] {
  const status = ColumnData.create(
    "status",
    rows(n, (i) => (i < 40 ? "N/A" : i < 80 ? "-" : ["ACTIVE", "active", "Active", "pending"][i % 4])),
  );
  // Enough distinct values that status is text (variants are computed for text columns).
  const spread = ColumnData.create("note", rows(n, (i) => `Item ${i}`));
  const id = ColumnData.create("id", rows(n, (i) => String(i)));
  const metas = [id, status, spread].map(metaOf);
  // Variants for a short category column come from its labels in the worker; mirror that here.
  const labels = new Map<string, number>();
  for (const value of status.raw) if (!status.isNull(value)) labels.set(value, (labels.get(value) ?? 0) + 1);
  metas[1] = { ...metas[1], variants: variantsFrom(labels) };
  return metas;
}

import { spellingVariants } from "../src/data/variants.js";
function variantsFrom(labels: Map<string, number>) {
  return spellingVariants([...labels.keys()], [...labels.values()]);
}

test("copy templates handle plurals, zero, rounding and never print undefined", () => {
  assert.equal(pointsLabel(1), "+1 pt");
  assert.equal(pointsLabel(8.34), "+8.3 pts");
  assert.equal(pointsLabel(0.04), "+0 pts");
  assert.equal(percentLabel(0, 100), "0%");
  assert.equal(percentLabel(1, 1000), "<1%");
  assert.equal(percentLabel(1045, 1240), "84%");
  assert.equal(plural(1, "row", "rows"), "row");
  const lines = [
    IMPACT.variants("status", 8, 3),
    IMPACT.placeholders(312, ["N/A", "-"]),
    IMPACT.placeholders(1, ["N/A"]),
    IMPACT.unreadable(1),
    IMPACT.unreadable(56),
    IMPACT.empty(1, 1),
    IMPACT.duplicates(40),
    IMPACT.offFormat(155),
    TITLES.variants("status", 8, 3),
    TITLES.unreadable("age", 1, "Integer"),
  ];
  for (const line of lines) assert.ok(!/undefined|NaN|null/.test(line), line);
  assert.equal(IMPACT.variants("status", 8, 3), "A pivot by “status” shows 8 groups instead of 3.");
  assert.equal(IMPACT.placeholders(1, ["N/A"]), "1 cell says “N/A” instead of being empty.");
  assert.equal(IMPACT.unreadable(1), "1 value is read as text, so sums and charts skip it.");
});

test("masks are described in words, never shown raw", () => {
  assert.equal(maskToWords("A A"), "letters, a space, letters");
  assert.equal(maskToWords("9-9"), "digits, a dash, digits");
  assert.equal(maskToWords("A@A.A"), "letters, an at sign, letters, a dot, letters");
  assert.equal(maskToWords("A~9"), "letters, “~”, digits");
});

test("one issue list: spellings to standardise and junk text are separate issues, fixes first, points on fixes only", () => {
  const metas = messy();
  const score = computeDQScore(metas, stats(400), 400);
  const issues = buildIssues({ score, metas, rowCount: 400, review: [], sensitiveColumns: new Set() });
  const status = issues.find((issue) => issue.id === "variants.1");
  assert.ok(status !== undefined, issues.map((i) => i.id).join(","));
  assert.match(status.title, /^“status” has 3 spellings of 1 value$/);
  assert.equal(status.severity, "fix");
  assert.ok((status.points ?? 0) > 0);
  assert.deepEqual(status.fixes.map((fix) => fix.kind), ["standardise"]);
  assert.equal(status.batchSafe, true);
  // The junk text in the same column is its own issue, under Junk data.
  const junk = issues.filter((i) => i.id === "placeholders.1");
  assert.equal(junk.length, 1, issues.map((i) => i.id).join(","));
  assert.equal(junk[0]!.kind, "placeholders");
  assert.equal(junk[0]!.rows, 80);
  // Each card's before/after bars show only its own problem.
  const labels = (rows: readonly { cls: string }[] | undefined) => (rows ?? []).map((row) => row.cls);
  assert.ok(!labels(status.dist?.now).includes("placeholder"), JSON.stringify(status.dist));
  assert.ok(!labels(status.dist?.after).includes("placeholder"), JSON.stringify(status.dist));
  assert.deepEqual([...new Set(labels(junk[0]!.dist?.now))], ["placeholder"]);
  assert.deepEqual(junk[0]!.fixes.map((fix) => fix.kind), ["placeholders"]);
  // Dist: kept spellings are targets, merged ones variants; the junk card's 80 cells become empty.
  const classes = new Set(status.dist?.now.map((row) => row.cls));
  assert.ok(classes.has("target") && classes.has("variant"));
  assert.equal(junk[0]!.dist?.after.find((row) => row.cls === "placeholder")?.count, 80);
  // Ordering: fix before review before info, then by points.
  const severities = issues.map((i) => i.severity);
  assert.deepEqual(severities, [...severities].sort((a, b) => ["fix", "review", "info"].indexOf(a) - ["fix", "review", "info"].indexOf(b)));
  for (const issue of issues) {
    if (issue.severity !== "fix") assert.equal(issue.points, null, issue.id);
    for (const text of [issue.title, issue.evidence, issue.impact ?? ""]) assert.ok(!/undefined/.test(text));
  }
});

test("a refused conversion is a review item with no points, never a fix", () => {
  const raw = rows(1000, (i) => (i < 120 ? "n0pe" : String((i % 5) + 1)));
  const metas = [metaOf(ColumnData.create("Quantity", raw))];
  const score = computeDQScore(metas, stats(1000), 1000);
  const issues = buildIssues({ score, metas, rowCount: 1000, review: [], sensitiveColumns: new Set() });
  const issue = issues.find((i) => i.kind === "unreadable");
  assert.equal(issue?.severity, "review");
  assert.equal(issue?.points, null);
  assert.deepEqual(issue?.fixes, []);
});

test("example values of a possibly sensitive column are masked", () => {
  const raw = rows(300, (i) => (i % 10 === 0 ? `bad@@host${i}.com` : `user${i}@example.com`));
  const column = ColumnData.create("email", raw);
  const metas = [{ ...metaOf(column), pattern: { mask: "A@A.A", share: 0.9, total: 300, offCount: 30, examples: ["bad@@host0.com"] } }];
  const score = computeDQScore(metas, stats(300), 300);
  const plain = buildIssues({ score, metas, rowCount: 300, review: [], sensitiveColumns: new Set() });
  const masked = buildIssues({ score, metas, rowCount: 300, review: [], sensitiveColumns: new Set([0]) });
  assert.equal(plain.find((i) => i.kind === "offFormat")?.examples[0], "bad@@host0.com");
  assert.equal(masked.find((i) => i.kind === "offFormat")?.examples[0], "b***@host0.com");
  assert.match(plain.find((i) => i.kind === "offFormat")?.evidence ?? "", /letters, an at sign/);
});

test("column health: worst first, clean last, at most two chips", () => {
  const metas = messy();
  const score = computeDQScore(metas, stats(400), 400);
  const issues = buildIssues({ score, metas, rowCount: 400, review: [], sensitiveColumns: new Set([1]) });
  const health = buildColumnHealth(metas, issues, 400, new Set([1]));
  assert.equal(health[0].name, "status");
  assert.ok(health[0].fixShare > 0);
  assert.ok(health.at(-1)!.chips.length === 0 || health.at(-1)!.fixRows === 0);
  for (const card of health) assert.ok(card.chips.length + (card.sensitive ? 1 : 0) <= 2, card.name);
  const shares = health.map((card) => card.fixShare + card.reviewShare + card.cleanShare);
  for (const total of shares) assert.ok(Math.abs(total - 1) < 1e-9);
});

test("dist compare caps rows, labels bars for screen readers and never animates", () => {
  const window = setupDom();
  const many = Array.from({ length: 12 }, (_, i) => ({ label: `v${i}`, count: 12 - i, cls: i === 0 ? ("target" as const) : ("variant" as const) }));
  const node = renderDistCompare({ now: many, after: [{ label: "v0", count: 78, cls: "target" }] }) as unknown as HTMLElement;
  void window;
  assert.equal(node.querySelectorAll(".dist-group")[0].querySelectorAll(".dist-row").length, 8);
  assert.match(node.querySelector(".dist-more")?.textContent ?? "", /\+4 more/);
  const labels = [...node.querySelectorAll("[role='img']")].map((bar) => bar.getAttribute("aria-label") ?? "");
  assert.match(labels[1], /v1: 11 rows, will merge into v0/);
  assert.ok(!node.innerHTML.includes("animation"));
});

test("the fix preview applies only what is ticked", async () => {
  const window = setupDom();
  const metas = messy();
  const score = computeDQScore(metas, stats(400), 400);
  const issues = buildIssues({ score, metas, rowCount: 400, review: [], sensitiveColumns: new Set() }).filter((i) => i.id === "variants.1");
  const result = openFixPreview(issues);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const doc = (globalThis as Record<string, unknown>).document as Window["document"];
  assert.match(doc.querySelector(".fix-preview-lines")?.textContent ?? "", /→/);
  assert.match(doc.querySelector(".cast-summary")?.textContent ?? "", /1 fix/);
  const box = doc.querySelector(".fix-preview-head input") as unknown as { checked: boolean; dispatchEvent(e: unknown): void };
  box.checked = false;
  box.dispatchEvent(new window.Event("change"));
  const apply = doc.querySelector(".fix-preview-modal .primary") as unknown as { disabled: boolean; click(): void };
  assert.equal(apply.disabled, true, "nothing ticked, nothing to apply");
  box.checked = true;
  box.dispatchEvent(new window.Event("change"));
  apply.click();
  assert.deepEqual(await result, [issues[0].id]);
});

function page(callbacks: Partial<ConstructorParameters<typeof QualityPage>[1]> = {}) {
  const window = setupDom();
  const host = window.document.createElement("div");
  const quality = new QualityPage(host as unknown as HTMLElement, {
    onFilter: () => {},
    onExport: () => Promise.resolve(true),
    ...callbacks,
  });
  return { host, quality };
}

function input(metas: ColumnMeta[], issues: PageIssue[], extra: Record<string, unknown> = {}) {
  const n = metas[0].stats.nulls + 400;
  void n;
  return {
    score: computeDQScore(metas, stats(400), 400),
    rowCount: 400,
    stats: stats(400),
    columnNames: metas.map((m) => m.name),
    issues,
    datasetKey: "a",
    ...extra,
  };
}

test("under its issues, Clean keeps what the report held: before and after, sensitive, rules, history, all checks and the exports", () => {
  const metas = messy();
  const score = computeDQScore(metas, stats(400), 400);
  const issues = buildIssues({ score, metas, rowCount: 400, review: [], sensitiveColumns: new Set() });
  const exported: string[] = [];
  const { host, quality } = page({ onExport: async (kind) => { exported.push(kind); return true; }, onExceptions: async () => undefined });
  quality.render(input(metas, issues) as never);
  const details = host.querySelector(".cl-details");
  assert.ok(details !== null, "the details follow the issues");
  const order = [...host.children].map((node) => node.className);
  assert.ok(order.indexOf("cl-details") > order.indexOf("cl-panel"), "after the issue list");
  assert.deepEqual(
    [...details.querySelectorAll("[role='tab']")].map((tab) => tab.textContent),
    ["Before and after", "Sensitive", "Rules", "History", "All checks"],
  );
  assert.equal(details.querySelector("[role='tab'][aria-selected='true']")?.textContent, "Before and after");
  (details.querySelector("[data-qp='html-report']") as unknown as HTMLButtonElement).click();
  assert.deepEqual(exported, ["html"]);
  assert.ok(details.querySelector("[data-qp='exceptions']") !== null);
  assert.ok(details.querySelector("[data-qp='copy-report']") !== null);
  assert.equal(host.querySelector(".qp-hero2, .qp-tiles, .qp-strip"), null, "the report's header, tiles and column strip are gone");

  // "How it's scored" lands on All checks with the weights and bands open.
  quality.openScoreDetails();
  assert.equal(host.querySelector("[role='tab'][aria-selected='true']")?.textContent, "All checks");
  assert.ok(host.querySelector(".qp-settings:not(.hidden)") !== null);
});

test("Fix all safe on the Clean page applies via the callback, lists the fix under Fixed this session and undo restores it", async () => {
  const metas = messy();
  const score = computeDQScore(metas, stats(400), 400);
  const issues = buildIssues({ score, metas, rowCount: 400, review: [], sensitiveColumns: new Set() });
  let undone = 0;
  const seen: string[][] = [];
  const { host, quality } = page({
    onFixIssues: async (picked) => {
      seen.push(picked.map((issue) => issue.id));
      return { items: picked.map((issue) => ({ id: issue.id, undo: () => { undone++; } })) };
    },
  });
  quality.render(input(metas, issues) as never);
  const primary = host.querySelector("[data-qp='fix-all-safe']") as unknown as HTMLButtonElement;
  // The spellings and the junk text in "status" are two safe fixes.
  assert.match(primary.textContent ?? "", /^Fix all 2…$/);
  primary.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(seen.map((ids) => [...ids].sort()), [["placeholders.1", "variants.1"]]);
  assert.match(host.querySelector(".qp-fixed")?.textContent ?? "", /Fixed this session/);
  assert.match(host.querySelector(".qp-fixed-row")?.textContent ?? "", /status/);
  let undo = host.querySelector(".qp-fixed-row button") as unknown as HTMLButtonElement | null;
  while (undo !== null) {
    undo.click();
    undo = host.querySelector(".qp-fixed-row button") as unknown as HTMLButtonElement | null;
  }
  assert.equal(undone, 2);
  assert.equal(host.querySelector(".qp-fixed"), null, "undo removes it from the fixed list");

  // A new file clears the list.
  quality.render(input(metas, issues, { datasetKey: "b" }) as never);
  assert.equal(host.querySelector(".qp-fixed"), null);
});

test("tabs follow the ARIA pattern and arrow keys move between them", () => {
  const metas = messy();
  const { host, quality } = page();
  quality.render(input(metas, []) as never);
  const tabs = [...host.querySelectorAll("[role='tab']")] as unknown as HTMLButtonElement[];
  assert.equal(host.querySelector("[role='tablist']")?.getAttribute("aria-label"), "Data quality sections");
  assert.equal(tabs.filter((tab) => tab.getAttribute("aria-selected") === "true").length, 1);
  assert.equal(tabs[0].getAttribute("tabindex"), "0");
  assert.equal(tabs[1].getAttribute("tabindex"), "-1");
  assert.equal(host.querySelector("[role='tabpanel']")?.getAttribute("aria-labelledby"), "qp-tab-compare");
  const KeyboardEventCtor = (globalThis as unknown as { window: Window }).window.KeyboardEvent;
  tabs[0].dispatchEvent(new KeyboardEventCtor("keydown", { key: "ArrowRight", bubbles: true }) as unknown as Event);
  const after = [...host.querySelectorAll("[role='tab']")] as unknown as HTMLButtonElement[];
  assert.equal(after[1].getAttribute("aria-selected"), "true");
});

test("clean data shows a calm empty state with a link to every check", () => {
  const column = ColumnData.create("id", rows(300, (i) => String(i)));
  const metas = [metaOf(column)];
  const clean = page();
  clean.quality.render(input(metas, []) as never);
  assert.match(clean.host.querySelector(".qp-empty-state")?.textContent ?? "", /No issues found across \d+ checks/);
  assert.match(clean.host.querySelector(".cl-sub")?.textContent ?? "", /Nothing left to fix or review/);
  assert.equal(clean.host.querySelector("[data-qp='fix-all-safe']"), null);
  // "See every check" opens All checks below.
  const every = [...clean.host.querySelectorAll(".qp-empty-state button")].find((node) => node.textContent === "See every check") as unknown as HTMLButtonElement;
  every.click();
  assert.equal(clean.host.querySelector("[role='tab'][aria-selected='true']")?.textContent, "All checks");
});

test("issues are grouped by the kind of work, each group a card that opens", () => {
  const metas = Array.from({ length: 30 }, (_, i) => metaOf(ColumnData.create(`c${i}`, rows(60, (r) => String(r)))));
  const kinds = ["variants", "variants", "placeholders", "empty", "empty", "empty", "duplicates", "other"] as const;
  const issues: PageIssue[] = kinds.map((kind, i) => ({
    id: `x${i}`, severity: kind === "other" ? "info" : kind === "empty" ? "review" : "fix", kind, column: i, columnName: `c${i}`,
    title: `Issue ${i}`, evidence: "evidence", impact: null, points: kind === "variants" ? 1 : null, examples: [], dist: null,
    fixes: [], fixLabel: null, batchSafe: false, rows: 10 - i,
  }));
  const { host, quality } = page();
  quality.render(input(metas, issues) as never);
  const groups = [...host.querySelectorAll(".qp-group")].map((node) => node.getAttribute("data-group"));
  // The groups with something to fix first (by rows), then review, then info.
  assert.deepEqual(groups, ["standardise", "junk", "duplicates", "empty", "review"]);
  // Step 1 (the first kind of work) is open; the rest wait their turn.
  assert.equal(host.querySelectorAll(".issue-card").length, 2, "only the step to do now starts open");
  assert.equal(host.querySelector(".qp-group[data-group='standardise'] .qp-group-head")?.getAttribute("aria-expanded"), "true");
  const empty = host.querySelector(".qp-group[data-group='empty']")!;
  assert.match(empty.textContent ?? "", /Fill the gaps3/);
  assert.match(empty.textContent ?? "", /3 to review/);
  (empty.querySelector(".qp-group-head") as unknown as HTMLButtonElement).click();
  assert.equal(host.querySelectorAll(".issue-card").length, 5);
  assert.equal(empty.querySelector(".qp-group-head")?.getAttribute("aria-expanded"), "true");
  (host.querySelector(".qp-expand-all") as unknown as HTMLButtonElement).click();
  assert.equal(host.querySelectorAll(".issue-card").length, 8);
  (host.querySelector(".qp-expand-all") as unknown as HTMLButtonElement).click();
  assert.equal(host.querySelectorAll(".issue-card").length, 0);
});

test("the rows that fail a check read N of TOTAL and filter the table on click", () => {
  const metas = messy();
  let shown = 0;
  const { host, quality } = page({ onShowAffectedRows: () => { shown++; } });
  quality.render(input(metas, [], { rowsAffected: { count: 1045, total: 1240 } }) as never);
  const button = host.querySelector("[data-qp='affected-rows']") as unknown as HTMLButtonElement;
  assert.match(button.textContent ?? "", /Show the 1,045 of 1,240 rows that fail a check/);
  button.click();
  assert.equal(shown, 1);
  // Still counting, or nothing fails: no button.
  quality.render(input(metas, [], { rowsAffected: undefined }) as never);
  assert.equal(host.querySelector("[data-qp='affected-rows']"), null);
  quality.render(input(metas, [], { rowsAffected: { count: 0, total: 1240 } }) as never);
  assert.equal(host.querySelector("[data-qp='affected-rows']"), null);
});

test("no raw masks, internal ids or undefined appear in the visible text", () => {
  const metas = messy();
  const score = computeDQScore(metas, stats(400), 400);
  const issues = buildIssues({ score, metas, rowCount: 400, review: [], sensitiveColumns: new Set() });
  const { host, quality } = page();
  quality.render(input(metas, issues) as never);
  const text = host.textContent ?? "";
  assert.ok(!/undefined|NaN/.test(text));
  assert.ok(!/\bA A\b|\b9-9\b|\bA9\b/.test(text), "no raw character masks");
  assert.ok(!/variants\.\d|consistency\.|validity\./.test(text), "no internal check ids");
});

test("points are exact: with no checks passed the score is unchanged, and fixing a group adds what re-scoring gives", () => {
  const metas = messy();
  const score = computeDQScore(metas, stats(400), 400);
  assert.ok(score.overall !== null);
  assert.ok(Math.abs((overallIfPassed(score, new Set()) ?? 0) - score.overall) < 1e-9);
  const issues = buildIssues({ score, metas, rowCount: 400, review: [], sensitiveColumns: new Set() });
  const ids = new Set(issues.flatMap((issue) => (issue.check === undefined ? [] : [issue.check.id])));
  const gain = pointsIfPassed(score, ids);
  assert.ok(gain > 0);
  assert.ok(Math.abs(score.overall + gain - (overallIfPassed(score, ids) ?? 0)) < 1e-9);
  assert.equal(pointsIfPassed(score, new Set()), 0);
});

test("the Clean page sets the score against the raw load and counts the kinds of work cleaned", () => {
  const metas = messy();
  const score = computeDQScore(metas, stats(400), 400);
  const issues = buildIssues({ score, metas, rowCount: 400, review: [], sensitiveColumns: new Set() });
  const present = groupIssues(issues.filter((issue) => issue.severity !== "info")).map((entry) => entry.group.id);
  assert.ok(present.length > 0);
  const baseline = captureBaseline({ score, metas, rowCount: 400, rowsAffected: 80, duplicateRows: 0, groups: [...present, "duplicates", "dates"], issues: issues.length });
  assert.equal(baseline.columns.length, metas.length);
  assert.equal(baseline.emptyCells, metas.reduce((sum, meta) => sum + meta.stats.nulls, 0));
  const { host, quality } = page();
  quality.render(input(metas, issues, { baseline: { ...baseline, overall: (score.overall ?? 0) - 5 } }) as never);
  assert.match(host.querySelector(".cl-score-facts")?.textContent ?? "", /Raw load \d+\.\d/);
  assert.match(host.querySelector(".cl-legend")?.textContent ?? "", /Gained by cleaning \+5\.0/);
  // Duplicates and dates were found at load and are no longer on the page: two steps done.
  assert.equal(host.querySelector(".cl-progress-text")?.textContent, `2 of ${present.length + 2} steps done`);
  assert.deepEqual([...host.querySelectorAll(".cl-step")].map((node) => node.className.replace("cl-step ", "")), [...present.map((_, i) => (i === 0 ? "current" : "todo")), "done", "done"]);
  // A finished step stays on the page as a ticked row instead of vanishing.
  assert.deepEqual([...host.querySelectorAll(".qp-group-done")].map((node) => node.getAttribute("data-group")), ["duplicates", "dates"]);
  assert.match(host.querySelector(".cl-next")?.textContent ?? "", new RegExp(`Step 1 of ${present.length + 2}`));
  assert.ok(host.querySelector(".cl-bar")?.getAttribute("aria-label")?.startsWith("Score "));
});

test("Smart Deduplicate: the same record under two ids is a scored fix, spotlit on Clean, with a remove action", () => {
  const metas = messy();
  const score = computeDQScore(metas, stats(400), 400, { nearDuplicates: { rows: 16, groups: 8, ignored: "“id”" } });
  const finding = nearDuplicateFinding(metas, [0], [1, 2], 16, 8)!;
  const issues = buildIssues({ score, metas, rowCount: 400, review: [finding], sensitiveColumns: new Set() });
  const smart = issues.find((issue) => issue.kind === "smartDuplicates");
  assert.ok(smart !== undefined);
  assert.equal(smart.severity, "fix");
  assert.ok((smart.points ?? 0) > 0);
  assert.deepEqual(smart.dedupe?.ignore, [0]);
  assert.equal(issues.filter((issue) => issue.finding?.id === finding.id).length, 1, "listed once, not again under To review");
  assert.equal(groupIssues([smart])[0]?.group.id, "duplicates");
  const removed: [number[], string, number][] = [];
  const { host, quality } = page({ onDedupe: (ignore, keep, rows) => removed.push([ignore, keep, rows]) });
  quality.render(input(metas, issues, { score }) as never);
  assert.match(host.querySelector("[data-qp='smart-spotlight']")?.textContent ?? "", /16 rows are the same record twice/);
  (host.querySelector("[data-qp='smart-open']") as unknown as HTMLButtonElement).click();
  const card = host.querySelector(".issue-card.issue-smart")!;
  (card.querySelector("[data-qp='dedupe-keep']") as unknown as HTMLSelectElement).value = "last";
  (card.querySelector("[data-qp='dedupe']") as unknown as HTMLButtonElement).click();
  assert.deepEqual(removed, [[[0], "last", 16]]);
});

test("a score above the good line that reads fair says why, on the Clean page too", () => {
  setupDom();
  const base = { overall: 90.3, band: "fair" as const, bandWord: "fair", raw: 90.3, potential: null, bandFair: 75, bandGood: 90, fixCount: 1, reviewCount: 0, safeCount: 0, steps: [], next: null, finished: null };
  const noop = (): void => undefined;
  const actions = { fixAllSafe: noop, fixNext: noop, openNext: noop, openStep: noop, openReport: noop };
  const held = buildCleanHero({ ...base, bandReason: "Fair because “notes” is 62% empty" }, actions);
  assert.equal(
    held.querySelector("[data-qp='band-reason']")?.textContent,
    "Fair because “notes” is 62% empty, even though 90.3 is above 90. One column that bad holds the band down until it is fixed.",
  );
  assert.equal(buildCleanHero({ ...base, band: "good", bandWord: "good", bandReason: null }, actions).querySelector("[data-qp='band-reason']"), null, "nothing to explain");
  const rows = buildCleanHero({ ...base, band: "poor", bandWord: "poor", bandReason: "Poor because 52% of rows (51,742) have a value that fails a check", bandCapRows: true }, actions);
  assert.equal(
    rows.querySelector("[data-qp='band-reason']")?.textContent,
    "Poor because 52% of rows (51,742) have a value that fails a check, even though 90.3 is above 90. The number counts cells; the band counts rows, and holds until those rows are fixed or marked Not a problem.",
  );
});

test("finishing a step says so and names the next; finishing the last says all done with the score gained", () => {
  const metas = messy();
  const issue = (id: string, kind: PageIssue["kind"]): PageIssue => ({ id, severity: "fix", kind, column: 0, columnName: "c", title: id, evidence: "e", impact: null, points: null, examples: [], dist: null, fixes: [], fixLabel: null, batchSafe: false, rows: 5 });
  const junk = issue("p.0", "placeholders");
  const dates = issue("d.0", "dateFormat");
  const baseline = { ...captureBaseline({ score: computeDQScore(metas, stats(400), 400), metas, rowCount: 400, rowsAffected: 10, duplicateRows: 0, groups: ["junk", "dates"], groupIssues: { junk: ["p.0"], dates: ["d.0"] }, issues: 2 }), overall: 60 };
  const { host, quality } = page();
  quality.render(input(metas, [junk, dates], { baseline }) as never);
  assert.equal(host.querySelector("[data-qp='clean-flash']"), null, "nothing finished yet");
  assert.equal(host.querySelector(".cl-step.current")?.getAttribute("data-step"), "junk");
  quality.render(input(metas, [dates], { baseline }) as never);
  assert.equal(host.querySelector("[data-qp='clean-flash']")?.textContent, "✓ Junk data done. Next: Dates.");
  assert.equal(host.querySelector(".cl-step.current")?.getAttribute("data-step"), "dates");
  assert.equal(host.querySelector(".qp-group[data-group='dates'] .qp-group-head")?.getAttribute("aria-expanded"), "true", "the next step opens");
  quality.render(input(metas, [], { baseline }) as never);
  const done = host.querySelector("[data-qp='clean-done']")?.textContent ?? "";
  assert.match(done, /All 2 steps done/);
  assert.match(done, /Score 60\.0 at load, \d+\.\d now \(\+\d+\.\d\)/);
  assert.equal(host.querySelector("[data-qp='fix-next']"), null);
});

test("Fill the gaps offers the fills that suit each column, says what the chosen one does, and fills on request", () => {
  const metas = messy();
  const score = computeDQScore(metas, stats(400), 400);
  const issues = buildIssues({ score, metas, rowCount: 400, review: [], sensitiveColumns: new Set() });
  const filled: [number, string][] = [];
  const { host, quality } = page({
    fillChoices: () => [
      { id: "median", label: "Median", note: "The median fills every gap." },
      { id: "knn", label: "Estimate from similar rows (KNN)…", note: "Estimated from the most similar rows." },
    ],
    onFill: (column, choice) => filled.push([column, choice]),
  });
  const empty: PageIssue = { id: "empty.1", severity: "review", kind: "empty", column: 1, columnName: "spend", title: "“spend” has 10 empty cells", evidence: "10 of 400", impact: null, points: null, examples: [], dist: null, fixes: [], fixLabel: "Review empties", batchSafe: false, rows: 10 };
  quality.render(input(metas, [...issues, empty]) as never);
  (host.querySelector(".qp-group[data-group='empty'] .qp-group-head") as unknown as HTMLButtonElement).click();
  const card = host.querySelector("[data-issue='empty.1']")!;
  const select = card.querySelector("[data-qp='fill-method']") as unknown as HTMLSelectElement;
  assert.deepEqual([...select.querySelectorAll("option")].map((option) => option.textContent), ["Median", "Estimate from similar rows (KNN)…"]);
  assert.equal(card.querySelector(".issue-fill-note")?.textContent, "The median fills every gap.");
  assert.equal(card.querySelector(`label[for='${select.id}']`)?.textContent, "Fill empty cells with");
  select.value = "knn";
  select.dispatchEvent(new (globalThis as unknown as { window: Window }).window.Event("change") as unknown as Event);
  assert.equal(card.querySelector(".issue-fill-note")?.textContent, "Estimated from the most similar rows.");
  (card.querySelector("[data-qp='fill']") as unknown as HTMLButtonElement).click();
  assert.deepEqual(filled, [[1, "knn"]]);
});

test("fill choices follow the column type: free text gets no typical value or estimate, identifiers get none", async () => {
  const { cleanFillOptions } = await import("../src/ui/fill-menu.js");
  const ids = (meta: ColumnMeta): string[] => cleanFillOptions(meta).map((option) => option.id);
  const numeric = metaOf(ColumnData.create("spend", rows(50, (i) => (i % 5 === 0 ? "" : String(i * 3)))));
  assert.deepEqual(ids(numeric), ["median", "mean", "zero", "forward", "backward", "knn", "more"]);
  const category = metaOf(ColumnData.create("region", rows(60, (i) => (i % 6 === 0 ? "" : ["North", "South"][i % 2]!))));
  assert.equal(category.type, "category");
  assert.deepEqual(ids(category), ["mode", "unknown", "forward", "backward", "knn", "more"]);
  const text = { ...category, type: "string" as const };
  assert.deepEqual(ids(text), ["unknown", "forward", "backward", "more"]);
  assert.match(cleanFillOptions(text)[0]!.note, /Free text/);
  assert.deepEqual(ids({ ...category, type: "identifier" as const }), []);
});
