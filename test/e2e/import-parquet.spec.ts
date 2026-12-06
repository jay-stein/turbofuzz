import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

// A file written by pandas (pyarrow, snappy), the way most Parquet reaches an analyst.
const parquet = readFileSync(new URL("../fixtures/orders_small.parquet", import.meta.url));

test("a Parquet file loads straight away: no text read-check, its own column names, its values", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "orders_small.parquet", mimeType: "application/octet-stream", buffer: parquet });
  await page.locator(".nav-row").waitFor();
  await expect(page.getByText(/will be read/)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".count").first()).toContainText("3 rows");
  await expect.poll(() => page.locator(".table-header .th-label").allInnerTexts()).toEqual(["order_id", "amount", "region"]);
  await expect(page.locator(".tr .td", { hasText: "South" })).toBeVisible();
});
