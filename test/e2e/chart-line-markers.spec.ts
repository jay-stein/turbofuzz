import { expect, test, type Page } from "@playwright/test";

/** Four regions of daily sales, with a price. */
function sales(): string {
  const lines = ["date,region,sales,price"];
  for (let d = 0; d < 120; d++) {
    for (let r = 0; r < 4; r++) lines.push(`${new Date(Date.UTC(2024, 0, 1) + d * 86_400_000).toISOString().slice(0, 10)},R${r},${100 + ((d * 7 + r * 13) % 50)},${(5 + ((d * 3 + r) % 11)).toFixed(1)}`);
  }
  return lines.join("\n");
}

async function chart(page: Page, fields: string[], type: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "sales.csv", mimeType: "text/csv", buffer: Buffer.from(sales()) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Chart" }).click();
  await page.locator(".chart-add-panel").waitFor();
  for (const name of fields) {
    await page.locator(".chart-add-field").filter({ has: page.locator(".chart-add-field-name", { hasText: new RegExp(`^${name}$`) }) }).click();
  }
  await page.locator(".chart-add-panel").getByRole("button", { name: new RegExp(`^${type}`) }).first().click();
  await page.locator(".chart-card:not(.hidden) canvas").first().waitFor();
  await page.waitForTimeout(300);
}

/** A fingerprint of what the chart's canvas shows now. */
async function pixels(page: Page): Promise<string> {
  return page.locator(".chart-card:not(.hidden) canvas").first().evaluate((node) => {
    const c = node as HTMLCanvasElement;
    const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let hash = 0;
    for (let i = 0; i < data.length; i += 4) hash = (hash * 31 + data[i]! + data[i + 1]! * 7 + data[i + 2]! * 13) | 0;
    return `${c.width}x${c.height}:${hash}`;
  });
}

test("the field list's right edge drags wider, is remembered, and double-click puts it back", async ({ page }) => {
  await chart(page, ["date", "sales"], "Line");
  const rail = page.locator(".chart-rail");
  const before = (await rail.boundingBox())!.width;
  const handle = page.getByRole("separator", { name: "Field list width" });
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + 60, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await rail.boundingBox())!.width).toBeGreaterThan(before + 100);
  // The chart beside it gives up the room: the page never scrolls sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  // Remembered for next time.
  await page.reload();
  await page.locator('input[type="file"]').setInputFiles({ name: "sales.csv", mimeType: "text/csv", buffer: Buffer.from(sales()) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Chart" }).click();
  await page.locator(".chart-add-panel").waitFor();
  await page.locator(".chart-add-field").filter({ has: page.locator(".chart-add-field-name", { hasText: /^sales$/ }) }).click();
  await page.locator(".chart-add-panel").getByRole("button", { name: /^Histogram/ }).first().click();
  await expect.poll(async () => (await rail.boundingBox())!.width).toBeGreaterThan(before + 100);
  // Arrow keys move it; a double-click puts it back.
  const wide = (await rail.boundingBox())!.width;
  await handle.focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(async () => (await rail.boundingBox())!.width).toBeLessThan(wide - 8);
  await handle.dblclick();
  await expect.poll(async () => Math.round((await rail.boundingBox())!.width)).toBe(Math.round(before));
});

test("a line over dates gets markers from Format: on, shape, size and outline each redraw it", async ({ page }) => {
  await chart(page, ["date", "sales", "region"], "Line");
  await page.locator(".chart-card:not(.hidden) summary", { hasText: "Format" }).click();
  const plain = await pixels(page);
  await page.getByRole("checkbox", { name: "Markers at the points" }).check();
  await expect.poll(() => pixels(page)).not.toBe(plain);
  const circles = await pixels(page);
  await page.getByRole("combobox", { name: "Marker shape" }).selectOption("square");
  await expect.poll(() => pixels(page)).not.toBe(circles);
  const squares = await pixels(page);
  await page.getByRole("spinbutton", { name: "Marker size" }).fill("6");
  await expect.poll(() => pixels(page)).not.toBe(squares);
  const big = await pixels(page);
  await page.getByRole("checkbox", { name: "Filled markers" }).uncheck();
  await expect.poll(() => pixels(page)).not.toBe(big);
  // Undo takes the outline back off.
  await page.getByRole("button", { name: "Undo the last change to this chart" }).click();
  await expect(page.getByRole("checkbox", { name: "Filled markers" })).toBeChecked();
  await expect.poll(() => pixels(page)).toBe(big);
  // Off again: the options fold away and the markers go.
  await page.getByRole("checkbox", { name: "Markers at the points" }).uncheck();
  await expect(page.getByRole("combobox", { name: "Marker shape" })).toBeHidden();
  await expect.poll(() => pixels(page)).not.toBe(big);
});

test("a line of rows over dates (no number picked) takes markers too", async ({ page }) => {
  await chart(page, ["date", "region"], "Line");
  await page.locator(".chart-card:not(.hidden) summary", { hasText: "Format" }).click();
  const plain = await pixels(page);
  await page.getByRole("checkbox", { name: "Markers at the points" }).check();
  await expect.poll(() => pixels(page)).not.toBe(plain);
});

test("a scatter's dots can be outline only", async ({ page }) => {
  await chart(page, ["sales", "price"], "Scatter");
  // A scatter's dots (shape, size, opacity, fill) are under Refine, where they have always been.
  await page.locator(".chart-card:not(.hidden) summary", { hasText: "Refine" }).click();
  const filled = await pixels(page);
  const box = page.getByRole("checkbox", { name: "Filled dots" });
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect.poll(() => pixels(page)).not.toBe(filled);
});
