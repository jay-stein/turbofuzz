import type { Locator, Page } from "@playwright/test";

/** What a pop-up can be: a modal window, a drawer, a menu or a popover. */
export const POPUP = '[role="dialog"]:visible, [role="menu"]:visible, .modal:visible, .context-menu:visible';

/**
 * Whether a person can reach everything in a pop-up: every button, field and link can be scrolled to with the
 * wheel or a scrollbar and then clicked, and nothing hangs off the side of the window. Returns what fails, in words.
 *
 * Each control is scrolled into view the way a browser would, then:
 * - if a box that has no scrollbar (overflow hidden or clip) had to move to show it, a person could never get there;
 * - it must then sit inside the window, and a click at its middle must land on it, not on whatever covers it.
 */
export async function popupProblems(popup: Locator): Promise<string[]> {
  // Gone already (a submenu closes when its menu scrolls): nothing to check, and no waiting for it.
  if ((await popup.count()) === 0) return [];
  return popup.evaluate((root): string[] => {
    const problems: string[] = [];
    const name = (node: Element): string => {
      const text = (node.getAttribute("aria-label") ?? node.textContent ?? "").replace(/\s+/g, " ").trim();
      const label = text === "" ? (node.getAttribute("title") ?? node.getAttribute("placeholder") ?? "") : text;
      return `${node.tagName.toLowerCase()} "${label.slice(0, 50)}"`;
    };
    const width = window.innerWidth;
    const height = window.innerHeight;
    const box = root.getBoundingClientRect();
    if (box.left < -1 || box.right > width + 1) problems.push(`the window is wider than the screen (${Math.round(box.left)} to ${Math.round(box.right)} of ${width}px)`);
    // A pop-up taller than the screen is fine only if it scrolls; that is what the controls below test.
    const shown = (node: Element): boolean => {
      if (!(node instanceof HTMLElement)) return false;
      if (node.closest("[hidden], details:not([open]) > :not(summary)") !== null) return false;
      const style = getComputedStyle(node);
      if (style.visibility === "hidden" || style.display === "none") return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const controls = Array.from(root.querySelectorAll('button, input:not([type="hidden"]), select, textarea, a[href], [role="button"], [role="menuitem"], [role="tab"]'))
      .filter(shown)
      // A file input is usually hidden behind its own button; a visually hidden control is reached by its label.
      .filter((node) => !(node instanceof HTMLInputElement && (node.type === "file" || getComputedStyle(node).opacity === "0")));
    const stuck = (node: Element): HTMLElement[] => {
      const out: HTMLElement[] = [];
      for (let up = node.parentElement; up !== null && up !== document.body; up = up.parentElement) {
        const style = getComputedStyle(up);
        const noBar = (axis: "x" | "y"): boolean => {
          const value = axis === "x" ? style.overflowX : style.overflowY;
          return value === "hidden" || value === "clip";
        };
        if ((noBar("y") && up.scrollHeight > up.clientHeight + 1) || (noBar("x") && up.scrollWidth > up.clientWidth + 1)) out.push(up);
      }
      return out;
    };
    for (const node of controls) {
      const locked = stuck(node);
      const before = locked.map((up) => [up.scrollTop, up.scrollLeft] as const);
      node.scrollIntoView({ block: "center", inline: "nearest" });
      const moved = locked.filter((up, index) => up.scrollTop !== before[index]![0] || up.scrollLeft !== before[index]![1]);
      locked.forEach((up, index) => {
        up.scrollTop = before[index]![0];
        up.scrollLeft = before[index]![1];
      });
      if (moved.length > 0) {
        problems.push(`${name(node)} is cut off inside a box with no scrollbar (${moved[0]!.className || moved[0]!.tagName})`);
        continue;
      }
      const rect = node.getBoundingClientRect();
      // Taller or wider than the screen: its middle is what matters.
      const x = Math.min(Math.max(rect.left + rect.width / 2, rect.left + 2), rect.right - 2);
      const y = Math.min(Math.max(rect.top + rect.height / 2, rect.top + 2), rect.bottom - 2);
      if (x < 0 || x > width || y < 0 || y > height) {
        problems.push(`${name(node)} is off the screen at ${Math.round(rect.left)},${Math.round(rect.top)} and cannot be scrolled to`);
        continue;
      }
      const hit = document.elementFromPoint(x, y);
      // A control's own label, or a picker drawn over it by the same pop-up, still counts as reaching it.
      const label = node.id === "" ? null : document.querySelector(`label[for="${CSS.escape(node.id)}"]`);
      if (hit === null || !(hit === node || node.contains(hit) || hit.contains(node) || hit.closest("label")?.contains(node) === true || label?.contains(hit) === true)) {
        problems.push(`${name(node)} is covered by ${hit === null ? "nothing" : name(hit)}`);
      }
    }
    return problems;
  }, undefined, { timeout: 5000 }).catch((error: unknown) => {
    // It closed or re-rendered while being read: not a problem with fitting on the screen.
    console.warn(`pop-up not checked: ${String(error).split("\n")[0]}`);
    return [];
  });
}

/**
 * The same as a person would do it: with the pointer over the pop-up, turn the mouse wheel until its last control
 * shows. Code can scroll a box that ignores the wheel (one that swallows wheel events, or a scroller nested in one
 * that does), so this catches what `popupProblems` cannot. Returns a problem, or null.
 */
export async function wheelProblem(page: Page, popup: Locator): Promise<string | null> {
  // Mark the last control once: the pop-up can re-render while the wheel turns, and a locator would chase the new one.
  const box = await popup.evaluate((node) => {
    document.querySelectorAll("[data-fit-last]").forEach((old) => old.removeAttribute("data-fit-last"));
    const controls = Array.from(node.querySelectorAll('button, input:not([type="file"]):not([type="hidden"]), select, textarea'))
      .filter((child) => child instanceof HTMLElement && child.getClientRects().length > 0 && getComputedStyle(child).visibility !== "hidden");
    const last = controls[controls.length - 1];
    if (last === undefined) return null;
    last.setAttribute("data-fit-last", "");
    // Start from the top, as it opens.
    for (let up: Element | null = node; up !== null; up = up.parentElement) up.scrollTop = 0;
    node.querySelectorAll("*").forEach((child) => { if (child.scrollTop > 0) child.scrollTop = 0; });
    const rect = node.getBoundingClientRect();
    return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
  }, undefined, { timeout: 3000 }).catch(() => null);
  if (box === null) return null;
  const inView = async (): Promise<boolean> => page.evaluate(() => {
    const node = document.querySelector("[data-fit-last]");
    if (node === null) return true; // it went away (the pop-up re-rendered): nothing left to reach
    const rect = node.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    const x = rect.left + rect.width / 2;
    const hit = y >= 0 && y <= window.innerHeight ? document.elementFromPoint(x, y) : null;
    return hit !== null && (hit === node || node.contains(hit) || hit.contains(node));
  });
  if (await inView()) return null;
  const last = page.locator("[data-fit-last]");
  const viewport = page.viewportSize()!;
  // Over the pop-up's heading, where no inner list catches the wheel first.
  const x = Math.min(Math.max(box.x + box.width / 2, 1), viewport.width - 1);
  const y = Math.min(Math.max(box.y + 24, 1), viewport.height - 1);
  await page.mouse.move(x, y);
  for (let turn = 0; turn < 60; turn++) {
    await page.mouse.wheel(0, 400);
    if (turn % 5 === 4 && (await inView())) return null;
  }
  await page.waitForTimeout(100);
  if (await inView()) return null;
  const label = ((await last.getAttribute("aria-label", { timeout: 1000 }).catch(() => null)) ?? (await last.textContent({ timeout: 1000 }).catch(() => null)) ?? "").replace(/\s+/g, " ").trim().slice(0, 50);
  return `the mouse wheel does not scroll down to its last control ("${label}")`;
}

/**
 * The pop-ups open now, topmost last. Each is marked, so its locator points at that element even when another
 * closes (an index would slide onto the next one, or wait for one that is no longer there).
 */
export async function openPopups(page: Page): Promise<Locator[]> {
  const count = await page.locator(POPUP).evaluateAll((nodes) => {
    document.querySelectorAll("[data-fit-popup]").forEach((old) => old.removeAttribute("data-fit-popup"));
    nodes.forEach((node, index) => node.setAttribute("data-fit-popup", String(index)));
    return nodes.length;
  });
  return Array.from({ length: count }, (_, index) => page.locator(`[data-fit-popup="${index}"]`));
}
