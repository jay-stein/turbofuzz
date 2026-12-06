import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const file = (name: string, text: string) => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
// 10 orders: 5 exact, a lower-case key, a trailing space, a missing hyphen, a key not in the list, a blank.
const ORDERS = [
  "order_id,customer_id,revenue",
  "O1,C-001,10", "O2,C-002,20", "O3,C-003,30", "O4,C-001,40", "O5,C-002,50",
  "O6,c-003,60", "O7,C-001 ,70", "O8,C002,80", "O9,C-999,90", "O10,,100",
].join("\n");
const CUSTOMERS = ["customer_id,segment,tier", "C-001,Enterprise,Gold", "C-002,SMB,Silver", "C-003,Mid,Bronze"].join("\n");

async function openJoin(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto("/");
  await page.getByRole("radio", { name: /Join two tables/ }).click();
  for (const [label, chosen] of [["Drop the first table", file("orders.csv", ORDERS)], ["Drop the second table", file("customers.csv", CUSTOMERS)]] as const) {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: new RegExp(label) }).click();
    await (await chooser).setFiles(chosen);
  }
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator(".join-mode h1")).toHaveText("Bring columns in from another table", { timeout: 20_000 });
}

test("join two tables: the key is found, every control re-counts, unmatched rows are explained, and the join is a Recipe step", async ({ page }) => {
  await openJoin(page);
  const join = page.locator(".join-mode");
  await expect(join.getByLabel("Key column in your table")).toHaveValue("1");
  await expect(join.locator(".jn-ring-pct")).toHaveText("50.0%");
  await expect(join.locator(".jn-sentence")).toContainText("Every row gets segment and tier from its match in customers.csv");

  // Looser settings pair more, and the reasons for the rest shrink with them.
  await join.getByText("Ignore spaces and accents", { exact: true }).click();
  await expect(join.locator(".jn-ring-pct")).toHaveText("60.0%");
  await join.getByText("Capitals matter", { exact: true }).click();
  await expect(join.locator(".jn-ring-pct")).toHaveText("70.0%");
  await join.getByText("Allow typos (fuzzy)", { exact: true }).click();
  await expect(join.locator(".jn-ring-pct")).toHaveText("80.0%");
  await expect(join.locator(".jn-review-list summary")).toContainText("Review the 1 fuzzy pair");
  await expect(join.locator("#jn-unmatched-title")).toHaveText("Rows with no match: 2");
  await expect(join.locator(".jn-reasons")).toContainText("Not in customers.csv");
  await expect(join.locator(".jn-reasons")).toContainText("No key at all");

  // Leaving them out changes the shape, and says what that costs.
  await join.getByRole("button", { name: "Leave them out" }).click();
  await expect(join.locator(".jn-summary")).toHaveText("8 rows × 5 columns");
  await expect(join.locator(".jn-consequence")).toContainText("drop out of every count");
  await join.getByRole("button", { name: /Keep them/ }).click();
  await expect(join.locator(".jn-summary")).toHaveText("10 rows × 5 columns");

  const scan = await new AxeBuilder({ page }).include(".join-mode").analyze();
  expect(scan.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(" ")}: ${n.any.map((c) => c.message).join("; ")}`))).toEqual([]);

  await join.getByRole("button", { name: "Join and open" }).click();
  await expect(join).toHaveCount(0);
  await expect(page.locator(".nav-actions button", { hasText: /^Recipe/ })).toHaveText("Recipe (1)", { timeout: 15_000 });
  await expect.poll(() => page.locator(".table-header .th-label").allInnerTexts()).toEqual(["order_id", "customer_id", "revenue", "segment", "tier"]);
});

test("cancel leaves nothing behind: the front page, no table, no step", async ({ page }) => {
  await openJoin(page);
  await page.locator(".join-mode").getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".join-mode")).toHaveCount(0);
  await expect(page.locator(".workspace")).toBeHidden();
});
