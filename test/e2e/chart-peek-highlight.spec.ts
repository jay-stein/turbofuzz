import { expect, test, type Page } from "@playwright/test";

/** 60 rows, 20 in each of three regions, North first so the peek's first rows hold all three. */
function sales(): string {
  const lines = ["region,sales"];
  for (let i = 0; i < 60; i++) lines.push(`${["North", "South", "West"][i % 3]},${100 + i}`);
  return lines.join("\n");
}

async function open(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "sales.csv", mimeType: "text/csv", buffer: Buffer.from(sales()) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Chart" }).click();
  await page.locator(".chart-add-panel").waitFor();
  await page.locator(".chart-add-field").filter({ has: page.locator(".chart-add-field-name", { hasText: /^region$/ }) }).first().click();
  await page.locator(".chart-add-tile").first().click();
  await page.locator(".chart-card:not(.hidden) .chart-canvas").waitFor();
}

test("hovering a bar lights its rows in the peek and says how many", async ({ page }) => {
  await open(page);
  const peek = page.locator("#charts-peek");
  if (!(await peek.isVisible())) await page.locator(".charts-peek-toggle").click();
  await expect(peek.locator(".chart-peek-table tbody tr")).toHaveCount(60);
  const canvas = page.locator(".chart-card:not(.hidden) canvas.chart-canvas");
  await page.waitForTimeout(300);
  const box = (await canvas.boundingBox())!;
  // Three bars of 20: hover low in the plot, across it, until one lights.
  for (const fx of [0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5]) {
    await page.mouse.move(box.x + box.width * fx, box.y + box.height * 0.75);
    if ((await peek.locator("tr.hit").count()) > 0) break;
  }
  await expect(peek.locator("tr.hit")).toHaveCount(20);
  await expect(peek.locator(".charts-peek-hits")).toHaveText("20 of these 60 rows");
  if (process.env.SHOT_DIR) await page.locator(".charts-main").screenshot({ path: `${process.env.SHOT_DIR}/peek-highlight.png` });
  const region = (await peek.locator("tr.hit td").first().textContent())?.trim();
  for (const cell of await peek.locator("tr.hit td:first-child").allTextContents()) expect(cell.trim()).toBe(region);
  // Off the chart: everything back as it was.
  await page.mouse.move(box.x + box.width / 2, box.y - 40);
  await expect(peek.locator("tr.hit")).toHaveCount(0);
  await expect(peek.locator(".charts-peek-hits")).toHaveText("");
});
