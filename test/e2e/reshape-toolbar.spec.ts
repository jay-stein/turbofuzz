import { expect, test, type Page } from "@playwright/test";

async function load(page: Page, name: string, csv: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator('input[type="file"]').first().setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Table", exact: true }).click();
}

/** One row per site: a reading per year across three columns, and a cell listing the sports played there. */
function wideWithLists(): string {
  const lines = ["site,kwh_2019,kwh_2020,kwh_2021,sports"];
  const sports = ["soccer;tennis", "golf", "tennis;golf;swim", "soccer;swim", "golf;tennis", "swim;soccer"];
  for (let i = 0; i < 12; i++) lines.push(`S${i},${i * 3},${i * 3 + 1},${i * 3 + 2},${sports[i % sports.length]}`);
  return lines.join("\n");
}

test("the Table toolbar has a labelled Reshape menu, each item with what it does", async ({ page }) => {
  await load(page, "energy.csv", wideWithLists());
  const button = page.locator(".results-bar .reshape-tool");
  await expect(button).toBeVisible();
  await expect(button).toHaveText(/Reshape/);
  await button.click();
  const menu = page.locator(".reshape-menu");
  await expect(menu.getByRole("menuitem")).toHaveText([
    /^Melt: wide → long…/,
    /^Spread: long → wide…/,
    /^Group by & aggregate…/,
    /^Explode cell lists…/,
    /^Split a column…/,
    /^Combine date \+ time…/,
    /^Transform dataset…/,
  ]);
  await expect(menu.locator(".context-example").first()).toHaveText("kwh_2019 · kwh_2020 → year · kwh");
  await page.keyboard.press("Escape");
  // Only on the Table page.
  await page.getByRole("tab", { name: "Chart", exact: true }).click();
  await expect(button).toBeHidden();
});

test("a wide table gets a Melt hint that opens with those columns stacked; a list column an Explode hint", async ({ page }) => {
  await load(page, "energy.csv", wideWithLists());
  const melt = page.locator(".reshape-hint", { hasText: "3 “kwh” columns look wide → Melt" });
  await expect(melt).toBeVisible();
  await melt.click();
  const dialog = page.getByRole("dialog", { name: "Melt: pivot longer" });
  await expect(dialog.locator(".melt-row.role-unpivot .melt-name")).toHaveText(["kwh_2019 #", "kwh_2020 #", "kwh_2021 #"]);
  await expect(dialog.locator(".melt-row.role-keep .melt-name")).toHaveText(["site", "sports"]);
  // The headers lose the shared "kwh_", so the new columns say what they are.
  await expect(dialog.getByLabel("Name of the column for the old headers")).toHaveValue("year");
  await expect(dialog.getByLabel("Name of the column for the cells")).toHaveValue("kwh");
  await expect(dialog.locator(".pv-box .pv-table").last().locator("tbody tr").first()).toContainText("2019", { timeout: 10_000 });
  await dialog.getByRole("button", { name: "Cancel" }).click();

  const explode = page.locator(".reshape-hint", { hasText: "“sports” holds lists → Explode" });
  await expect(explode).toBeVisible();
  await explode.click();
  const ex = page.getByRole("dialog").filter({ hasText: "Explode · one row per value" });
  await expect(ex.getByLabel("Column to explode")).toHaveValue("4");
  await expect(ex.getByLabel("Delimiter between the values")).toHaveValue(";");
  await ex.getByRole("button", { name: "Cancel" }).click();

  // × hides a hint.
  await page.getByRole("button", { name: /^Hide: 3 “kwh” columns/ }).click();
  await expect(melt).toHaveCount(0);
  await expect(explode).toBeVisible();
});

test("a long key/value table gets a Spread hint that opens on those columns; a plain table gets none", async ({ page }) => {
  const lines = ["site,metric,value"];
  for (let i = 0; i < 10; i++) for (const metric of ["kwh", "cost", "co2"]) lines.push(`S${i},${metric},${i * 7 + metric.length}`);
  await load(page, "long.csv", lines.join("\n"));
  const spread = page.locator(".reshape-hint", { hasText: "“metric” + “value” look long → Spread" });
  await expect(spread).toBeVisible();
  await spread.click();
  const dialog = page.getByRole("dialog", { name: "Spread: pivot wider" });
  await expect(dialog.getByLabel("Column whose values become the new headers")).toHaveValue("1");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await load(page, "plain.csv", ["name,town,age", "Ann,Perth,31", "Bob,Joondalup,42", "Cy,Perth,27", "Di,Fremantle,55", "Ed,Perth,38"].join("\n"));
  await expect(page.locator(".results-bar .reshape-tool")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator(".reshape-hint")).toHaveCount(0);
});
