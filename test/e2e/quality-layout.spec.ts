import { test, expect, type Page } from "@playwright/test";

function messyCustomers(): string {
  const statuses = ["ACTIVE", "active", "Active", "inactive", "Inactive", "pending", "N/A", "-"];
  const cities = ["Sydney", "sydney", "SYDNEY", "Melbourne", "Perth", "Hobart"];
  const lines = ["customer_id,full_name,email,status,city,age"];
  for (let i = 0; i < 600; i++) {
    const email = i % 14 === 0 ? "" : i % 24 === 0 ? `bad@@host${i}.com` : `user${i}@example.com`;
    const age = i % 80 === 0 ? "999" : String(18 + (i % 60));
    lines.push(
      [`C${100000 + i}`, `Ann Person${i % 400}`, email, statuses[(i * 7) % statuses.length], cities[(i * 5) % cities.length], age].join(","),
    );
  }
  return lines.join(String.fromCharCode(10));
}

async function loadCustomers(page: Page): Promise<void> {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "customers.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(messyCustomers()),
  });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
}

/** The Clean page with every group open. */
async function openClean(page: Page): Promise<void> {
  await loadCustomers(page);
  await page.getByRole("tab", { name: "Clean" }).click();
  await expect(page.locator(".cl-hero")).toBeVisible();
  // Issues come grouped by the kind of work, each group closed: open them all to see every card.
  await page.locator(".qp-expand-all").click();
}

/** What the Data Quality Report held: the tabs under Clean's issues. */
async function openQuality(page: Page): Promise<void> {
  await loadCustomers(page);
  await page.getByRole("tab", { name: "Clean" }).click();
  await expect(page.locator(".cl-details")).toBeVisible();
}

test("the score and Excel report lead the Overview; the report's tabs sit under Clean's issues", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openQuality(page);

  await expect(page.getByRole("tab", { name: /Data Quality/ })).toHaveCount(0);
  await expect(page.locator(".qp-tab")).toHaveText(["Before and after", /^Sensitive/, /^Rules/, "History", "All checks"]);
  await expect(page.locator(".qp-footer")).toContainText("Computed locally in your browser");
  await page.getByRole("tab", { name: "Overview" }).click();
  await expect(page.locator(".overview-score")).toContainText("Data quality");
  await expect(page.locator(".overview-score").getByRole("button", { name: "Excel report ↓" })).toBeVisible();
  // "How it's scored" opens All checks on Clean, weights and bands open.
  await page.locator(".overview-score-details").click();
  await expect(page.getByRole("tab", { name: "Clean" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "All checks" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".qp-settings")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the Clean page: the score bar, numbered steps with the one to do now, and the issues in their groups", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openClean(page);

  await expect(page.locator(".cl-title")).toHaveText("Clean");
  await expect(page.locator(".cl-bar")).toHaveAttribute("aria-label", /^Score \d+\.\d, raw load \d+\.\d, up to \d+\.\d if all cleaned$/);
  // The kinds of work as numbered steps: the first is the one to do now, and its group is open.
  await expect(page.locator(".cl-step").first()).toHaveClass(/current/);
  await expect(page.locator(".cl-next")).toContainText(/Step 1 of \d+/);
  await expect(page.locator(".cl-next .cl-next-pts")).toContainText("pts");
  await expect(page.locator(".qp-group").first()).toHaveClass(/open/);
  await expect(page.locator("[data-qp='fix-all-safe']")).toHaveText(/^Fix all \d+…$/);
  await expect(page.locator(".qp-group").first().locator(".qp-group-gain")).toContainText("pts");

  // The first card is the spelling issue, with NOW and AFTER CLEANING bars.
  const first = page.locator(".issue-card").first();
  await expect(first).toContainText("“status” has");
  await expect(first.locator(".dist-title")).toHaveText(["Now", "After cleaning"]);
  await expect(first.locator(".pts-pill")).toContainText("pts");
  // Exactly one solid button in the whole list.
  await expect(page.locator(".issue-card .btn-primary")).toHaveCount(1);
  await expect(page.locator(".qp-sens-banner")).toContainText("possibly sensitive");
  await expect(page.locator(".qp-footer")).toContainText("Computed locally in your browser");
  expect(errors).toEqual([]);
});

test("Fix all safe previews first, applies as undoable steps, raises the score from the raw load, and undo restores", async ({ page }) => {
  await openClean(page);
  const before = Number(await page.locator("[data-qp='clean-score']").textContent());

  await page.locator("[data-qp='fix-all-safe']").click();
  const dialog = page.locator(".fix-preview-modal");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Nothing changes until you press Apply");
  await expect(dialog.locator(".fix-preview-lines").first()).toContainText("→");
  await dialog.getByRole("button", { name: /^Apply/ }).click();

  await expect(page.locator(".qp-fixed")).toContainText("Fixed this session", { timeout: 15_000 });
  await expect(page.locator(".qp-fixed")).toContainText("status");
  // The score data refreshed: the spelling card is gone from the issue list.
  await expect(page.locator(".issue-card").filter({ hasText: "spellings of" })).toHaveCount(0, { timeout: 15_000 });
  const after = Number(await page.locator("[data-qp='clean-score']").textContent());
  expect(after).toBeGreaterThan(before);
  await expect(page.locator(".cl-legend")).toContainText(/Gained by cleaning \+\d+\.\d/);
  // Progress shows where the work landed: a step ticked off, or part of one cleared.
  await expect(page.locator(".cl-step.done, [data-qp='group-cleared']").first()).toBeVisible();

  // The Table shows the standardised values.
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".table-rows .tr").first()).not.toContainText("active ");

  // Undo from the page brings the issue back.
  await page.getByRole("tab", { name: "Clean" }).click();
  const status = page.locator(".qp-fixed-row").filter({ hasText: "status" }).first();
  await status.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".issue-card").filter({ hasText: "spellings of" })).toHaveCount(1, { timeout: 15_000 });
});

test("junk text is its own issue under Junk data, apart from standardising the spellings", async ({ page }) => {
  await openClean(page);
  const standardise = page.locator('.qp-group[data-group="standardise"]');
  const junk = page.locator('.qp-group[data-group="junk"]');
  await expect(standardise.locator(".issue-card").filter({ hasText: "“status” has" })).toContainText("spellings of");
  await expect(standardise).not.toContainText("junk text");
  await expect(junk.locator(".issue-card").filter({ hasText: "status" })).toHaveCount(1);
});

test("Show rows on the Clean page opens the Table with a way back to Clean", async ({ page }) => {
  await openClean(page);
  await expect(page.locator(".table-return")).toBeHidden();
  await page.locator(".issue-card").filter({ hasText: "outside" }).getByRole("button", { name: "Show rows" }).first().click();
  const back = page.getByRole("button", { name: "← Back to Clean" });
  await expect(back).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".table-rows")).toBeVisible();
  await back.click();
  await expect(page.locator(".cl-hero")).toBeVisible();
  // Reached from any other page, the Table has no way back to offer.
  await page.getByRole("tab", { name: "Overview" }).click();
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".table-return")).toBeHidden();
});

test("the report sets the raw load against the cleaned data, step by step", async ({ page }) => {
  await openClean(page);
  await page.locator("[data-qp='fix-all-safe']").click();
  await page.locator(".fix-preview-modal").getByRole("button", { name: /^Apply/ }).click();
  await expect(page.locator(".qp-fixed")).toContainText("Fixed this session", { timeout: 15_000 });
  await page.locator("[data-qp='open-report']").click();
  const section = page.locator(".qc");
  await expect(section).toContainText("Before and after cleaning");
  await expect(section.locator(".qc-sub")).toContainText(/\d+ steps? applied since/);
  const before = Number(await section.locator(".qc-before .qc-score-value").textContent());
  const after = Number(await section.locator(".qc-after .qc-score-value").textContent());
  expect(after).toBeGreaterThan(before);
  await expect(section.locator(".qc-delta")).toHaveText(`+${(after - before).toFixed(1)}`);
  await expect(section.locator(".qc-step").first()).toContainText("Raw load");
  await expect(section.locator(".qc-step").last()).toContainText("After cleaning");
  await expect(section.locator(".qc-table")).toContainText("status");
  // The HTML report carries the same before and after.
  const download = page.waitForEvent("download");
  await page.locator('[data-qp="html-report"]').click();
  const html = (await import("node:fs")).readFileSync((await (await download).path())!, "utf8");
  expect(html).toContain("<h2>Before and after cleaning</h2>");
  expect(html).toContain(`<small>Raw load</small><b>${before.toFixed(1)}</b>`);
  expect(html).toContain("<th>Score at load</th>");
  // Undo everything: before and after are the same again.
  await page.locator(".nav-actions button", { hasText: /^Undo$/ }).click();
  while ((await page.locator(".nav-actions button", { hasText: /^Undo$/ }).isEnabled())) {
    await page.locator(".nav-actions button", { hasText: /^Undo$/ }).click();
  }
  await expect(section.locator(".qc-sub")).toContainText("No cleaning step yet", { timeout: 15_000 });
});

test("showing the rows that fail a check filters the table to exactly those rows", async ({ page }) => {
  await openQuality(page);
  const button = page.locator("[data-qp='affected-rows']");
  await expect(button).toContainText(/of 600 rows that fail a check/, { timeout: 15_000 });
  const count = Number((await button.textContent())!.match(/Show the ([\d,]+) of/)![1].replace(/,/g, ""));
  await button.click();
  await expect(page.locator(".meta, .row-count, .toolbar").first()).toBeVisible();
  await expect(page.getByText(new RegExp(`${count.toLocaleString("en-US")} rows`)).first()).toBeVisible({ timeout: 15_000 });
});

test("the tab list works from the keyboard", async ({ page }) => {
  await openQuality(page);
  const first = page.getByRole("tab", { name: "Before and after" });
  await expect(first).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".cl-details .qc")).toBeVisible();
  await first.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: /^Sensitive/ })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "All checks" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".qp-dim").first()).toBeVisible();
});

async function openCsv(page: Page, name: string, text: string): Promise<void> {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Clean" }).click();
  await expect(page.locator(".cl-details")).toBeVisible();
}

function cleanCsv(): string {
  const lines = ["id,team,points,slot"];
  for (let i = 0; i < 200; i++) lines.push(`${i + 1},${["Red", "Blue", "Green"][i % 3]},${(i * 37) % 101},${i % 7}`);
  return lines.join(String.fromCharCode(10));
}

function wideCsv(): string {
  const names = Array.from({ length: 71 }, (_, i) => `col${i}`);
  const lines = [names.join(",")];
  for (let r = 0; r < 100; r++) lines.push(names.map((_, c) => (c === 0 && r % 5 === 0 ? "" : String((r * 7 + c) % 97))).join(","));
  return lines.join(String.fromCharCode(10));
}

test("a clean file shows a calm empty state, never a blank panel", async ({ page }) => {
  await openCsv(page, "clean.csv", cleanCsv());
  await expect(page.locator(".qp-empty-state")).toContainText("No issues found across");
  await expect(page.locator(".qp-empty-state")).toContainText("nothing needs fixing");
  await expect(page.locator(".cl-sub")).toHaveText("Nothing left to fix or review.");
  await page.getByRole("tab", { name: "Overview" }).click();
  await expect(page.locator(".overview-score .qp-ring")).toHaveClass(/band-good/);
});

test("a wide file lists every column on the Overview", async ({ page }) => {
  await openCsv(page, "wide.csv", wideCsv());
  await page.getByRole("tab", { name: "Overview" }).click();
  await expect(page.locator(".overview-column-grid .stat-card")).toHaveCount(71);
});

test("at phone width Clean and the Overview do not scroll sideways, and dark theme keeps the score readable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openQuality(page);
  const cleanOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(cleanOverflow).toBeLessThanOrEqual(1);
  await page.getByRole("tab", { name: "Overview" }).click();
  await expect(page.locator(".overview-score")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.emulateMedia({ colorScheme: "dark" });
  const color = await page.locator(".overview-score-title").evaluate((node) => getComputedStyle(node).color);
  const background = await page.locator(".overview-score").evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(color).not.toBe(background);
});

test("the exceptions CSV downloads with the header and the planted bad value", async ({ page }) => {
  await openQuality(page);
  const download = page.waitForEvent("download");
  await page.locator('[data-qp="exceptions"]').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/-exceptions\.csv$/);
  const path = await file.path();
  const text = (await import("node:fs")).readFileSync(path, "utf8");
  expect(text.split("\n")[0]).toBe("row,column,check,dimension,severity,value,reason");
  expect(text).toContain("999");
});

test("the Overview issue count is the Quality page's own count", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "customers.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(messyCustomers()),
  });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  // The issue count is on the Overview, which is no longer the tab a file opens on.
  await page.getByRole("tab", { name: "Overview" }).click();
  const button = page.locator(".triage-open");
  await expect(button).toContainText("fixing");
  const label = (await button.textContent()) ?? "";
  const fix = Number(/^(\d+)/.exec(label)?.[1]);
  const review = Number(/· (\d+) worth/.exec(label)?.[1]);
  await button.click();
  await expect(page.locator(".cl-hero")).toBeVisible();
  await expect(page.locator(".cl-sub")).toContainText(`${fix} issue${fix === 1 ? "" : "s"} to fix and ${review} to review`);
});

test("Smart Deduplicate: rows that repeat once the id is ignored are spotlit and removed as one undoable step", async ({ page }) => {
  const lines = ["id,name,city"];
  for (let i = 0; i < 60; i++) lines.push(`${i + 1},Person ${i % 40},City ${i % 4}`);
  await openCsv(page, "dupes.csv", lines.join(String.fromCharCode(10)));
  await page.getByRole("tab", { name: "Clean" }).click();
  await expect(page.locator(".cl-hero")).toBeVisible();
  // Spotlit at the top of Clean, not buried at the bottom.
  const spotlight = page.locator("[data-qp='smart-spotlight']");
  await expect(spotlight).toContainText("Smart Deduplicate", { timeout: 15_000 });
  await expect(spotlight).toContainText("20 rows are the same record twice");
  await expect(spotlight).toContainText("“id”");
  await spotlight.locator("[data-qp='smart-open']").click();
  const card = page.locator(".issue-card.issue-smart");
  await expect(card).toBeVisible();
  await expect(card.locator(".smart-badge")).toHaveText("Smart Deduplicate");
  await expect(card.locator(".pts-pill")).toContainText("pts");
  // Still to do: an orange fix button with no tick (the tick is for what is done).
  const remove = card.locator("[data-qp='dedupe']");
  await expect(remove).toHaveClass(/fix-btn/);
  expect(await remove.evaluate((button) => getComputedStyle(button, "::before").content)).not.toContain("✓");
  // Remove the repeats, keeping the last copy: the copies side by side first, then 40 rows.
  await card.locator("[data-qp='dedupe-keep']").selectOption("last");
  await remove.click();
  const preview = page.locator("[data-qp='dedupe-preview']");
  await expect(preview).toBeVisible();
  await expect(preview).toContainText("Showing 8 of 20 groups");
  await expect(preview.locator("thead th.dd-ignored")).toContainText("id");
  // Group 1 is rows 1 and 41, one after the other: same name and city, different id; the last copy stays.
  const first = preview.locator("tr.dd-row").nth(0);
  const second = preview.locator("tr.dd-row").nth(1);
  await expect(first).toContainText("Person 0");
  await expect(second).toContainText("Person 0");
  await expect(first.locator("td.dd-ignored")).toHaveText("1");
  await expect(second.locator("td.dd-ignored")).toHaveText("41");
  await expect(first.locator(".dd-status")).toHaveText("Remove");
  await expect(second.locator(".dd-status")).toHaveText("Keep");
  await preview.locator("[data-qp='dedupe-confirm']").click();
  await expect(page.locator("[data-qp='smart-spotlight']")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator(".cl-step[data-step='duplicates']")).toHaveClass(/done/);
  // Visible matches only: the hidden Overview also says "40 rows × 3 columns".
  await expect(page.getByText(/^40 rows/).filter({ visible: true }).first()).toBeVisible();
});

test("a start/end column pair gets a suggested consistency check that can be turned off", async ({ page }) => {
  const lines = ["id,start_date,end_date"];
  for (let i = 0; i < 40; i++) lines.push(`${i + 1},2024-01-${String((i % 27) + 1).padStart(2, "0")},2024-02-${String((i % 27) + 1).padStart(2, "0")}`);
  lines.push("41,2024-03-10,2024-03-01");
  await openCsv(page, "pairs.csv", lines.join(String.fromCharCode(10)));
  await page.getByRole("tab", { name: "All checks" }).click();
  const row = page.locator(".qp-check-row, .qp-check", { hasText: "(suggested)" }).first();
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByText("(suggested)")).toHaveCount(0);
});

test("rules: accept a suggestion, see it scored, download the file; history is empty on a first load and can be cleared", async ({ page }) => {
  await openQuality(page);
  await page.getByRole("tab", { name: /^Rules/ }).click();
  await expect(page.locator(".rule-suggested").first()).toBeVisible();
  await page.locator(".rule-suggested").first().getByRole("button", { name: "Accept" }).click();
  await expect(page.locator(".qp-rule[data-rule]")).toHaveCount(1);
  await expect(page.getByRole("tab", { name: /^Rules 1/ })).toBeVisible();
  await expect(page.locator(".qp-rule[data-rule]")).not.toContainText("checking", { timeout: 10_000 });

  // A rule the data breaks: age must be at most 100 (the file has 999s).
  await page.locator(".qp-rule-form select").first().selectOption("age");
  await page.locator(".qp-rule-form select").nth(1).selectOption("range");
  await page.locator(".qp-rule-form input").nth(1).fill("100");
  await page.getByRole("button", { name: "Add rule" }).click();
  await expect(page.locator(".rule-fail")).toContainText("fail", { timeout: 10_000 });

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download rules file" }).click();
  expect((await download).suggestedFilename()).toBe("turbofuzz-rules.json");

  await page.getByRole("tab", { name: "History" }).click();
  await expect(page.locator(".qp-history")).toContainText(/first time|Compared with/);
  await page.locator('[data-qp="clear-history"]').click();
  await expect(page.locator(".qp-history")).toContainText("first time");
});

test("a country column is checked against the bundled list with no network request", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname) && !["data:", "blob:", "about:"].includes(url.protocol)) requests.push(request.url());
  });
  const lines = ["id,country"];
  for (let i = 0; i < 60; i++) lines.push(`${i + 1},${["Australia", "France", "Austrlia", "Peru"][i % 4]}`);
  await openCsv(page, "countries.csv", lines.join(String.fromCharCode(10)));
  await page.getByRole("tab", { name: "All checks" }).click();
  await expect(page.getByText("did you mean Australia")).toBeVisible({ timeout: 15_000 });
  expect(requests).toEqual([]);
});

test("no network request leaves the machine while loading, scanning, opening every tab and exporting", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname) && !["data:", "blob:", "about:"].includes(url.protocol)) outside.push(request.url());
  });
  await openQuality(page);
  for (const name of [/^Sensitive/, /^Rules/, "History", "All checks", "Before and after"]) {
    await page.getByRole("tab", { name }).click();
  }
  const download = page.waitForEvent("download");
  await page.locator('[data-qp="exceptions"]').click();
  await download;
  expect(outside).toEqual([]);
});

test("the HTML report downloads and carries the score", async ({ page }) => {
  await openQuality(page);
  const download = page.waitForEvent("download");
  await page.locator('[data-qp="html-report"]').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/-dq-report\.html$/);
  const text = (await import("node:fs")).readFileSync((await file.path())!, "utf8");
  expect(text).toContain("Data quality report");
  expect(text).not.toMatch(/<script/);
});

test("spellings can be reviewed one by one: the suggested option is ticked, another can be chosen, a group can be skipped, apply and undo", async ({ page }) => {
  await openClean(page);
  await page.locator('[data-qp="review-spellings"]').first().click();
  const dialog = page.getByRole("dialog", { name: "Choose spellings" });
  await expect(dialog).toBeVisible();
  const first = dialog.locator(".std-group").first();
  // Option 1 is the most frequent spelling: highlighted, labelled and ticked.
  const suggested = first.locator(".std-option.is-suggested");
  await expect(suggested).toContainText("Option 1");
  await expect(suggested).toContainText("Suggested");
  await expect(suggested.locator('input[type="checkbox"]')).toBeChecked();
  const before = await suggested.locator(".std-to").textContent();
  // Tick Option 2: the standard moves, and only one option stays ticked.
  await first.locator(".std-option").nth(1).locator('input[type="checkbox"]').check();
  await expect(first.locator('.std-option input[type="checkbox"]:checked')).toHaveCount(1);
  await expect(suggested.locator('input[type="checkbox"]')).not.toBeChecked();
  expect(await first.locator(".std-option.is-chosen .std-to").textContent()).not.toBe(before);
  // Untick everything in the second group to leave it alone.
  if ((await dialog.locator(".std-group").count()) > 1) {
    const second = dialog.locator(".std-group").nth(1);
    await second.locator('.std-option input[type="checkbox"]:checked').first().uncheck();
    await expect(second).toHaveClass(/is-skipped/);
    await expect(second.locator(".std-cells")).toContainText("left as it is");
  }
  await dialog.getByRole("button", { name: /^Apply \d+ group/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".qp-fixed-row").first()).toBeVisible();
  await page.locator(".qp-fixed-row").first().getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".qp-fixed-row")).toHaveCount(0);
});

test("Fill the gaps fills one column the chosen way, as a step that undoes", async ({ page }) => {
  const lines = ["city,rooms,price"];
  for (let i = 0; i < 120; i++) lines.push(`${["Perth", "Hobart", "Darwin"][i % 3]},${1 + (i % 5)},${i % 4 === 0 ? "" : 100 + i}`);
  await openCsv(page, "homes.csv", lines.join(String.fromCharCode(10)));
  await page.getByRole("tab", { name: "Clean" }).click();
  const group = page.locator(".qp-group[data-group='empty']");
  await expect(group).toContainText("Fill the gaps");
  if ((await group.getAttribute("class"))?.includes("open") !== true) await group.locator(".qp-group-head").click();
  const card = group.locator(".issue-card", { hasText: "price" });
  const select = card.getByLabel("Fill empty cells with");
  await expect(select.locator("option")).toHaveText(["Median", "Mean", "0", "Row above", "Row below", "Estimate from similar rows (KNN)…", "Within a group, or a value you type…"]);
  await select.selectOption("median");
  await expect(card.locator(".issue-fill-note")).toContainText("median");
  await card.locator("[data-qp='fill']").click();
  await page.getByRole("button", { name: "Fill empty cells" }).click();
  const recipe = page.locator(".nav-actions button", { hasText: /^Recipe/ });
  await expect(recipe).toHaveText("Recipe (1)", { timeout: 15_000 });
  await expect(page.locator(".issue-card", { hasText: "price" })).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator(".cl-legend")).toContainText(/Gained by cleaning \+\d+\.\d/);
  await page.locator(".nav-actions button", { hasText: /^Undo$/ }).click();
  await expect(recipe).toHaveText("Recipe");
});

test("an open group keeps its Fix all button in view while its cards scroll by, so a quick scan can fix the lot", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openClean(page);
  const group = page.locator('.qp-group[data-group="standardise"]');
  const fixAll = group.locator(".qp-group-fix");
  await expect(fixAll).toBeVisible();
  // Scroll the page down to the group's last card: the bar and its button are still on screen.
  await group.locator(".issue-card").last().scrollIntoViewIfNeeded();
  const box = await fixAll.boundingBox();
  const host = await page.locator(".clean-host").boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(host!.y - 1);
  expect(box!.y + box!.height).toBeLessThanOrEqual(host!.y + host!.height);
  await fixAll.click();
  await expect(page.locator(".fix-preview-modal")).toBeVisible();
});
