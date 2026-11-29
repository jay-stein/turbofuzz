import { test, expect } from "@playwright/test";

const CSV = "id,region,amount\n1,North,10\n2,South,20\n3,North,30\n";

test("resting on a column name shows its inspector; moving away closes it and a click keeps it", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
  await page.locator(".nav-row").waitFor();
  await page.getByRole("tab", { name: "Table" }).click();
  const label = page.locator(".th-label", { hasText: /^region$/ });
  const panel = page.locator(".column-inspector");

  await label.hover();
  await expect(panel).toBeVisible();
  await expect(panel).toHaveClass(/hover/);
  await expect(panel).toContainText("region");
  // With one open, the next header's panel swaps in at once.
  await page.locator(".th-label", { hasText: /^amount$/ }).hover();
  await expect(panel).toHaveAttribute("aria-label", "About column “amount”", { timeout: 60 });
  await page.mouse.move(5, 5);
  await expect(panel).toBeHidden();

  await label.hover();
  await expect(panel).toBeVisible();
  await label.click();
  await expect(panel).not.toHaveClass(/hover/);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(400); // longer than the hover grace period
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
});

test("the hover panel never blocks the column menu: right-click the header or the panel itself", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
  await page.locator(".nav-row").waitFor();
  await page.getByRole("tab", { name: "Table" }).click();
  const label = page.locator(".th-label", { hasText: /^region$/ });
  const panel = page.locator(".column-inspector");
  const menu = page.locator(".cmenu");

  // The panel opens under the whole header cell, so the header stays uncovered.
  await label.hover();
  await expect(panel).toBeVisible();
  const cell = await label.evaluate((node) => node.closest(".th")!.getBoundingClientRect().bottom);
  expect((await panel.boundingBox())!.y).toBeGreaterThanOrEqual(cell);
  // Moving down from the name into the panel (across the type line) keeps it open.
  const box = (await panel.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 30, { steps: 6 });
  await page.waitForTimeout(400);
  await expect(panel).toBeVisible();
  await label.hover();

  // Right-click the name while the panel shows: the menu opens and the panel gets out of its way.
  await label.click({ button: "right" });
  await expect(menu).toBeVisible();
  await expect(panel).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  // Right-click on the panel itself: the same column's menu.
  await page.mouse.move(5, 5);
  await label.hover();
  await expect(panel).toBeVisible();
  await panel.click({ button: "right" });
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute("aria-label", /region/);
  await expect(panel).toBeHidden();
  await page.keyboard.press("Escape");

  // Or with a plain click: the panel's own "Menu options" button.
  await page.mouse.move(5, 5);
  await label.hover();
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: /Menu options/ }).click();
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute("aria-label", /region/);
  await expect(panel).toBeHidden();
});

test("double-clicking a column name renames it in place; Escape keeps the old name", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
  await page.locator(".nav-row").waitFor();
  await page.getByRole("tab", { name: "Table" }).click();
  await page.locator(".th-label", { hasText: /^region$/ }).dblclick();
  const box = page.locator(".th-rename");
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("region");
  // The inspector the first click opened gets out of the way.
  await expect(page.locator(".column-inspector")).toBeHidden();
  await box.fill("area");
  await box.press("Enter");
  await expect(page.locator(".th-label", { hasText: /^area$/ })).toBeVisible();
  await expect(page.locator(".th-label", { hasText: /^region$/ })).toHaveCount(0);

  await page.locator(".th-label", { hasText: /^amount$/ }).dblclick();
  await page.locator(".th-rename").fill("nope");
  await page.locator(".th-rename").press("Escape");
  await expect(page.locator(".th-label", { hasText: /^amount$/ })).toBeVisible();
});

test("every column name to snake_case from the header menu, and Undo puts them back", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: Buffer.from("Order ID,Ship Region,amount\n1,North,10\n2,South,20\n") });
  await page.locator(".nav-row").waitFor();
  await page.getByRole("tab", { name: "Table" }).click();
  await page.locator(".th-label", { hasText: /^amount$/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: /All column names/ }).click();
  await page.getByRole("menuitem", { name: /^snake_case/ }).click();
  await expect(page.locator(".th-label", { hasText: /^order_id$/ })).toBeVisible();
  await expect(page.locator(".th-label", { hasText: /^ship_region$/ })).toBeVisible();
  await expect(page.locator(".toast")).toContainText("Renamed 2 columns to snake_case");
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".th-label", { hasText: /^Order ID$/ })).toBeVisible();
});

test("on a short screen the panel stays below the header, so the name can still be double-clicked; the panel's own name renames too", async ({ page }) => {
  // A text column with junk, near-duplicates and a pattern: a tall panel, taller than the room under the header.
  const lines = ["id,region,amount"];
  for (let i = 0; i < 60; i++) lines.push(`${i},${["North", "north", "N/A", "South", "SOUTH", "-", "East"][i % 7]},${i * 3}`);
  await page.setViewportSize({ width: 1280, height: 520 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: Buffer.from(lines.join("\n")) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Table" }).click();
  const label = page.locator(".th-label", { hasText: /^region$/ });
  const panel = page.locator(".column-inspector");

  await label.hover();
  await expect(panel).toBeVisible();
  const header = await label.evaluate((node) => node.closest(".th")!.getBoundingClientRect().bottom);
  const box = (await panel.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(header);
  expect(box.y + box.height).toBeLessThanOrEqual(520);
  // What does not fit scrolls inside the panel.
  expect(await panel.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);

  // Hovered, then a double-click on the header's name: it renames, as it does with no panel.
  await label.dblclick();
  await page.locator(".th-rename").fill("area");
  await page.locator(".th-rename").press("Enter");
  await expect(page.locator(".th-label", { hasText: /^area$/ })).toBeVisible();

  // Or double-click the name at the top of the panel.
  const area = page.locator(".th-label", { hasText: /^area$/ });
  await area.click();
  await expect(panel).toBeVisible();
  await panel.locator(".inspector-name").dblclick();
  const box2 = panel.locator(".inspector-rename");
  await expect(box2).toBeFocused();
  await expect(box2).toHaveValue("area");
  await box2.fill("zone");
  await box2.press("Enter");
  await expect(page.locator(".th-label", { hasText: /^zone$/ })).toBeVisible();
  await expect(panel).toBeHidden();

  // Escape in the panel's box keeps the name and the panel.
  await page.locator(".th-label", { hasText: /^zone$/ }).click();
  await panel.locator(".inspector-name").dblclick();
  await panel.locator(".inspector-rename").fill("nope");
  await panel.locator(".inspector-rename").press("Escape");
  await expect(panel.locator(".inspector-name")).toHaveText("zone");
  await expect(panel).toBeVisible();
});
