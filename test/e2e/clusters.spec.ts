import { test, expect } from "@playwright/test";

/** Three kinds of customer: big spenders, regulars and lapsed, with a region that is not used to group. */
function customers(): string {
  const lines = ["customer_id,spend,visits,days_since_order,region"];
  for (let i = 0; i < 900; i++) {
    const group = i % 3;
    // Each column wobbles on its own, as real columns do.
    const wobble = (seed: number): number => ((i * seed) % 101) / 100 - 0.5;
    const spend = [6000, 1500, 400][group] * (1 + wobble(7919) * 0.3);
    const visits = [40, 25, 4][group] + Math.round(wobble(4253) * 6);
    const days = [10, 20, 220][group] + Math.round(wobble(2671) * 30);
    lines.push(`C-${10000 + i},${spend.toFixed(2)},${visits},${days},${["North", "South", "East"][i % 3]}`);
  }
  return lines.join("\n");
}

test("Clusters: fit, pick k, read the profiles, pin a row, export, add the cluster to the table", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "customers.csv", mimeType: "text/csv", buffer: Buffer.from(customers()) });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });

  await page.getByRole("tab", { name: "Clusters" }).click();
  const host = page.locator(".clu-page");
  await expect(host.getByRole("heading", { name: "Clusters" })).toBeVisible();
  // The three number columns are picked; the id is not offered.
  await expect(host.locator(".clu-feat")).toHaveCount(3);
  await expect(host.locator(".clu-feat", { hasText: "customer_id" })).toHaveCount(0);

  // The page picks the columns and k = 3 (the best of 2..8) by itself, and says so.
  await expect(host.locator(".clu-knum")).toHaveText("3", { timeout: 20_000 });
  await expect(host.locator(".clu-band")).toContainText("Picked for you");
  await expect(host.locator(".clu-band")).toContainText("k = 3 separates the groups best");
  await expect(host.locator(".clu-rail")).toContainText("Picked for you");
  // Overriding k sticks until the analyst asks for the pick again.
  await host.locator(".clu-kbar", { hasText: "5" }).click();
  await expect(host.locator(".clu-knum")).toHaveText("5");
  await expect(host.locator(".clu-band")).toContainText("Your pick: k = 5");
  await host.locator(".clu-band").getByRole("button", { name: /pick for me/ }).click();
  await expect(host.locator(".clu-knum")).toHaveText("3");
  await expect(host.locator(".clu-lg")).toHaveCount(3);
  await expect(host.locator(".clu-ccard")).toHaveCount(3);
  await expect(host.locator(".clu-heat tbody tr")).toHaveCount(3);
  // Quality and the method comparison are shown, with a suggestion.
  await expect(host.locator(".clu-quality")).toContainText(/Strong separation/);
  await expect(host.locator(".clu-quality")).toContainText(/Stable/);
  await expect(host.locator(".clu-cmp tbody tr")).toHaveCount(3, { timeout: 20_000 });
  await expect(host.locator(".clu-cmp")).toContainText("Suggested");
  // Each card has a rule in the column's own units.
  await expect(host.locator(".clu-rule code").first()).toContainText(/spend|visits|days_since_order/);

  // Rename a cluster: the legend follows.
  const name = host.locator(".clu-cname").first();
  await name.fill("Top spenders");
  await expect(host.locator(".clu-lg").first()).toContainText("Top spenders");

  // Hover and pin a point.
  const plot = host.locator(".clu-plot");
  await plot.scrollIntoViewIfNeeded();
  const box = await plot.boundingBox();
  if (box === null) throw new Error("no plot");
  let pinned = false;
  for (let step = 0; step < 40 && !pinned; step++) {
    const x = box.x + box.width * (0.2 + (step % 8) * 0.08);
    const y = box.y + box.height * (0.25 + Math.floor(step / 8) * 0.12);
    await page.mouse.move(x, y);
    if (await host.locator(".clu-tip:not(.hidden)").count()) {
      await page.mouse.click(x, y);
      pinned = await host.locator(".clu-pin:not(.hidden)").count() > 0;
    }
  }
  expect(pinned).toBe(true);
  await expect(host.locator(".clu-pin")).toContainText(/Cluster median|All rows median/);

  // Export: a PNG download, and the interactive web page window.
  const download = page.waitForEvent("download");
  await host.getByRole("button", { name: "PNG" }).click();
  expect((await download).suggestedFilename()).toMatch(/customers-clusters-2400x1520\.png/);
  await host.getByRole("button", { name: "Web page" }).click();
  await expect(page.locator(".chart-html-modal")).toBeVisible();
  await page.keyboard.press("Escape");

  // Add the cluster to the table from the big header button.
  await host.getByRole("button", { name: /Add cluster info to table/ }).click();
  const dialog = page.getByRole("dialog", { name: "Add cluster info to the table" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".addt-table th.new")).toHaveText(["cluster", "cluster_name"]);
  await expect(dialog.locator(".addt-summary")).toContainText("Top spenders");
  await dialog.getByText("Also add").first().click();
  await expect(dialog.locator(".addt-table th.new")).toHaveText(["cluster", "cluster_name", "distance_to_centre"]);
  await dialog.getByRole("button", { name: "Add column" }).click();
  await expect(host.getByRole("button", { name: /Cluster info added/ })).toBeVisible();

  await page.getByRole("tab", { name: "Table" }).click();
  await expect(page.locator(".workspace")).toContainText("distance_to_centre", { timeout: 15_000 });
  await expect(page.locator(".workspace")).toContainText("Top spenders");
});

test("a text-only table greys Outliers and Clusters, and each page says it needs numbers", async ({ page }) => {
  const lines = ["name,city,colour"];
  for (let i = 0; i < 120; i++) lines.push(`Person ${i},${["Leeds", "York", "Bath"][i % 3]},${["red", "blue"][i % 2]}`);
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "people.csv", mimeType: "text/csv", buffer: Buffer.from(lines.join("\n")) });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  for (const name of ["Outliers", "Clusters"]) {
    const tab = page.getByRole("tab", { name });
    await expect(tab).toHaveClass(/unavailable/);
    await expect(tab).toHaveAttribute("title", /No number columns/);
    await tab.click();
    await expect(page.locator(".page-empty-title:visible")).toHaveText("No numbers in this table");
  }
  await page.getByRole("tab", { name: "Outliers" }).click();
  await expect(page.getByRole("button", { name: /Add outlier info to table/ })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Other checks" })).toBeVisible();
});
