import { test, expect } from "@playwright/test";

/** 600 ordinary orders and a handful that are far out. */
function orders(): string {
  const lines = ["order_id,amount,qty,discount"];
  for (let i = 0; i < 600; i++) {
    const wobble = ((i * 7919) % 97) / 97;
    const far = i % 150 === 7;
    lines.push(`O-${1000 + i},${far ? 9000 + i : (100 + wobble * 30).toFixed(2)},${far ? 80 : 3 + (i % 5)},${(0.1 + wobble * 0.1).toFixed(3)}`);
  }
  return lines.join("\n");
}

test("Outliers: the big button adds whether each row is an outlier, with a reason, to the table", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: Buffer.from(orders()) });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Outliers" }).click();
  await expect(page.locator(".outliers-landscape-canvas")).toBeVisible({ timeout: 30_000 });

  const add = page.getByRole("button", { name: /Add outlier info to table/ });
  await expect(add).toBeEnabled();
  await add.click();
  const dialog = page.getByRole("dialog", { name: "Add outlier info to the table" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".addt-table th.new")).toHaveText(["is_outlier", "is_outlier_flag"]);
  await expect(dialog.locator(".addt-summary")).toContainText(/Flags \d+ of 600 rows/);
  await dialog.getByText("outlier_reason").click();
  await expect(dialog.locator(".addt-table th.new")).toHaveText(["is_outlier", "is_outlier_flag", "outlier_reason"]);
  await dialog.getByRole("radio", { name: "1 / 0" }).click();
  await expect(dialog.getByRole("radio", { name: "1 / 0" })).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("button", { name: "Add column" }).click();

  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".workspace")).toContainText("outlier_reason", { timeout: 15_000 });
  await expect(page.locator(".workspace")).toContainText("is_outlier");
});

test("Outliers: the map exports as a PNG and as an interactive web page", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: Buffer.from(orders()) });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Outliers" }).click();
  await expect(page.locator(".outliers-landscape-canvas")).toBeVisible({ timeout: 30_000 });
  const exports = page.locator(".outliers-export");
  const download = page.waitForEvent("download");
  await exports.getByRole("button", { name: "PNG" }).click();
  expect((await download).suggestedFilename()).toBe("orders-outliers-2400x1120.png");
  await exports.getByRole("button", { name: "Web page" }).click();
  const dialog = page.locator(".chart-html-modal");
  await expect(dialog).toBeVisible();
  // The hover lines on offer include the row's status and score.
  await expect(dialog.locator(".chart-html-fields")).toContainText("Status");
  const html = page.waitForEvent("download");
  await dialog.getByRole("button", { name: /Download|Save/ }).click();
  expect((await html).suggestedFilename()).toBe("orders-outliers.html");
});
