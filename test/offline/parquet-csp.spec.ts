import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

// The built app under the deployed CSP (script-src 'self', no WebAssembly): a pandas-written, Snappy-compressed
// Parquet file must load. The dev server sends no CSP, so only this suite catches a codec that needs WebAssembly.
const parquet = readFileSync(new URL("../fixtures/orders_small.parquet", import.meta.url));

test("a Snappy Parquet file loads under the deployed Content Security Policy", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /Content.Security.Policy|WebAssembly|Refused/i.test(message.text())) blocked.push(message.text());
  });
  await page.goto("/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "orders_small.parquet", mimeType: "application/octet-stream", buffer: parquet });
  await expect(page.locator(".workspace")).toBeVisible();
  await expect(page.getByText(/Could not read/)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".count").first()).toContainText("3 rows");
  expect(blocked).toEqual([]);
});
