import { expect, test, type Locator, type Page } from "@playwright/test";
import { openPopups, popupProblems, POPUP, wheelProblem } from "./fits.js";

/**
 * Every pop-up, on a short laptop screen: open each one the app offers (a button ending in "…" opens a window,
 * one ending in "▾" a menu, and a menu's "…" items open windows too), and check a person can scroll to every
 * button and field in it and click it, with nothing off the side of the screen.
 *
 * New pop-ups are covered without a new test, as long as their buttons follow the "…" and "▾" convention.
 */

// A 13-inch laptop with the browser's own bars and the taskbar taken off: about 620 pixels for the page.
const SCREEN = { width: 1280, height: 620 };

const JUNK = ["N/A", "-", "?", "null", "NULL", "none", "missing", "#N/A", "nan", "n.a.", "--", "unknown", "TBD", "na", "(blank)", "NIL"];

/**
 * A wide, messy table, so the windows fill up the way they do with real files: 28 long-named columns, 16 kinds of
 * junk text in every column, the same town written five ways, two date formats, money with symbols.
 */
function messyWide(): string {
  const columns = 28;
  const lines = [Array.from({ length: columns }, (_, c) => `column_number_${c}_with_a_long_name`).join(",")];
  for (let r = 0; r < 600; r++) {
    lines.push(Array.from({ length: columns }, (_, c) => {
      if (r % 7 === c % 7) return JUNK[(r + c) % JUNK.length]!;
      if (c % 4 === 0) return `${(r * 37 + c) % 1000}`;
      if (c % 4 === 1) return ["Perth", "PERTH", "perth ", "Joondalup", "joondalup"][r % 5]!;
      if (c % 4 === 2) return r % 2 ? `${1 + (r % 28)}/0${1 + (r % 9)}/2024` : `2024-0${1 + (r % 9)}-${String(1 + (r % 28)).padStart(2, "0")}`;
      return r % 3 ? `"$${r},${(r * 13) % 1000}.50"` : `${r * 2}`;
    }).join(","));
  }
  return lines.join("\n");
}

async function load(page: Page): Promise<void> {
  await page.setViewportSize(SCREEN);
  await page.goto("/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "messy-wide.csv", mimeType: "text/csv", buffer: Buffer.from(messyWide()) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
}

/** Buttons on the page itself (not in a pop-up) that open something. */
function openers(page: Page): Locator {
  return page.locator("header button:visible, main button:visible, nav button:visible").filter({ hasText: /(…|\.\.\.|▾)\s*$/ });
}

async function closeAll(page: Page): Promise<void> {
  for (let tries = 0; tries < 4 && (await page.locator(POPUP).count()) > 0; tries++) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(80);
  }
  for (let tries = 0; tries < 3 && (await page.locator(POPUP).count()) > 0; tries++) {
    const close = page.locator(POPUP).last().getByRole("button", { name: /^(Cancel|Close|Done|×)$/ }).first();
    if ((await close.count()) > 0) await close.click({ timeout: 1000 }).catch(() => undefined);
    else await page.mouse.click(4, SCREEN.height - 4);
    await page.waitForTimeout(80);
  }
}

/** Check whatever opened; returns the problems, labelled with how it was opened. */
async function checkOpened(page: Page, how: string, problems: string[]): Promise<boolean> {
  const appeared = await page.locator(POPUP).first().waitFor({ timeout: 1500 }).then(() => true, () => false);
  if (!appeared) return false;
  await page.waitForTimeout(150); // let it lay itself out
  // Folded sections too ("Show the changes"): opened, the window is at its longest.
  await page.locator(POPUP).last().evaluate((node) => node.querySelectorAll("details:not([open])").forEach((details) => { (details as HTMLDetailsElement).open = true; })).catch(() => undefined);
  const popups = await openPopups(page);
  for (const popup of popups) {
    for (const problem of await popupProblems(popup)) problems.push(`${how}: ${problem}`);
  }
  const wheel = await wheelProblem(page, popups[popups.length - 1]!);
  if (wheel !== null) problems.push(`${how}: ${wheel}`);
  return true;
}

/** Open every opener on the page in turn, and one level of "…" items in each menu. */
async function sweep(page: Page, where: string, problems: string[]): Promise<number> {
  const labels = [...new Set((await openers(page).allTextContents()).map((text) => text.replace(/\s+/g, " ").trim()))];
  let opened = 0;
  for (const label of labels) {
    const button = openers(page).filter({ hasText: label }).first();
    if ((await button.count()) === 0 || !(await button.isEnabled())) continue;
    await button.click({ timeout: 2000 }).catch(() => undefined);
    const how = `${where} → ${label}`;
    const started = Date.now();
    if (!(await checkOpened(page, how, problems))) continue;
    console.log(`  ${how}: ${Date.now() - started} ms`);
    opened++;
    // A menu: its items that open windows.
    const menu = page.locator(POPUP).last();
    const items = [...new Set((await menu.locator("button:visible, [role=menuitem]:visible").filter({ hasText: /(…|\.\.\.)\s*$/ }).allTextContents()).map((text) => text.replace(/\s+/g, " ").trim()))];
    const isMenu = (await menu.getAttribute("role")) === "menu" || (await menu.evaluate((node) => node.classList.contains("context-menu")));
    await closeAll(page);
    if (!isMenu) continue;
    for (const item of items) {
      await button.click({ timeout: 2000 }).catch(() => undefined);
      const entry = page.locator(POPUP).last().locator("button:visible, [role=menuitem]:visible").filter({ hasText: item }).first();
      if ((await entry.count()) === 0 || !(await entry.isEnabled())) {
        await closeAll(page);
        continue;
      }
      await entry.click({ timeout: 2000 }).catch(() => undefined);
      if (await checkOpened(page, `${how} → ${item}`, problems)) opened++;
      await closeAll(page);
    }
  }
  return opened;
}

/**
 * A column's right-click menu in the table, its submenus, and every window its "…" items open (Convert values →
 * To date…, Fill missing cells…, and the rest).
 */
async function sweepColumnMenu(page: Page, column: string, problems: string[]): Promise<number> {
  const header = page.locator(".table-header .th-label", { hasText: column }).first();
  const menu = (): Locator => page.locator(POPUP).last();
  const labels = async (): Promise<string[]> => [...new Set((await menu().locator(".cmenu-item:visible .cmenu-label").allTextContents()).map((text) => text.trim()))];
  const openMenu = async (): Promise<void> => {
    await closeAll(page);
    // Some items move to another page or a side panel: back to the table first.
    if (!(await header.isVisible())) await page.getByRole("tab", { name: "Table", exact: true }).click();
    await header.click({ button: "right", timeout: 5000 });
    await page.locator(POPUP).first().waitFor({ timeout: 1500 });
  };
  const item = (label: string): Locator => menu().locator(".cmenu-item:visible").filter({ has: page.locator(".cmenu-label", { hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }) }).first();
  const where = `Table → right-click “${column}”`;
  let opened = 0;
  await openMenu();
  if (await checkOpened(page, where, problems)) opened++;
  // Every path to a "…" item: on the menu itself, or one submenu down.
  const paths: string[][] = [];
  const parents = [...new Set((await menu().locator('.cmenu-item[aria-haspopup="menu"]:visible .cmenu-label').allTextContents()).map((text) => text.trim()))];
  for (const label of await labels()) if (/(…|\.\.\.)$/.test(label)) paths.push([label]);
  for (const parent of parents) {
    await openMenu();
    await item(parent).click({ timeout: 2000 }).catch(() => undefined);
    // Its own submenu, not one the pointer opened by resting on another item.
    const owner = page.locator('.cmenu-item[aria-haspopup="menu"]:visible').filter({ has: page.locator(".cmenu-label", { hasText: parent }) }).first();
    const expanded = async (): Promise<boolean> => expect(owner).toHaveAttribute("aria-expanded", "true", { timeout: 1500 }).then(() => true, () => false);
    if (!(await expanded())) continue;
    await page.waitForTimeout(150);
    // Read the submenu before checking it: the check moves the mouse, and hovering another item closes it.
    const children = await labels();
    if (!(await expanded())) continue;
    if (await checkOpened(page, `${where} → ${parent}`, problems)) opened++;
    // Two submenus can each have a "More options…": the same words, different windows. A label already on the menu itself is the same one.
    for (const label of children) if (/(…|\.\.\.)$/.test(label) && !paths.some((path) => path.length === 1 && path[0] === label)) paths.push([parent, label]);
  }
  for (const path of paths) {
    console.log(`  ${where} → ${path.join(" → ")}`);
    await openMenu();
    let reached = true;
    for (const step of path) {
      const entry = item(step);
      if ((await entry.count()) === 0 || !(await entry.isEnabled())) {
        reached = false;
        break;
      }
      await entry.click({ timeout: 2000 }).catch(() => undefined);
      await page.waitForTimeout(120);
    }
    if (reached && (await checkOpened(page, `${where} → ${path.join(" → ")}`, problems))) opened++;
  }
  await closeAll(page);
  return opened;
}

test("every window a table column's right-click menu opens can be scrolled to the end, with nothing off the screen", async ({ page }) => {
  test.setTimeout(300_000);
  await load(page);
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  await page.waitForTimeout(600);
  const problems: string[] = [];
  // A text column, towns written five ways: it has the most items, Convert values → To date… among them.
  const opened = await sweepColumnMenu(page, "column_number_1_with_a_long_name", problems);
  console.log(`column menus: ${opened} pop-ups checked`);
  expect(opened).toBeGreaterThan(10);
  expect(problems).toEqual([]);
});

const PAGES = ["Table", "Overview", "Clean", "Data Quality Report", "Pivot View", "Chart", "Time Series", "Map", "Outliers", "Clusters", "Relationships"];

for (const tab of PAGES) {
  test(`every pop-up on the ${tab} page can be scrolled to the end, with nothing off the screen`, async ({ page }) => {
    test.setTimeout(180_000);
    await load(page);
    await page.getByRole("tab", { name: tab, exact: true }).click();
    await page.waitForTimeout(600);
    // Show every issue's own buttons on the Clean page.
    const expand = page.getByRole("button", { name: "Expand all" });
    if (await expand.isVisible().catch(() => false)) await expand.click();
    const problems: string[] = [];
    const opened = await sweep(page, tab, problems);
    console.log(`${tab}: ${opened} pop-ups checked`);
    expect(problems).toEqual([]);
  });
}
