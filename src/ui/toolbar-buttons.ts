import { el, svgIcon } from "./dom.js";

/** Icons for the toolbar buttons that show only the icon until the pointer or the keyboard reaches them, then spell out their name. */
const BUTTON_ICONS = {
  melt: '<path d="M5 4v6M10 4v6M15 4v6M20 4v6"/><path d="M12 20V14M12 14l-3 3M12 14l3 3"/>',
  explode: '<path d="M4 12h5"/><path d="M15 6h5M15 12h5M15 18h5"/><path d="M9 12l3-6h3M9 12h6M9 12l3 6h3"/>',
  spread: '<path d="M12 3v8"/><path d="M12 11 6 17M12 11l6 6"/><path d="M5 21v-3M12 21v-6M19 21v-3"/>',
  convert: '<path d="M7 7h11l-3-3"/><path d="M17 17H6l3 3"/>',
  importSettings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  recipe: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  workspace: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  export: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  theme: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
};

/** Turns a toolbar button into an icon that shows its name (still its accessible name) when hovered or focused. */
export function expandButton(button: HTMLElement, icon: keyof typeof BUTTON_ICONS, label: string): void {
  button.classList.add("xbtn");
  button.replaceChildren(svgIcon(BUTTON_ICONS[icon], "xbtn-icon"), el("span", { class: "xbtn-label" }, [label]));
}
/**
 * A disabled toolbar icon says why in its hover label, not just its name: the reason is its title ("Nothing to
 * undo yet"), drawn by CSS from data-why so the button's own text stays its name.
 */
export function showWhyDisabled(button: HTMLButtonElement): void {
  const label = button.querySelector<HTMLElement>(".xbtn-label");
  if (label === null) return;
  const reason = button.disabled ? button.title.trim() : "";
  if (reason === "") label.removeAttribute("data-why");
  else if (label.dataset.why !== reason) label.dataset.why = reason;
}
export function setButtonLabel(button: HTMLElement, label: string): void {
  const span = button.querySelector(".xbtn-label");
  if (span === null) button.textContent = label;
  else span.textContent = label;
}
