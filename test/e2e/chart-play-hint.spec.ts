import { expect, test, type Page } from "@playwright/test";

/** A year of sales in four regions: a bar chart of region can step through the months. */
function sales(): string {
  const lines = ["date,region,sales"];
  for (let d = 0; d < 365; d += 3) {
    const when = new Date(Date.UTC(2024, 0, 1) + d * 86_400_000).toISOString().slice(0, 10);
    for (let r = 0; r < 4; r++) if ((d + r) % 5 !== 0 || d > 180) lines.push(`${when},Region ${r},${100 + d + r * 10}`);
  }
  return lines.join("\n");
}

async function barOf(page: Page, csv: string, field: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "sales.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Chart" }).click();
  await page.locator(".chart-add-panel").waitFor();
  await page.locator(".chart-add-field").filter({ has: page.locator(".chart-add-field-name", { hasText: new RegExp(`^${field}$`) }) }).first().click();
  await page.locator(".chart-add-tile").first().click();
  await page.locator(".chart-card:not(.hidden) .chart-canvas").waitFor();
}

const card = (page: Page) => page.locator(".chart-card:not(.hidden)");

test("a bar chart with a date column offers Play over time, and one click plays it", async ({ page }) => {
  await barOf(page, sales(), "region");
  const hint = card(page).locator(".chart-play-hint");
  await expect(hint).toBeVisible();
  await hint.getByRole("button", { name: "▶ Play over time" }).click();
  await expect(hint).toBeHidden();
  const bar = card(page).locator(".chart-animation");
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("button", { name: /Pause/ })).toBeVisible();
  // The frame's date is on the plot, big and faint, and the corner label names the same period.
  await expect(card(page).locator(".chart-note, .chart-summary").first()).toBeVisible();
  if (process.env.SHOT_DIR) await card(page).locator(".chart-canvas-wrap").screenshot({ path: `${process.env.SHOT_DIR}/play-hint-playing.png` });
});

test("the hint closes for this chart with its ×, and is never offered without a date column", async ({ page }) => {
  await barOf(page, sales(), "region");
  const hint = card(page).locator(".chart-play-hint");
  if (process.env.SHOT_DIR) await card(page).locator(".chart-canvas-wrap").screenshot({ path: `${process.env.SHOT_DIR}/play-hint.png` });
  await hint.getByRole("button", { name: /Don't offer/ }).click();
  await expect(hint).toBeHidden();
  await expect(card(page).locator(".chart-animation")).toBeHidden();

  await barOf(page, "region,sales\nNorth,1\nSouth,2\nNorth,3", "region");
  await expect(card(page).locator(".chart-play-hint")).toBeHidden();
});
