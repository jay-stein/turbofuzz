import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/** 400 days × 15 carriers (6,000 day × carrier pairs, more than one request used to bring back), a weight, and a type. */
function cargo(): string {
  const lines = ["date,carrier,tons,weight,kind"];
  for (let d = 0; d < 400; d++) {
    const day = new Date(Date.UTC(2023, 0, 1) + d * 86_400_000).toISOString().slice(0, 10);
    for (let c = 1; c <= 15; c++) {
      const tons = (16 - c) * 100 + (d % 7);
      lines.push(`${day},C${String(c).padStart(2, "0")},${tons},${tons * 2.2 + (d % 5)},${["Cargo", "Mail", "Express"][(c + d) % 3]}`);
    }
  }
  return lines.join("\n");
}

const card = (page: Page) => page.locator(".chart-card:not(.hidden)");

async function chart(page: Page, fields: string[], type: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "cargo.csv", mimeType: "text/csv", buffer: Buffer.from(cargo()) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Chart" }).click();
  await page.locator(".chart-add-panel").waitFor();
  for (const name of fields) {
    await page.locator(".chart-add-field").filter({ has: page.locator(".chart-add-field-name", { hasText: new RegExp(`^${name}$`) }) }).click();
  }
  await page.locator(".chart-add-panel").getByRole("button", { name: new RegExp(`^${type}`) }).first().click();
  await card(page).locator("canvas").first().waitFor();
  await page.waitForTimeout(300);
}

async function openFormat(page: Page): Promise<void> {
  const details = card(page).locator("details", { has: page.locator("summary", { hasText: "Format" }) }).first();
  if (!(await details.evaluate((node) => (node as HTMLDetailsElement).open))) await details.locator("summary").first().click();
}

/** A fingerprint of what the chart's canvas shows now. */
async function pixels(page: Page): Promise<string> {
  return card(page).locator("canvas").first().evaluate((node) => {
    const c = node as HTMLCanvasElement;
    const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let hash = 0;
    for (let i = 0; i < data.length; i += 4) hash = (hash * 31 + data[i]! + data[i + 1]! * 7 + data[i + 2]! * 13) | 0;
    return `${c.width}x${c.height}:${hash}`;
  });
}

/** Distinct colours in a band of rows of a PNG (sampled), read in the page. */
async function bandColours(page: Page, png: Buffer, fromBottom: number): Promise<number> {
  return page.evaluate(
    async ({ data, fromBottom }) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      const band = ctx.getImageData(0, bitmap.height - fromBottom, bitmap.width, fromBottom).data;
      const seen = new Set<number>();
      // Saturated colours only: the swatches, not the text or the background.
      for (let i = 0; i < band.length; i += 4) {
        const r = band[i]!, g = band[i + 1]!, b = band[i + 2]!;
        if (Math.max(r, g, b) - Math.min(r, g, b) > 60) seen.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
      }
      return seen.size;
    },
    { data: png.toString("base64"), fromBottom },
  );
}

async function downloadPng(page: Page): Promise<Buffer> {
  await card(page).locator(".chart-more").click();
  await page.getByRole("menuitem", { name: "Download PNG" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitemradio", { name: "1280 × 720" }).click();
  return readFileSync((await (await download).path())!);
}

test("a line split by 15 carriers: its legend names the column, each line its own colour, and a click hides one", async ({ page }) => {
  await chart(page, ["date", "tons", "carrier"], "Line");
  const legend = card(page).locator(".chart-legend");
  await expect(legend.locator(".chart-legend-title")).toHaveText("carrier");
  const items = legend.locator(".chart-legend-item");
  // The ten largest and Other.
  await expect(items).toHaveCount(11);
  await expect(items.last()).toHaveText("Other");
  // No two lines share a colour (numbered among all 15, the top ten used to repeat some).
  const colours = await legend.locator(".chart-legend-swatch").evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).style.background));
  expect(new Set(colours).size).toBe(11);
  await expect(legend.locator(".chart-legend-hint")).toHaveText("Click a name to hide it, double-click to show only it");

  const shown = await pixels(page);
  await items.filter({ hasText: /^C01$/ }).click();
  await expect(items.filter({ hasText: /^C01$/ })).toHaveAttribute("aria-pressed", "false");
  await expect(card(page).locator(".chart-note")).toContainText("10 of 15 series shown");
  expect(await pixels(page)).not.toBe(shown);
  await legend.getByRole("button", { name: "Show all (1 hidden)" }).click();
  await expect(items.filter({ hasText: /^C01$/ })).toHaveAttribute("aria-pressed", "true");
  await expect(card(page).locator(".chart-note")).toContainText("11 of 15 series shown");
  await page.waitForTimeout(500);

  // As in Plotly: a double-click shows that name alone; single clicks then add others back; a double-click on the one shown alone shows all.
  const pressed = () => items.evaluateAll((nodes) => nodes.filter((node) => node.getAttribute("aria-pressed") === "true").map((node) => node.textContent));
  await items.filter({ hasText: /^C03$/ }).click();
  await items.filter({ hasText: /^C03$/ }).click();
  await expect.poll(pressed).toEqual(["C03"]);
  await page.waitForTimeout(500);
  await items.filter({ hasText: /^C05$/ }).click();
  await expect.poll(pressed).toEqual(["C03", "C05"]);
  await page.waitForTimeout(500);
  await items.filter({ hasText: /^C05$/ }).click();
  await page.waitForTimeout(500);
  await items.filter({ hasText: /^C03$/ }).click();
  await items.filter({ hasText: /^C03$/ }).click();
  await expect(items.locator(":scope[aria-pressed=false]")).toHaveCount(0);
  await expect(card(page).locator(".chart-note")).toContainText("11 of 15 series shown");
});

test("a daily line split by carrier keeps every day: 6,000 day × carrier pairs are not cut at 5,000", async ({ page }) => {
  await chart(page, ["date", "tons", "carrier"], "Line");
  await card(page).getByLabel("Bucket", { exact: true }).first().selectOption({ label: "Day" });
  // One row per day in the data behind it: at 5,000 pairs in date order it stopped at day 333.
  await expect(card(page).locator("summary", { hasText: "Data behind this chart" })).toContainText("400 rows");
  await expect(card(page).locator(".chart-note")).not.toContainText("left out");
});

test("Format's Legend switch hides it on screen and in the PNG; Undo brings it back; lines can be named at their ends", async ({ page }) => {
  await chart(page, ["date", "tons", "carrier"], "Line");
  const withLegend = await downloadPng(page);
  // The swatches' colours in a band at the bottom of the picture.
  expect(await bandColours(page, withLegend, 50)).toBeGreaterThan(5);

  await openFormat(page);
  const legendSwitch = page.getByRole("checkbox", { name: "Show the legend" });
  await expect(legendSwitch).toBeChecked();
  await legendSwitch.uncheck();
  await expect(card(page).locator(".chart-legend")).toBeHidden();
  const withoutLegend = await downloadPng(page);
  expect(await bandColours(page, withoutLegend, 50)).toBeLessThan(await bandColours(page, withLegend, 50));
  await card(page).getByRole("button", { name: "Undo" }).click();
  await expect(card(page).locator(".chart-legend")).toBeVisible();
  await expect(legendSwitch).toBeChecked();

  const plain = await pixels(page);
  const names = page.getByRole("checkbox", { name: "Name each line at its end" });
  await names.check();
  await expect.poll(() => pixels(page)).not.toBe(plain);
  // The names are drawn as text right of the plot.
  const texts = await card(page).locator("canvas.chart-canvas").first().evaluate((canvas) => (window as unknown as { __chartTexts?: (c: HTMLCanvasElement) => { text: string }[] }).__chartTexts?.(canvas as HTMLCanvasElement) ?? null);
  if (texts !== null) expect(texts.map((t) => t.text)).toContain("C01");
  await names.uncheck();
  await expect.poll(() => pixels(page)).toBe(plain);
});

test("a scatter coloured by a type has a legend: a click hides that type's dots", async ({ page }) => {
  await chart(page, ["tons", "weight", "kind"], "Scatter");
  const legend = card(page).locator(".chart-legend");
  await expect(legend.locator(".chart-legend-title")).toHaveText("kind");
  await expect(legend.locator(".chart-legend-item")).toHaveCount(3);
  expect((await legend.locator(".chart-legend-item").allTextContents()).sort()).toEqual(["Cargo", "Express", "Mail"]);
  const shown = await pixels(page);
  await legend.locator(".chart-legend-item", { hasText: "Mail" }).click();
  await expect(legend.locator(".chart-legend-item", { hasText: "Mail" })).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => pixels(page)).not.toBe(shown);
  await legend.getByRole("button", { name: /^Show all/ }).click();
  await expect.poll(() => pixels(page)).toBe(shown);
});
