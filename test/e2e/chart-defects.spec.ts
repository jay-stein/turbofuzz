import { test, expect, type Page } from "@playwright/test";

/** Weekly sales for two regions and two products: a date, two categories and two numbers. */
function sales(): string {
  const lines = ["week,region,product,amount,units"];
  let d = Date.UTC(2023, 0, 2);
  for (let i = 0; i < 80; i++) {
    const day = new Date(d).toISOString().slice(0, 10);
    for (const region of ["North", "South", "East"]) {
      for (const product of ["Tea", "Coffee"]) {
        lines.push(`${day},${region},${product},${100 + ((i * 7 + region.length * 13 + product.length) % 90)},${5 + (i % 11)}`);
      }
    }
    d += 7 * 86_400_000;
  }
  return lines.join("\n");
}

async function load(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1500, height: 950 });
  // These tests work the settings under Refine and Format, which are closed until opened.
  await page.addInitScript(() => {
    localStorage.setItem("turbofuzz.charts.refineOpen", "1");
    localStorage.setItem("turbofuzz.charts.formatOpen", "1");
  });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "sales.csv", mimeType: "text/csv", buffer: Buffer.from(sales()) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
}

const card = (page: Page) => page.locator(".chart-card:not(.hidden)");
const select = (page: Page, label: string) => card(page).locator(`select[aria-label="${label}"]`);
const field = (page: Page, name: string) =>
  page.locator(".chart-add-field").filter({ has: page.locator(".chart-add-field-name", { hasText: new RegExp(`^${name}$`) }) });

/** Pixels of the plot that are not its most common colour: zero on a chart that drew nothing. */
async function ink(page: Page): Promise<number> {
  return card(page).locator("canvas").first().evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let saturated = 0;
    for (let i = 0; i < data.length; i += 4) {
      const max = Math.max(data[i], data[i + 1], data[i + 2]);
      const min = Math.min(data[i], data[i + 1], data[i + 2]);
      if (data[i + 3] > 0 && max - min > 60) saturated++;
    }
    return saturated;
  });
}

async function barChart(page: Page): Promise<void> {
  await page.getByRole("tab", { name: "Chart", exact: true }).click();
  await field(page, "region").click();
  await field(page, "amount").click();
  await page.locator(".chart-add-recs .chart-add-tile").first().click();
  await expect(card(page)).toContainText("amount by region");
}

test("a bar chart split by a second field shows no X or Y pickers, and keeps the split when the value changes", async ({ page }) => {
  await load(page);
  await barChart(page);
  await select(page, "Group by").selectOption({ label: "product (Category)" });
  await expect(card(page)).toContainText("grouped by product");
  await expect(select(page, "X column")).toBeHidden();
  await expect(select(page, "Y column")).toBeHidden();

  await select(page, "Value column").selectOption({ label: "units (Integer)" });
  await expect(card(page)).toContainText("units by region grouped by product");
  await expect(select(page, "Group by")).toHaveValue(await select(page, "Group by").locator("option", { hasText: "product" }).getAttribute("value") ?? "");
});

test("weekly data drawn by day and split into series still draws its lines, with and without a running total", async ({ page }) => {
  await load(page);
  await page.getByRole("tab", { name: "Chart", exact: true }).click();
  await field(page, "week").click();
  await field(page, "amount").click();
  await page.locator(".chart-add-recs .chart-add-tile").first().click();
  await select(page, "Bucket").selectOption({ label: "Day" });
  await select(page, "Group by").selectOption({ label: "region (Category)" });
  await expect(card(page)).toContainText("grouped by region");
  await expect.poll(() => ink(page)).toBeGreaterThan(200);
  await expect(select(page, "X column")).toBeHidden();

  await select(page, "Chart calculation").selectOption({ label: "Cumulative" });
  await expect(card(page)).toContainText("Cumulative");
  await expect.poll(() => ink(page)).toBeGreaterThan(200);
});

test("a rolling window takes any size and statistic, and % change any look-back, named in the chart's own units", async ({ page }) => {
  await load(page);
  await page.getByRole("tab", { name: "Chart", exact: true }).click();
  await field(page, "week").click();
  await field(page, "amount").click();
  await page.locator(".chart-add-recs .chart-add-tile").first().click();
  await select(page, "Bucket").selectOption({ label: "Week" });
  const windowInput = card(page).getByRole("spinbutton", { name: "Rolling window, in periods" });
  const lagInput = card(page).getByRole("spinbutton", { name: "Compare with this many periods back" });
  await expect(windowInput).toBeHidden();

  await select(page, "Chart calculation").selectOption({ label: "Rolling" });
  await expect(windowInput).toHaveValue("7");
  await expect(card(page)).toContainText("Rolling mean of 7 weeks");
  await windowInput.fill("4");
  await windowInput.press("Enter");
  await select(page, "Rolling statistic").selectOption({ label: "Sum" });
  await expect(card(page)).toContainText("Rolling sum of 4 weeks");
  await expect.poll(() => ink(page)).toBeGreaterThan(200);
  await expect(lagInput).toBeHidden();

  await select(page, "Chart calculation").selectOption({ label: "% change" });
  await expect(windowInput).toBeHidden();
  await expect(card(page)).toContainText("% change from the previous week");
  await lagInput.fill("4");
  await lagInput.press("Enter");
  await expect(card(page)).toContainText("% change from 4 weeks before");
  await expect(card(page).locator(".chart-tag-unit", { hasText: "weeks back" })).toBeVisible();
  await expect.poll(() => ink(page)).toBeGreaterThan(200);
});

test("a % change goes below zero on a % axis, inside the plot, and its first periods are explained, not called missing", async ({ page }) => {
  // Every label drawn on a canvas, with its height, so the axis and the note can be read.
  await page.addInitScript(() => {
    const drawn: { text: string; y: number }[] = [];
    (window as unknown as { drawn: typeof drawn }).drawn = drawn;
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text: string, x: number, y: number, ...rest: [number?]) {
      drawn.push({ text: String(text), y });
      return fillText.call(this, text, x, y, ...rest);
    };
  });
  await load(page);
  await page.getByRole("tab", { name: "Chart", exact: true }).click();
  await field(page, "week").click();
  await field(page, "amount").click();
  await page.locator(".chart-add-recs .chart-add-tile").first().click();
  await select(page, "Bucket").selectOption({ label: "Week" });
  const drawn = (): Promise<string[]> =>
    page.evaluate(() => {
      const all = (window as unknown as { drawn: { text: string }[] }).drawn;
      const texts = all.map((entry) => entry.text);
      all.length = 0;
      return texts;
    });
  await select(page, "Chart calculation").selectOption({ label: "% change" });
  const lagInput = card(page).getByRole("spinbutton", { name: "Compare with this many periods back" });
  await drawn();
  await lagInput.fill("2");
  await lagInput.press("Enter");
  await expect(card(page)).toContainText("% change from 2 weeks before");
  await page.waitForTimeout(300);
  const texts = await drawn();
  // The axis reads in percent and reaches below zero; no tick is a bare fraction.
  expect(texts.some((text) => /^-\d+(\.\d+)?%$/.test(text))).toBe(true);
  expect(texts).toContain("0%");
  expect(texts.some((text) => /^0\.\d+$/.test(text))).toBe(false);
  expect(texts.some((text) => text.includes("first 2 weeks: nothing earlier to compare with"))).toBe(true);
  expect(texts.some((text) => /no data/.test(text))).toBe(false);
});

test("monthly readings are drawn by month on Auto, so a Difference is month on month, not a sawtooth of empty weeks", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 950 });
  await page.goto("/");
  const lines = ["month,amount"];
  for (let i = 0; i < 18; i++) lines.push(`${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-15,${100 + i * 10}`);
  await page.locator('input[type="file"]').setInputFiles({ name: "monthly.csv", mimeType: "text/csv", buffer: Buffer.from(lines.join("\n")) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Chart", exact: true }).click();
  await field(page, "month").click();
  await field(page, "amount").click();
  await page.locator(".chart-add-recs .chart-add-tile").first().click();
  await expect(select(page, "Bucket").locator("option").first()).toHaveText("Auto (month)");
  // A count of rows draws month-wide bins too, not 75 weekly ones.
  await expect(card(page)).toContainText(/1[78] bins/);
  await select(page, "Value column").selectOption({ label: "amount (Integer)" });
  await expect(card(page)).toContainText("18 groups");
  await select(page, "Chart calculation").selectOption({ label: "Difference" });
  await expect(card(page)).toContainText("Difference from the previous month");
});

test("changing the chart type never leaves a chart split by the field it is laid out by", async ({ page }) => {
  await load(page);
  await page.getByRole("tab", { name: "Chart", exact: true }).click();
  await field(page, "week").click();
  await field(page, "amount").click();
  await page.locator(".chart-add-recs .chart-add-tile").first().click();
  await select(page, "Group by").selectOption({ label: "region (Category)" });
  await card(page).locator("button.chart-kind-button").click();
  await page.locator("button:visible", { hasText: /^Bar$/ }).last().click();
  await expect(card(page)).toContainText("Bar:");
  // Lay the bars out by region, the field they are already split by: the split has to go.
  await select(page, "Chart column").selectOption({ label: "region (Category)" });
  await expect(card(page)).toContainText("amount by region");
  await expect(card(page)).not.toContainText("by region grouped by region");
});

test("Pivot heatmap on a pivot with a column field opens a heatmap chart of it", async ({ page }) => {
  await load(page);
  await page.getByRole("tab", { name: "Pivot View", exact: true }).click();
  const host = page.locator(".views-host");
  await host.getByLabel("Add a column field").first().click();
  await page.locator(".menu, [role=menu]").last().getByText("product", { exact: false }).first().click();
  const heatmap = host.locator("button", { hasText: /^Pivot heatmap$/ }).first();
  await expect(heatmap).toBeEnabled();
  await heatmap.click();
  await expect(page.getByRole("tab", { name: "Chart", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(card(page)).toContainText("Pivot heatmap");
});

test("a date and two numbers draw two lines; a value can be added or removed, and Group by takes over the split", async ({ page }) => {
  await load(page);
  await page.getByRole("tab", { name: "Chart", exact: true }).click();
  await field(page, "week").click();
  await field(page, "amount").click();
  await page.locator(".chart-add-recs .chart-add-tile").first().click();
  await expect(card(page).locator(".chart-legend-item")).toHaveCount(0);
  await select(page, "Add another value").selectOption({ label: "units" });
  await expect(card(page).locator(".chart-summary")).toContainText("amount, units");
  await expect(card(page).locator(".chart-legend-item")).toHaveText(["amount", "units"]);
  await expect.poll(() => ink(page)).toBeGreaterThan(200);

  await card(page).getByRole("button", { name: "Remove units" }).click();
  await expect(card(page).locator(".chart-legend-item")).toHaveCount(0);
  await expect(card(page).locator(".chart-summary")).not.toContainText("units");

  await select(page, "Add another value").selectOption({ label: "units" });
  await expect(card(page).locator(".chart-legend-item")).toHaveText(["amount", "units"]);

  // A chart is split one way at a time: by a field, or by its values.
  await select(page, "Group by").selectOption({ label: "region (Category)" });
  await expect(card(page).locator(".chart-summary")).toContainText("grouped by region");
  await expect(card(page).locator(".chart-summary")).not.toContainText("units");
  await expect(select(page, "Add another value")).toBeHidden();
});
