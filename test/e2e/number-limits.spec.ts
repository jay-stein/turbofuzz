import { test, expect, type Page } from "@playwright/test";

/** Ages with a -9 "unknown" code and a few over 79, a count, and a text column. */
function people(): string {
  const lines = ["name,age,visits"];
  const ages = [34, 51, 95, 28, -9, 88, 47, 62, 19, 79, 80, 40];
  ages.forEach((age, i) => lines.push(`P${i},${age},${i + 1}`));
  return lines.join("\n");
}

async function open(page: Page): Promise<void> {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "people.csv", mimeType: "text/csv", buffer: Buffer.from(people()) });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
}

const ages = (page: Page) => page.locator('.tr .td[data-col="1"]').allInnerTexts();

test("Clean's Limit number ranges caps every number column at limits you type, counted live, with one Undo", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Clean" }).click();
  await page.locator('[data-qp="hammer-limit"]').click();
  const dialog = page.locator(".limits-modal");
  // Every number column, nothing filled in or ticked for you.
  await expect(dialog.locator(".limits-row .hammer-name")).toHaveText(["age", "visits"]);
  const row = dialog.locator(".limits-row", { has: page.locator(".hammer-name", { hasText: /^age$/ }) });
  await expect(row.getByRole("checkbox")).not.toBeChecked();
  await expect(row.locator(".limits-dim").first()).toHaveText("-9 … 95");

  // Each column's spread, all blue until a limit is typed.
  const blue = row.locator(".limits-hist .limits-bar:not(.out)");
  await expect(blue.first()).toBeAttached();
  const before = await blue.count();
  expect(before).toBeGreaterThan(3);

  // Typing a limit ticks the column, greys what it leaves out, and counts what it changes.
  await row.getByLabel("Highest for age").fill("79");
  await expect.poll(() => blue.count()).toBeLessThan(before);
  await expect(row.locator(".limits-hist .limits-line")).toHaveCount(1);
  await expect(row.getByRole("checkbox")).toBeChecked();
  await expect(row.locator(".hammer-count")).toHaveText("3 above");
  await row.getByLabel("Lowest for age").fill("0");
  await expect(row.locator(".hammer-count")).toHaveText("1 below, 3 above");
  await expect(dialog.locator(".hammer-summary")).toHaveText("1 column · 4 values moved to their limit");

  // A lowest above the highest is refused, not applied.
  await row.getByLabel("Lowest for age").fill("90");
  await expect(row.locator(".hammer-count")).toHaveText("lowest is above highest");
  await expect(dialog.getByRole("button", { name: /^Limit 1 column$|^Apply$/ })).toBeDisabled();
  await row.getByLabel("Lowest for age").fill("0");

  await dialog.getByRole("button", { name: "Limit 1 column" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("tab", { name: "Table" }).click();
  await expect.poll(() => ages(page)).toEqual(["34", "51", "79", "28", "0", "79", "47", "62", "19", "79", "79", "40"]);

  // One Undo takes the step back.
  await page.locator(".nav-action[title^='Undo']").click();
  await expect.poll(() => ages(page)).toEqual(["34", "51", "95", "28", "-9", "88", "47", "62", "19", "79", "80", "40"]);
});

test("outside values can be emptied instead, for codes like -9 that mean unknown", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Clean" }).click();
  await page.locator('[data-qp="hammer-limit"]').click();
  const dialog = page.locator(".limits-modal");
  await dialog.getByLabel("Lowest for age").fill("0");
  await dialog.getByLabel("Leave empty, to fill later").check();
  await expect(dialog.locator(".hammer-summary")).toHaveText("1 column · 1 value emptied");
  await dialog.getByRole("button", { name: "Limit 1 column" }).click();
  await page.getByRole("tab", { name: "Table" }).click();
  await expect.poll(async () => (await ages(page))[4]).not.toBe("-9");
  expect((await ages(page))[2]).toBe("95");
});

test("a number column's menu and the command bar limit one column the same way", async ({ page }) => {
  await open(page);
  // Command bar: one line.
  await page.getByRole("button", { name: /Enter a command/ }).click();
  const command = page.getByRole("textbox", { name: "Command" });
  await command.fill("limit age max 79");
  await expect(page.locator(".command-usage").first()).toContainText("limit");
  await command.press("Enter");
  // A typed step is confirmed first, in words.
  const confirm = page.locator(".confirm-modal");
  await expect(confirm).toContainText("Limited age to at most 79");
  await confirm.getByRole("button", { name: "Apply" }).click();
  await expect.poll(() => ages(page)).toEqual(["34", "51", "79", "28", "-9", "79", "47", "62", "19", "79", "79", "40"]);

  // Column menu: "Limit to a range…" for any number column, outliers or not.
  await page.locator('.th[data-col="2"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: /Limit to a range/ }).click();
  const dialog = page.locator(".limits-modal");
  await expect(dialog.locator("h2")).toHaveText("Limit “visits” to a range");
  await expect(dialog.locator(".limits-row")).toHaveCount(1);
  await dialog.getByLabel("Highest for visits").fill("10");
  await expect(dialog.locator(".hammer-count")).toHaveText("2 above");
});
