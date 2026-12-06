import { test, expect, type Page } from "@playwright/test";

const homes = ["city,rooms,price", ...Array.from({ length: 120 }, (_, i) => `${["Perth", "Hobart", "Darwin"][i % 3]},${1 + (i % 5)},${i % 4 === 0 ? "" : 100 + i}`)].join(String.fromCharCode(10));

async function load(page: Page): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles({ name: "homes.csv", mimeType: "text/csv", buffer: Buffer.from(homes) });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
}

test("a reload keeps the steps for this tab: the same file loaded again offers them back", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/");
  await load(page);
  await page.getByRole("tab", { name: "Clean" }).click();
  const group = page.locator(".qp-group[data-group='empty']");
  if ((await group.getAttribute("class"))?.includes("open") !== true) await group.locator(".qp-group-head").click();
  const card = group.locator(".issue-card", { hasText: "price" });
  await card.getByLabel("Fill empty cells with").selectOption("median");
  await card.locator("[data-qp='fill']").click();
  await page.getByRole("button", { name: "Fill empty cells" }).click();
  const recipe = page.locator(".nav-actions button", { hasText: /^Recipe/ });
  await expect(recipe).toHaveText("Recipe (1)", { timeout: 15_000 });

  // Leaving with unsaved steps asks first.
  const asks = await page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(asks).toBe(true);

  // The copy is written a moment after the change; then the page reloads, as an accidental F5 would.
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("turbofuzz.recovery") !== null)).toBe(true);
  page.on("dialog", (dialog) => void dialog.accept());
  await page.reload();
  await load(page);
  const toast = page.locator(".toast", { hasText: "Before the page reloaded" });
  await expect(toast).toContainText("1 step");
  await toast.getByRole("button", { name: "Restore" }).click();
  await expect(recipe).toHaveText("Recipe (1)", { timeout: 15_000 });

  // Clear data drops the copy.
  await page.getByRole("button", { name: /Clear data/ }).click();
  const confirm = page.getByRole("button", { name: /^Clear/ }).last();
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("turbofuzz.recovery"))).toBeNull();
});
