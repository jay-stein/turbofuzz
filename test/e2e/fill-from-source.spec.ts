import { test, expect } from "@playwright/test";

const REGION: Record<string, string> = { Germany: "Europe", France: "Europe", Japan: "APAC", India: "APAC", USA: "North America", Canada: "North America" };
const COUNTRIES = Object.keys(REGION);
// Every 10th row has no region. "North America" is the most common region overall (USA and Canada repeat more).
const rows = Array.from({ length: 600 }, (_, i) => {
  const country = i % 3 === 0 ? (i % 2 === 0 ? "USA" : "Canada") : COUNTRIES[i % COUNTRIES.length]!;
  return `O${i},${country},${i % 10 === 0 ? "" : REGION[country]},${10 + (i % 7)}`;
});
const csv = ["order_id,country,region,qty", ...rows].join(String.fromCharCode(10));

test("empty regions are filled from each row's own country, offered first ahead of the most common region", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Clean" }).click();
  const group = page.locator(".qp-group[data-group='empty']");
  if ((await group.getAttribute("class"))?.includes("open") !== true) await group.locator(".qp-group-head").click();
  const card = group.locator(".issue-card", { hasText: "region" });
  const select = card.getByLabel("Fill empty cells with");
  // The rule leads; the most common region is still there, second.
  await expect(select.locator("option").first()).toHaveText("From “country” (each has one region)");
  await expect(select.locator("option").nth(1)).toHaveText(/Most common \(“North America”\)/);
  await expect(card.locator(".issue-fill-note")).toContainText("each country always has the same region");
  await card.locator("[data-qp='fill']").click();
  await page.getByRole("button", { name: "Fill empty cells" }).click();
  await expect(page.locator(".nav-actions button", { hasText: /^Recipe/ })).toHaveText("Recipe (1)", { timeout: 15_000 });
  await expect(page.locator(".issue-card", { hasText: "region" })).toHaveCount(0, { timeout: 15_000 });

  // O0 (USA) and O20 (Japan) had no region: each now has its own country's, not "North America" for both.
  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".tr", { hasText: "O0" }).first()).toContainText("North America");
  await expect(page.locator(".tr", { hasText: "O20" }).first()).toContainText("JapanAPAC");
});
