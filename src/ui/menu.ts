import { el } from "./dom.js";

export interface MenuItem {
  label: string;
  title?: string;
  disabled?: boolean;
  /** A group label above the items that follow: not focusable, and it does nothing. */
  heading?: boolean;
  /** Marks the current choice with a tick; once any item sets it, every item leaves room for one. */
  checked?: boolean;
  /** A small second line under the label: what the item does, shown as a before → after. */
  example?: string;
  action: () => void;
}

/**
 * Small anchored popover menu used by the health group, the Overview column
 * cards and the dedupe control. Keyboard: focus lands on the first enabled
 * item, ArrowUp/ArrowDown cycle, Home/End jump, Enter activates, Escape
 * closes and returns focus to the anchor, Tab closes and moves on. Pointer
 * clicks outside close it as before.
 */
export function openMenu(
  anchor: HTMLElement,
  items: readonly MenuItem[],
  className = "context-menu",
  at?: { x: number; y: number },
): void {
  const menu = el("div", { class: className, role: "menu" });
  const buttons: HTMLButtonElement[] = [];
  let closed = false;
  const close = (refocus: boolean): void => {
    if (closed) return;
    closed = true;
    menu.remove();
    document.removeEventListener("pointerdown", onPointerDown, true);
    document.removeEventListener("keydown", onKey);
    if (refocus && typeof anchor.focus === "function") anchor.focus();
  };
  const onPointerDown = (event: PointerEvent): void => {
    if (!menu.contains(event.target as Node)) close(false);
  };
  const enabled = (): HTMLButtonElement[] => buttons.filter((button) => !button.disabled);
  const focusStep = (direction: 1 | -1): void => {
    const list = enabled();
    if (list.length === 0) return;
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    list[(index + direction + list.length) % list.length].focus();
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      focusStep(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusStep(-1);
    } else if (event.key === "Home") {
      event.preventDefault();
      enabled()[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      enabled().at(-1)?.focus();
    } else if (event.key === "Tab") {
      close(false);
    }
  };

  const hasChecks = items.some((item) => item.checked !== undefined);
  for (const item of items) {
    if (item.heading === true) {
      menu.append(el("div", { class: "context-header", role: "presentation" }, [item.label]));
      continue;
    }
    const node = el(
      "button",
      {
        class: "context-item",
        type: "button",
        role: hasChecks ? "menuitemradio" : "menuitem",
        title: item.title ?? item.label,
        ...(hasChecks ? { "aria-checked": String(item.checked === true) } : {}),
      },
      hasChecks ? [el("span", { class: "context-check", "aria-hidden": "true" }, [item.checked === true ? "✓" : ""]), item.label] : [item.label],
    ) as HTMLButtonElement;
    if (item.example !== undefined) {
      node.classList.add("has-example");
      node.append(el("span", { class: "context-example", "aria-hidden": "true" }, [item.example]));
    }
    node.disabled = item.disabled === true;
    node.addEventListener("click", () => {
      close(false);
      item.action();
    });
    buttons.push(node);
    menu.append(node);
  }

  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("keydown", onKey);
  document.body.append(menu);
  const rect = anchor.getBoundingClientRect();
  // A pointer position (right-click) wins over the anchor's corner.
  const left = at !== undefined ? at.x : rect.left;
  const top = at !== undefined ? at.y : rect.bottom + 4;
  menu.style.left = `${Math.max(8, Math.min(left, window.innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(top, window.innerHeight - menu.offsetHeight - 8))}px`;
  enabled()[0]?.focus();
}
