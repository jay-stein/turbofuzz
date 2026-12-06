import { el } from "./dom.js";

/**
 * The one toast at the bottom of the page: a message, an optional action (Undo by default) and a close button.
 * A new toast replaces the one showing; it goes by itself after `ms`.
 */
export function showToast(message: string, onUndo?: () => void, actionLabel = "Undo", ms = 6000): void {
  for (const existing of document.querySelectorAll(".toast")) existing.remove();
  const toast = el("div", { class: "toast", role: "status" });
  toast.append(el("span", { class: "toast-text" }, [message]));
  const timer = window.setTimeout(() => toast.remove(), ms);
  if (onUndo !== undefined) {
    const undo = el("button", { class: "toast-undo", type: "button" }, [actionLabel]);
    undo.title = actionLabel === "Undo" ? "Reverse this action" : actionLabel;
    undo.addEventListener("click", () => {
      window.clearTimeout(timer);
      toast.remove();
      onUndo();
    });
    toast.append(undo);
  }
  const dismiss = el(
    "button",
    { class: "toast-close icon-btn", type: "button", title: "Dismiss" },
    ["×"],
  );
  dismiss.addEventListener("click", () => {
    window.clearTimeout(timer);
    toast.remove();
  });
  toast.append(dismiss);
  document.body.append(toast);
}
