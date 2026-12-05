import { test, expect, type Page } from "@playwright/test";

/** 1,000 rows whose id is their file row number. */
function rows(): string {
  const lines = ["id,region,amount"];
  for (let i = 1; i <= 1000; i++) lines.push(`${i},${["North", "South", "East", "West"][i % 4]},${(i * 37) % 1000}`);
  return lines.join("\n");
}

async function openTable(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "rows.csv", mimeType: "text/csv", buffer: Buffer.from(rows()) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".table-nav-pos")).toHaveText(/^Rows 1–\d+ of 1,000$/);
}

const firstId = (page: Page) => page.locator(".table-rows .tr").first().locator(".td:not(.file-row)").nth(1);
const order = (page: Page) => page.locator(".table-nav-order");

test("the bar says where you are; Go to reaches a row, the end and a column", async ({ page }) => {
  await openTable(page);
  await page.keyboard.press("Control+g");
  const box = page.getByRole("textbox", { name: "Go to a row or column" });
  await box.fill("250");
  await box.press("Enter");
  await expect(page.locator(".tr.flash-row .td:not(.file-row)").nth(1)).toHaveText("250");
  await expect(page.locator(".table-nav-pos")).toHaveText(/^Rows \d{3}–\d{3} of 1,000$/);

  await page.keyboard.press("Control+End");
  await expect(page.locator(".table-nav-pos")).toHaveText(/–1,000 of 1,000$/);
  await page.getByRole("button", { name: "Top" }).click();
  await expect(page.locator(".table-nav-pos")).toHaveText(/^Rows 1–/);

  // Out of range is explained in the box, which stays open.
  await page.keyboard.press("Control+g");
  await box.fill("2000");
  await box.press("Enter");
  await expect(page.locator(".table-goto-msg")).toContainText("1,000 rows");
  await box.fill("amount");
  await box.press("Enter");
  await expect(page.locator(".table-goto")).toBeHidden();
});

test("reverse, file row numbers that stay with the row, and back to file order", async ({ page }) => {
  await openTable(page);
  await expect(order(page)).toHaveText("file order");

  await page.getByRole("button", { name: "Reverse" }).click();
  await expect(firstId(page)).toHaveText("1000");
  await expect(order(page)).toHaveText("file order, reversed");

  // File row is on from the start.
  await expect(page.getByRole("button", { name: "File row" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".table-rows .tr").first().locator(".td.file-row")).toHaveText("1000");

  // File row 10 is found wherever the order put it.
  await page.keyboard.press("Control+g");
  await page.getByRole("textbox", { name: "Go to a row or column" }).fill("file 10");
  await page.keyboard.press("Enter");
  await expect(page.locator(".tr.flash-row .td.file-row")).toHaveText("10");

  await page.getByRole("button", { name: "Back to file order" }).click();
  await expect(order(page)).toHaveText("file order");
  await expect(firstId(page)).toHaveText("1");
  // Switched off, the File row column stays off.
  await page.getByRole("button", { name: "File row" }).click();
  await page.reload();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "rows.csv", mimeType: "text/csv", buffer: Buffer.from(rows()) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.getByRole("button", { name: "File row" })).toHaveAttribute("aria-pressed", "false");
});

test("goto and reverse work from the command bar", async ({ page }) => {
  await openTable(page);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("goto -1");
  await page.keyboard.press("Enter");
  await expect(page.locator(".table-nav-pos")).toHaveText(/–1,000 of 1,000$/);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("reverse");
  await page.keyboard.press("Enter");
  await expect(order(page)).toHaveText("file order, reversed");
});

test("first / last N rows is a filter: a chip, the count and the row read-out follow it", async ({ page }) => {
  await openTable(page);
  await page.getByRole("button", { name: /First \/ last N/ }).click();
  await page.getByRole("menuitem", { name: "Last 10 rows" }).click();
  await expect(page.locator(".table-nav-pos")).toHaveText("Rows 1–10 of 10");
  await expect(firstId(page)).toHaveText("991");
  await expect(page.locator(".filter-chip", { hasText: "Last 10 rows" })).toBeVisible();
  await expect(page.locator(".count")).toContainText("10 of 1,000 rows");

  // Removing the chip shows every row again.
  await page.locator(".filter-chip", { hasText: "Last 10 rows" }).getByRole("button").click();
  await expect(page.locator(".table-nav-pos")).toHaveText(/of 1,000$/);

  // From the command bar, and Clear all removes it like any filter.
  await page.keyboard.press("Control+k");
  await page.keyboard.type("head 25");
  await page.keyboard.press("Enter");
  await expect(page.locator(".table-nav-pos")).toHaveText(/of 25$/);
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.locator(".table-nav-pos")).toHaveText(/of 1,000$/);
});

test("Shuffle in the bar puts every row in a random order, and Back to file order undoes it", async ({ page }) => {
  await openTable(page);
  const nav = page.getByRole("toolbar", { name: "Table navigation" });
  await nav.getByRole("button", { name: "Shuffle" }).click();
  await expect(order(page)).toHaveText("shuffled");
  await expect(page.locator(".table-nav-pos")).toHaveText(/of 1,000$/);
  const firstTen = await page.locator(".table-rows .tr").evaluateAll((trs) => trs.slice(0, 10).map((tr) => tr.querySelectorAll(".td:not(.file-row)")[1]?.textContent));
  expect(firstTen).not.toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
  await page.getByRole("button", { name: "Back to file order" }).click();
  await expect(order(page)).toHaveText("file order");
  await expect(firstId(page)).toHaveText("1");
});
