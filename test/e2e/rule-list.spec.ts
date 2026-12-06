import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { buildXlsx } from "../../src/ui/xlsx-writer.js";

// 40 expenses: 20 on the list, then capitals (6), a missing hyphen (5), a digit off (3), not on it (4), "TBC" (2).
function expenses(): string {
  const codes = [...Array(20).fill("CC-1000"), ...Array(6).fill("cc-2210"), ...Array(5).fill("CC3150"), ...Array(3).fill("CC-7730"), ...Array(4).fill("CC-9999"), "TBC", "TBC"];
  return ["id,cost_centre,amount", ...codes.map((code, i) => `${i + 1},${code},${(i * 13) % 97}`)].join("\n");
}

async function openRules(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "expenses.csv", mimeType: "text/csv", buffer: Buffer.from(expenses()) });
  await expect(page.locator(".workspace")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Clean" }).click();
  await page.getByRole("tab", { name: /^Rules/ }).click();
}

test("a list rule loads its values from a workbook, and its failures are fixed to the list on a page that shows every pair", async ({ page }) => {
  await openRules(page);
  const form = page.locator(".qp-rule-form");
  await form.getByLabel("Column", { exact: true }).selectOption("cost_centre");
  await form.getByLabel("Rule type").selectOption("inList");

  const book = await buildXlsx([
    { name: "Codes", headers: ["name", "code"], rows: [["Ops", "CC-1000"], ["Sales", "CC-2210"], ["IT", "CC-3150"], ["Field", "CC-7731"], ["HR", "CC-5000"]] },
    { name: "Retired", headers: ["code"], rows: [["CC-0001"]] },
  ]);
  const chooser = page.waitForEvent("filechooser");
  await form.getByRole("button", { name: "From a file…" }).click();
  await (await chooser).setFiles({ name: "centres.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(book) });

  const dialog = page.getByRole("dialog", { name: "Load the allowed values for “cost_centre”" });
  await expect(dialog.getByRole("radio", { name: "Codes" })).toHaveAttribute("aria-checked", "true");
  await expect(dialog.getByRole("radio", { name: /^code/ })).toHaveAttribute("aria-checked", "true", { timeout: 15_000 });
  await expect(dialog.getByRole("radio", { name: /^code/ })).toContainText("Picked");
  await expect(dialog.locator(".ls-label").last()).toHaveText("The list: 5 values");
  await dialog.getByRole("button", { name: "Use these 5 values" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(form.locator(".qp-rule-list-chip")).toContainText("5 values from centres.xlsx › Codes · code");
  await form.getByRole("button", { name: "Add rule" }).click();

  const rule = page.locator(".qp-rule[data-rule]").filter({ hasText: "cost_centre" });
  await expect(rule).toContainText("is one of the 5 values in centres.xlsx › Codes · code");
  await expect(rule.locator(".qp-rule-status")).toContainText("20 fail", { timeout: 10_000 });
  await rule.getByRole("button", { name: "Fix to the list…" }).click();

  const fix = page.locator(".lf-page");
  await expect(fix.locator("h1")).toHaveText("Fix “cost_centre” to centres.xlsx › Codes · code", { timeout: 15_000 });
  // Typos at Normal, capitals ignored: the capitals and the hyphen are fixed; a digit off needs Loose.
  await expect(fix.locator(".lf-group.safe .lf-from")).toHaveText(["cc-2210", "CC3150"]);
  await expect(fix.locator(".lf-group.close .lf-pair")).toContainText("needs typos at Loose");
  await expect(fix.locator(".lf-group.none")).toContainText("CC-9999");
  await expect(fix.locator(".jn-summary")).toHaveText("Fix 2 values in 11 rows");
  await expect(fix.locator(".lf-after")).toHaveText("9 after this fix");
  // At Loose it is listed, never ticked for you.
  await fix.locator("#lf-strictness").fill("2");
  await expect(fix.locator(".lf-group.risky .lf-pair")).toContainText("CC-7730");
  await expect(fix.locator(".lf-group.risky input")).not.toBeChecked();
  await expect(fix.locator(".jn-summary")).toHaveText("Fix 2 values in 11 rows");

  await fix.getByText("Capitals matter", { exact: true }).click();
  await expect(fix.locator(".jn-summary")).toHaveText("Fix 1 value in 5 rows");
  await expect(fix.locator(".lf-group.close")).toContainText("untick “Capitals matter”");
  await fix.getByText("Capitals matter", { exact: true }).click();
  await fix.locator(".lf-group.risky input").check();
  await expect(fix.locator(".jn-summary")).toHaveText("Fix 3 values in 14 rows");
  await expect(fix.locator(".jn-summary-note")).toContainText("need the list fixed");

  const scan = await new AxeBuilder({ page }).include(".lf-page").analyze();
  expect(scan.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(" ")}: ${n.any.map((c) => c.message).join("; ")}`))).toEqual([]);

  await fix.getByRole("button", { name: "Fix 3 values" }).click();
  await expect(fix).toHaveCount(0);
  // Only CC-9999 and TBC are left.
  await expect(rule.locator(".qp-rule-status")).toContainText("6 fail", { timeout: 15_000 });
});

test("cancelling the fix changes nothing", async ({ page }) => {
  await openRules(page);
  const form = page.locator(".qp-rule-form");
  await form.getByLabel("Column", { exact: true }).selectOption("cost_centre");
  await form.getByLabel("Rule type").selectOption("inList");
  await form.getByLabel("Value", { exact: true }).fill("CC-1000, CC-2210");
  await form.getByRole("button", { name: "Add rule" }).click();
  const rule = page.locator(".qp-rule[data-rule]").filter({ hasText: "cost_centre" });
  await expect(rule.locator(".qp-rule-status")).toContainText("20 fail", { timeout: 10_000 });
  await rule.getByRole("button", { name: "Fix to the list…" }).click();
  await expect(page.locator(".lf-page h1")).toHaveText("Fix “cost_centre” to its list of 2 values", { timeout: 15_000 });
  await page.locator(".lf-page").getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".lf-page")).toHaveCount(0);
  await expect(rule.locator(".qp-rule-status")).toContainText("20 fail");
});
