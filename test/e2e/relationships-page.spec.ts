import { expect, test, type Page } from "@playwright/test";

// The rebuilt Relationships page (next_steps.md, "PLAN (owner, 2026-12-05)"), section by section.

/**
 * 300 rows: spend and visits rise together, price moves against spend, weight in pounds and tonnes, and a city
 * that rolls up into its region (six cities, three regions).
 */
function csv(): string {
  const rows = ["spend,visits,price,weight_lb,weight_t,city,region"];
  const cities = [["Leeds", "North"], ["York", "North"], ["Bath", "South"], ["Exeter", "South"], ["Ely", "East"], ["Diss", "East"]];
  for (let i = 0; i < 300; i++) {
    const [city, region] = cities[(i * 7) % 6]!;
    // The South spends 300 more and the East 600 more, so region drives spend.
    const spend = 100 + i * 3 + ((i * 7919) % 41) + (region === "South" ? 300 : region === "East" ? 600 : 0);
    const visits = Math.round(spend / 10 + ((i * 104729) % 61));
    const price = 500 - spend / 2 + ((i * 2654435761) % 301);
    const lb = 1000 + ((i * 31) % 500) * 12;
    rows.push(`${spend},${visits},${price.toFixed(1)},${lb},${(lb / 2204.62).toFixed(2)},${city},${region}`);
  }
  return rows.join("\n");
}

async function open(page: Page, text = csv()): Promise<void> {
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "shop.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Relationships" }).click();
}

test("the correlation map covers the number columns, names one number in two units, and explains a pair", async ({ page }) => {
  await open(page);
  const map = page.locator(".rel-corr");
  await expect(map.getByRole("heading", { name: "How the number columns move together" })).toBeVisible();
  // Pounds and tonnes are one number: named, and tonnes left out of the map.
  await expect(map.locator(".rel-same")).toContainText(/weight_t is weight_lb ÷ 2,20\d/);
  await expect(map.locator(".rel-corr-row", { hasText: "weight_t" })).toHaveCount(0);
  // Four number columns remain: six pairs, the strongest one chosen to start.
  await expect(map.locator("button.rel-corr-cell")).toHaveCount(6);
  const detail = map.locator(".rel-corr-detail");
  await expect(detail.locator("h3")).toHaveText(/spend|visits|price/);
  await expect(detail).toContainText(/correlation [−-]?0\.\d\d/);
  await expect(detail.locator(".rel-tag")).toHaveText(/^(holds|shaky)$/);
  // Price moves against spend: blue, and said in words.
  const pair = map.getByRole("button", { name: /^price and spend: −0\.\d\d$/ });
  await pair.click();
  await expect(pair).toHaveAttribute("aria-pressed", "true");
  await expect(detail.locator("h3")).toHaveText("price and spend");
  await expect(detail).toContainText("move in opposite directions");
  await expect(detail).toContainText(/accounts for about \d+% of the other's ups and downs/);
  // The scatter opens on the Chart page.
  await detail.getByRole("button", { name: "Scatter plot" }).click();
  await expect(page.getByRole("tab", { name: "Chart" })).toHaveAttribute("aria-selected", "true");
});

test("the network draws each kind of link, filters by kind and reads a link in plain words", async ({ page }) => {
  await open(page);
  const net = page.locator(".rel-net");
  await expect(net.getByRole("heading", { name: "The whole table as a network" })).toBeVisible();
  await expect(net.locator(".rel-net-filter", { hasText: "Same number" })).toBeVisible({ timeout: 30_000 });
  await expect(net.locator(".rel-net-filter", { hasText: "Rolls up into" })).toBeVisible();
  await expect(net.locator(".rel-net-node").first()).toBeVisible();
  // The keyboard list reads a link into the detail panel.
  await net.locator(".rel-net-all summary").click();
  await net.locator(".rel-net-item", { hasText: "city → region" }).click();
  const detail = net.locator(".rel-net-detail");
  await expect(detail.locator("h3")).toHaveText("city → region");
  await expect(detail).toContainText("Each of the 6 values of city sits in exactly one region (3 values)");
  // Switching a kind off takes its lines away; on again brings them back.
  const rolls = net.locator(".rel-net-filter", { hasText: "Rolls up into" });
  const before = await net.locator(".rel-net-link.k-rollup").count();
  expect(before).toBeGreaterThan(0);
  await rolls.click();
  await expect(rolls).toHaveAttribute("aria-pressed", "false");
  await expect(net.locator(".rel-net-link.k-rollup")).toHaveCount(0);
  await rolls.click();
  await expect(net.locator(".rel-net-link.k-rollup")).toHaveCount(before);
});

test("the hierarchy tree nests city in region, opens a branch and sizes by a number", async ({ page }) => {
  await open(page);
  const tree = page.locator(".rel-tree");
  await expect(tree.getByRole("heading", { name: "Hierarchies" })).toBeVisible({ timeout: 30_000 });
  await expect(tree.locator(".rel-tree-chain-one")).toHaveText("region › city");
  // All rows, three regions of 100 rows, and the first region opened on its two cities.
  await expect(tree.locator(".rel-tree-node.d1")).toHaveCount(3);
  await expect(tree.locator(".rel-tree-node.d2")).toHaveCount(2);
  await expect(tree.locator(".rel-tree-node.d1").first()).toHaveAttribute("aria-label", /: 100, 33% of All rows$/);
  // Open a second region: two more cities.
  const closed = tree.locator('.rel-tree-node.d1[aria-expanded="false"]').first();
  await closed.click();
  await expect(tree.locator(".rel-tree-node.d2")).toHaveCount(4);
  // Size by spend: the root holds the sum, not the row count.
  await tree.getByLabel("Size by").selectOption({ label: "Sum of spend" });
  await expect(tree.locator(".rel-tree-node.d0")).not.toHaveAttribute("aria-label", /: 300,/);
  await expect(tree.locator(".rel-tree-node.d2")).toHaveCount(4);
});

test("what drives a number ranks the columns, reads one, and opens its averages in the Pivot View", async ({ page }) => {
  await open(page);
  const drivers = page.locator(".rel-drivers");
  await expect(drivers.getByRole("heading", { name: "What drives a number?" })).toBeVisible({ timeout: 30_000 });
  await drivers.getByLabel("Number to explain").selectOption({ label: "spend" });
  // Visits rise with spend, and that holds on rows the fit never saw.
  const first = drivers.locator(".rel-drivers-row", { hasText: /^visits/ });
  await expect(first).toHaveAttribute("aria-label", /^visits: \d+% on new rows, \d+% on all rows, holds$/);
  // weight_t is weight_lb in other units: one line, never both.
  await expect(drivers.locator(".rel-drivers-row", { hasText: "weight_t" })).toHaveCount(0);
  await first.click();
  const detail = drivers.locator(".rel-drivers-detail");
  await expect(detail.locator("h3")).toHaveText("visits → spend");
  await expect(detail).toContainText(/Each 1 more of visits goes with [\d.,]+ more spend/);
  await expect(detail.locator(".rel-drivers-groups li")).toHaveCount(5);
  await expect(detail.getByRole("button", { name: "Scatter plot" })).toBeVisible();
  // A category: region drives spend; its group averages, and on to the Pivot View.
  const region = drivers.locator(".rel-drivers-row", { hasText: /^region/ });
  await expect(region).toHaveAttribute("aria-label", /^region: \d+% on new rows, \d+% on all rows, holds$/);
  await region.click();
  await expect(detail.locator("h3")).toHaveText("region → spend");
  await expect(detail.locator(".rel-drivers-groups li")).toHaveCount(3);
  await expect(detail.locator(".rel-drivers-g")).toHaveText(["East", "North", "South"]);
  await detail.getByRole("button", { name: "Averages in the Pivot View" }).click();
  await expect(page.getByRole("tab", { name: /Pivot/ })).toHaveAttribute("aria-selected", "true");
});

test("text findings name a misspelling to fix and blanks to fill, and show the rows", async ({ page }) => {
  // 400 sales: each product sits in one category. One row misspells Kitchen, six leave the category blank.
  const products = [["Kettle", "Kitchen"], ["Toaster", "Kitchen"], ["Lamp", "Lighting"], ["Bulb", "Lighting"], ["Desk", "Office"], ["Chair", "Office"], ["Rug", "Floor"], ["Mat", "Floor"]];
  const rows = ["product,category,amount"];
  for (let i = 0; i < 400; i++) {
    const [product, category] = products[(i * 3) % 8]!;
    const cat = i === 5 ? "Kitchn" : [12, 40, 77, 101, 150, 222].includes(i) ? "" : category;
    rows.push(`${product},${cat},${10 + ((i * 37) % 90)}`);
  }
  await open(page, rows.join("\n"));
  const text = page.locator(".rel-text");
  await expect(text.getByRole("heading", { name: "In the text columns" })).toBeVisible({ timeout: 30_000 });
  const fix = text.locator(".rel-text-card.k-fix");
  await expect(fix.locator("h3")).toHaveText("1 row of category look misspelt");
  // The misspelt row is a Mat (usually Floor), but "Kitchn" is plainly Kitchen misspelt.
  await expect(fix).toContainText("Mat: “Kitchn”, which looks like “Kitchen”; Mat is usually “Floor”");
  const fill = text.locator(".rel-text-card.k-fill");
  await expect(fill.locator("h3")).toHaveText("6 blank values of category can be filled from product");
  await expect(fill).toContainText("Safe to fill");
  // Fill the blanks: confirmed, recorded in the Recipe, and the finding goes away.
  await fill.getByRole("button", { name: "Fill the blanks" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Fill the blanks" }).click();
  await expect(text.locator(".rel-text-card.k-fill")).toHaveCount(0, { timeout: 30_000 });
  await expect(fix.locator("h3")).toHaveText("1 row of category look misspelt");
  // See the misspelt row: the Table, filtered to it.
  await fix.getByRole("button", { name: /See the “Kitchn” rows/ }).click();
  await expect(page.getByRole("tab", { name: "Table" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".table-rows .tr")).toHaveCount(1);
});

test("the previous views are still on the page, under All pairs and methods", async ({ page }) => {
  await open(page);
  const fold = page.locator(".rel-analysts");
  await expect(fold.locator("summary")).toHaveText("All pairs and methods (for analysts)");
  await expect(fold).not.toHaveAttribute("open");
  await fold.locator("summary").click();
  await expect(fold).toHaveAttribute("open", "");
});

test("headline cards lead the page and take you to their section; the tree opens all at once", async ({ page }) => {
  await open(page);
  const heads = page.locator(".rel-head");
  await expect(heads.first()).toBeVisible({ timeout: 30_000 });
  // Pounds and tonnes: one number twice heads the page, and a city inside its region comes next.
  await expect(heads.nth(0)).toContainText("weight_t is weight_lb in other units");
  await expect(heads.nth(1)).toContainText("region › city: every city sits inside one region.");
  await heads.nth(1).getByRole("button", { name: "Show me ↓" }).click();
  await expect(page.locator(".rel-tree")).toBeInViewport();
  const tree = page.locator(".rel-tree");
  await tree.getByRole("button", { name: "Open all" }).click();
  await expect(tree.locator(".rel-tree-node.d2")).toHaveCount(6);
  await expect(tree.getByRole("button", { name: "Close all" })).toBeVisible();
  await tree.getByRole("button", { name: "Close all" }).click();
  await expect(tree.locator(".rel-tree-node.d2")).toHaveCount(0);
});
