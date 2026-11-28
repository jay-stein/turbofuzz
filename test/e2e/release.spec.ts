import { test, expect } from "@playwright/test";
import { gzipSync } from "node:zlib";
import { zipSync, strToU8 } from "fflate";

function collectErrors(page: import("@playwright/test").Page): {
  consoleErrors: string[];
  pageErrors: string[];
} {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  return { consoleErrors, pageErrors };
}

test("multi-file preflight appends aligned files with provenance", async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles([
    { name: "jan.csv", mimeType: "text/csv", buffer: Buffer.from("id,value\n1,10\n2,20\n") },
    { name: "feb.csv", mimeType: "text/csv", buffer: Buffer.from("id,value\n3,30\n") },
  ]);

  await expect(page.locator(".multi-file-modal")).toBeVisible();
  await expect(page.locator(".multi-file-modal")).toContainText("jan.csv");
  await expect(page.locator(".multi-file-modal")).toContainText("feb.csv");
  await expect(page.locator(".multi-file-modal")).toContainText("Align columns");
  await page.locator(".multi-file-modal .primary").click();

  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".meta")).toContainText("2 files");
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".th-label")).toHaveText(["id", "value", "_input_filename"]);
  await expect(page.locator(".table-rows .tr")).toHaveCount(3);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("batch type conversion updates the column type", async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "types.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("flag\n1\n0\n1\n"),
  });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Table" }).click();

  await page.getByRole("button", { name: "Reshape data" }).click();
  await page.getByRole("menuitem", { name: /^Convert types/ }).click();
  await expect(page.locator(".batch-cast-modal")).toBeVisible();
  const row = page.locator(".batch-cast-row").filter({ hasText: "flag" });
  await row.locator("select").selectOption("boolean");
  await expect(page.locator(".batch-cast-summary")).not.toContainText("Select one or more columns");
  await page.getByRole("button", { name: /Convert \d+ column/ }).click();
  await expect(page.locator(".th-type").first()).toHaveValue("boolean");

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("outliers lens runs a quick scan and shows the anomaly landscape", async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  const lines = ["a,b,c"];
  for (let row = 0; row < 120; row++) {
    lines.push(
      row === 61
        ? "900,1500,-700"
        : `${row * 0.5},${row * 1.2 + 2},${row * -0.4 + 3}`,
    );
  }
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "outliers.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(lines.join("\n")),
  });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Outliers" }).click();
  await expect(page.locator(".outliers-panel")).toBeVisible();
  // The page opens on the chart: Isolation Forest runs by itself, with its switches on the chart.
  await expect(page.locator(".outliers-landscape-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.outliers-seg[aria-label="Method"] button[aria-pressed="true"]')).toContainText("Isolation Forest");
  await expect(page.locator(".outliers-forest-advice")).toContainText("Two halves of this forest");
  await expect(page.locator(".outliers-recipe")).toContainText("Isolation Forest");
  await expect(page.locator(".outliers-row").first()).toBeVisible();
  await page.getByRole("tab", { name: "Relationships" }).click();
  await expect(page.locator(".outliers-heatmap")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("tab", { name: "Outliers" }).click();
  await page.locator(".outliers-show-table").click();
  await expect(page.getByRole("tab", { name: "Table" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("an outlier quick fix clips the contributing column and stays on the Outliers page", async ({
  page,
}) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  const lines = ["tripduration,fare"];
  for (let row = 0; row < 120; row++) {
    lines.push(row === 61 ? "18000,900" : `${300 + (row % 17)},${8 + (row % 5)}`);
  }
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "quick-fix.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(lines.join("\n")),
  });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Outliers" }).click();
  await expect(page.locator(".outliers-row").first()).toBeVisible({ timeout: 15_000 });
  await page.locator(".outliers-row").first().click();
  await expect(page.locator(".outliers-detail-likely")).toContainText("Likely:");
  await page.getByRole("button", { name: /^Clip “/ }).click();
  const confirm = page.locator(".confirm-modal");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Clip values" }).click();
  // The review continues where it was: still on Outliers, and the data is re-scanned.
  await expect(page.getByRole("tab", { name: "Outliers" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator(".outliers-landscape-canvas")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".outliers-recipe")).toContainText("Isolation Forest", { timeout: 20_000 });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("a view chip ignores other filters", async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  const lines = ["amount"];
  for (let row = 0; row < 40; row++) {
    lines.push(row === 20 ? "18000" : `${10 + (row % 9)}`);
  }
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "isolated-view.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(lines.join("\n")),
  });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });

  await page.getByRole("button", { name: /Enter a command/ }).click();
  const input = page.getByRole("textbox", { name: "Command" });
  await input.fill("filter amount 10..15");
  await input.press("Enter");

  const rows = page.locator(".table-rows .tr");
  await expect(rows).toHaveCount(27);
  await expect(page.locator(".filter-chip")).toHaveCount(1);

  await page.locator(".health-issues").click();
  await page.locator(".context-item", { hasText: /^View outliers/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("18,000");
  await expect(page.locator(".filter-chip")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("relationships compare text columns with other columns", async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  const lines = ["customer_id,amount,region,notes,message"];
  for (let row = 0; row < 120; row++) {
    const first = row < 60;
    lines.push(
      `${row + 1},${first ? 10 + (row % 5) : 100 + (row % 5)},${first ? "A" : "B"},${
        first ? `urgent delivery ref ${row}` : `routine pickup ref ${row}`
      },${first ? `delivery customer ${row}` : `pickup customer ${row}`}`,
    );
  }
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "text-network.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(lines.join("\n")),
  });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Relationships" }).click();

  await expect(page.locator(".column-matrix")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".column-matrix-label.role-text").first()).toContainText("notes");
  const notesCard = page.locator(".text-link-card").filter({
    has: page.getByRole("button", { name: "notes", exact: true }),
  });
  await notesCard.locator(".text-link", { hasText: "amount" }).click();
  await expect(page.locator(".column-network-detail")).toContainText("η²");
  await expect(page.locator(".column-network-detail")).toContainText("Strongest token");

  await page.locator(".column-matrix-label.role-text").first().click();
  await expect(page.locator(".column-network-canvas")).toBeVisible();
  await expect(page.locator(".column-network-focus")).toContainText("notes");
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("chart builder adds a barplot and exposes its summary", async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "chart.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("region,amount\nNorth,10\nSouth,20\nNorth,30\n"),
  });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Chart" }).click();
  const before = await page.locator(".chart-card").count();

  // An empty page opens the builder itself and has no Add chart button until a chart exists.
  await expect(page.getByRole("button", { name: "+ Add chart" })).toBeHidden();
  await expect(page.locator(".chart-add-panel")).toBeVisible();
  await page.locator(".chart-add-type").filter({ hasText: /^Bar/ }).first().click();
  await expect(page.locator(".chart-setup-modal")).toHaveCount(0);

  await expect(page.locator(".chart-card")).toHaveCount(before + 1);
  await expect(page.locator(".chart-summary").last()).toContainText("Bar");
  await expect(page.locator(".chart-note").last()).not.toContainText("could not");

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
test("the header row can be chosen by hand and reloads the table", async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "layout.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(["Quarterly report,", "Region,Sales", "North,10", "South,20", "East,30", ""].join("\n")),
  });
  // A title row: the reading is checked before it loads; accept the guess, then change it later.
  await page.getByRole("button", { name: "Load with these settings" }).click();
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".th-label")).toHaveText(["Region", "Sales"]);

  await page.getByRole("button", { name: "Reshape data" }).click();
  await page.getByRole("menuitem", { name: "Import settings…" }).click();
  await expect(page.locator(".header-row-modal")).toBeVisible();
  // Treat row 3 (North, 10) as the header instead of the guess.
  await page.locator(".header-row-line").nth(2).click();
  await expect(page.locator(".header-row-header")).toHaveCount(1);
  await page.getByRole("button", { name: "Apply and reload" }).click();

  await expect(page.locator(".header-row-modal")).toHaveCount(0);
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".th-label")).toHaveText(["North", "10"]);
  await expect(page.locator(".table-rows .tr")).toHaveCount(2);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("a statistics-agency file loads without its notes and the end can be set by hand", async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.goto("/");
  const csv = [
    '"Usual hours worked by industry 1"',
    '"Frequency: Monthly"',
    "",
    '"Geography 3","Canada",,,',
    '"Gender 5 6","Total - Gender",,,',
    '"Industry 8","June 2026","July 2026","August 2026","September 2026"',
    ',"Hours",,,',
    '"Total employed","35.8","36.0","36.0","35.6"',
    '"Agriculture 11","42.7","42.3","41.9","42.4"',
    '"Utilities","38.2","38.2","38.3","38.5"',
    '"Public administration","37.1","37.1","37.3","36.7"',
    "",
    "",
    '"Footnotes:"',
    '1,"Estimates below a threshold are suppressed."',
    '2,"Caution when comparing over time."',
    "",
  ].join("\n");
  await page.locator('input[type="file"]').setInputFiles({
    name: "statcan.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  // Notes above and footnotes after: the reading is checked first, and the reasons say so.
  await expect(page.locator(".header-row-reasons")).toContainText("left out");
  await page.getByRole("button", { name: "Load with these settings" }).click();
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".th-label")).toHaveText([
    "Industry 8",
    "June 2026",
    "July 2026",
    "August 2026",
    "September 2026",
  ]);
  await expect(page.locator(".table-rows .tr")).toHaveCount(4);

  await page.getByRole("button", { name: "Reshape data" }).click();
  await page.getByRole("menuitem", { name: "Import settings…" }).click();
  await expect(page.locator(".header-row-modal")).toBeVisible();
  await expect(page.locator(".header-row-ignored").first()).toBeVisible();
  // Keep data only up to the Utilities row (row 9 of the parsed rows) with the per-row button.
  await page.locator(".header-row-line").nth(8).hover();
  await page.locator(".header-row-line").nth(8).getByRole("button", { name: "End", exact: true }).click();
  await page.getByRole("button", { name: "Apply and reload" }).click();
  await expect(page.locator(".header-row-modal")).toHaveCount(0);
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".table-rows .tr")).toHaveCount(3);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("appended files share one header-row choice", async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.goto("/");
  const file = (name: string, rows: string[]) => ({
    name,
    mimeType: "text/csv",
    buffer: Buffer.from(rows.join("\n")),
  });
  await page.locator('input[type="file"]').setInputFiles([
    file("jan.csv", ["Monthly export,", "id,value", "1,10", "2,20", ""]),
    file("feb.csv", ["Monthly export,", "id,value", "3,30", ""]),
  ]);
  await expect(page.locator(".multi-file-modal")).toBeVisible();
  await page.locator(".multi-file-modal").getByRole("button", { name: "Import settings…" }).click();
  await expect(page.locator(".header-row-modal")).toContainText("every file");
  await page.locator(".header-row-line").nth(1).click();
  await page.getByRole("button", { name: "Apply and reload" }).click();

  await expect(page.locator(".multi-file-modal")).toBeVisible();
  await page.locator(".multi-file-modal .primary").click();
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".th-label")).toHaveText(["id", "value", "_input_filename"]);
  await expect(page.locator(".table-rows .tr")).toHaveCount(3);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("the header row can be chosen for a compressed file", async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.goto("/");
  const csv = ["Quarterly report,", "Region,Sales", "North,10", "South,20", "East,30", ""].join("\n");
  await page.locator('input[type="file"]').setInputFiles({
    name: "report.csv.gz",
    mimeType: "application/gzip",
    buffer: gzipSync(Buffer.from(csv)),
  });
  await page.getByRole("button", { name: "Load with these settings" }).click();
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".th-label")).toHaveText(["Region", "Sales"]);

  await page.getByRole("button", { name: "Reshape data" }).click();
  await page.getByRole("menuitem", { name: "Import settings…" }).click();
  await page.locator(".header-row-line").nth(2).click();
  await page.getByRole("button", { name: "Apply and reload" }).click();
  await expect(page.locator(".header-row-modal")).toHaveCount(0);
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".th-label")).toHaveText(["North", "10"]);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("a zip of files can be appended with one shared header-row choice", async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.goto("/");
  const nl = String.fromCharCode(10);
  const zip = zipSync({
    "jan.csv": strToU8(["Monthly export,", "id,value", "1,10", "2,20", ""].join(nl)),
    "feb.csv": strToU8(["Monthly export,", "id,value", "3,30", ""].join(nl)),
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: "months.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zip),
  });
  await page.getByRole("button", { name: /Import all 2 files/ }).click();
  await expect(page.locator(".multi-file-modal")).toBeVisible();
  await page.locator(".multi-file-modal").getByRole("button", { name: "Import settings…" }).click();
  await page.locator(".header-row-line").nth(1).click();
  await page.getByRole("button", { name: "Apply and reload" }).click();
  await page.locator(".multi-file-modal .primary").click();

  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".th-label")).toHaveText(["id", "value", "_input_filename"]);
  await expect(page.locator(".table-rows .tr")).toHaveCount(3);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("the Data Quality page lists probable hidden missing values as a review issue", async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.goto("/");
  const lines = ["Glucose,Insulin"];
  for (let row = 0; row < 120; row++) lines.push(`${90 + (row % 40)},${row % 3 === 0 ? 0 : 80 + (row % 50)}`);
  await page.locator('input[type="file"]').setInputFiles({
    name: "readings.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(lines.join(String.fromCharCode(10))),
  });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Clean" }).click();
  await expect(page.locator(".cl-hero")).toBeVisible();
  if ((await page.locator(".qp-expand-all").count()) > 0) await page.locator(".qp-expand-all").click();
  const card = page.locator(".issue-card").filter({ hasText: "Insulin" });
  await expect(card).toContainText("may mean missing");
  await expect(card).toContainText("may be a placeholder code");
  await expect(page.locator(".cl-sub")).toContainText("to review");
  await expect(card.getByRole("button", { name: "Treat as missing" })).toBeVisible();

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
