import { expect, test, type Page } from "@playwright/test";

function sales(): string {
  const lines = ["region,sales"];
  for (let r = 0; r < 12; r++) for (let k = 0; k < 20; k++) lines.push(`Region ${String(r).padStart(2, "0")},${(12 - r) * 100 + k}`);
  return lines.join("\n");
}

async function open(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "sales.csv", mimeType: "text/csv", buffer: Buffer.from(sales()) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Chart" }).click();
  await page.locator(".chart-add-panel").waitFor();
}

/** Samples the canvas every animation frame for `ms` inside the page, so the sampling is not slowed by the test's round trips. */
const frames = (page: Page, ms: number): Promise<number> =>
  page.evaluate(
    (span) =>
      new Promise<number>((resolve) => {
        const seen = new Set<string>();
        const end = performance.now() + span;
        const tick = (): void => {
          const canvas = document.querySelector<HTMLCanvasElement>(".chart-card:not(.hidden) canvas.chart-canvas");
          if (canvas !== null && canvas.width > 1) seen.add(canvas.toDataURL());
          if (performance.now() < end) requestAnimationFrame(tick);
          else resolve(seen.size);
        };
        tick();
      }),
    ms,
  );

test("a new bar chart grows in once; a filter change paints at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page);
  await page.locator(".chart-add-field").filter({ has: page.locator(".chart-add-field-name", { hasText: /^region$/ }) }).first().click();
  const sampling = frames(page, 900);
  await page.locator(".chart-add-tile").first().click();
  // Several different pictures while the bars rise.
  expect(await sampling).toBeGreaterThanOrEqual(4);
  const canvas = page.locator(".chart-card:not(.hidden) canvas.chart-canvas");
  const pixels = (): Promise<string> => canvas.evaluate((node) => (node as HTMLCanvasElement).toDataURL());
  const settled = await pixels();
  await page.waitForTimeout(300);
  expect(await pixels()).toBe(settled);
  // The same chart drawn again (a repaint, as a filter or a linked view sends) does not grow a second time.
  const again = frames(page, 600);
  await page.evaluate(() => window.dispatchEvent(new Event("themechange")));
  expect(await again).toBeLessThanOrEqual(2);
});

test("with reduced motion the chart is drawn whole on its first paint", async ({ page }) => {
  await open(page);
  await page.locator(".chart-add-field").filter({ has: page.locator(".chart-add-field-name", { hasText: /^region$/ }) }).first().click();
  const sampling = frames(page, 900);
  await page.locator(".chart-add-tile").first().click();
  // An empty canvas, maybe a "Loading" paint, then the chart: never a reveal's worth of in-between pictures.
  expect(await sampling).toBeLessThanOrEqual(3);
});
