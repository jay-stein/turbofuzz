import { el, svgIcon } from "./dom.js";

export type ViewId =
  | "overview"
  | "clean"
  | "quality"
  | "table"
  | "views"
  | "outliers"
  | "relationships"
  | "clusters"
  | "chart"
  | "timeseries"
  | "map";

/** The everyday lenses. */
const EVERYDAY_VIEWS: readonly ViewId[] = ["table", "overview", "clean", "quality", "views", "chart"];

/** The deeper research tools, always on the tab bar, set apart after a thin green divider. */
export const RESEARCH_VIEWS: readonly ViewId[] = ["timeseries", "map", "outliers", "clusters", "relationships"];

export const VIEW_ORDER: readonly ViewId[] = [...EVERYDAY_VIEWS, ...RESEARCH_VIEWS];

/** Hint text derived from the tabs actually available, not a hardcoded range. */
export function viewSwitchHint(count = VIEW_ORDER.length): string {
  return `switch anytime with 1–${count >= 10 ? "9 and 0" : count}`;
}

const LABELS: Record<ViewId, { label: string; title: string }> = {
  overview: {
    label: "Overview",
    title: "What this file is and what to do next",
  },
  clean: {
    label: "Clean",
    title: "Fix the data: junk values, gaps, duplicates, spellings and dates, with the points each fix adds",
  },
  quality: {
    label: "Data Quality Report",
    title: "The data-quality report — the raw load against the cleaned data, columns, checks and exports",
  },
  table: { label: "Table", title: "Show the row table" },
  views: {
    label: "Pivot View",
    title: "Build pivot tables - index, columns, values and aggregations",
  },
  chart: { label: "Chart", title: "Show a chart of the current result set" },
  timeseries: {
    label: "Time Series",
    title: "Trend, season, forecast and typical patterns of one column over a date column",
  },
  map: {
    label: "Map",
    title: "Points and areas on a world map, over your own offline map picture if you load one",
  },
  outliers: {
    label: "Outliers",
    title: "Anomaly landscape, method agreement and the rows that stand out",
  },
  clusters: {
    label: "Clusters",
    title: "Group rows that look alike, see what sets each group apart, and add the group to the table",
  },
  relationships: {
    label: "Relationships",
    title: "How columns — including text — move together: correlations, associations and dependencies",
  },
};

/** Stroke icons (24x24 box) so nine tabs fit; the name shows on the active tab and on hover or focus. */
const ICONS: Record<ViewId, string> = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  clean: '<path d="M4 20L14 10"/><path d="M16 3v3M16 12v3M19.5 7.5H22M10 7.5h2.5M18.5 5l1.5-1.5M18.5 10l1.5 1.5"/>',
  quality: '<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>',
  views: '<path d="M4 7h13l-3-3"/><path d="M20 17H7l3 3"/>',
  outliers: '<circle cx="6" cy="16" r="1.4"/><circle cx="10" cy="13.5" r="1.4"/><circle cx="13" cy="17.5" r="1.4"/><circle cx="8.5" cy="18.5" r="1.4"/><circle cx="18" cy="6" r="2.2"/>',
  relationships: '<circle cx="6" cy="7" r="2.5"/><circle cx="18" cy="7" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M8.3 8.6l2.5 7M15.7 8.6l-2.5 7M8.5 7h7"/>',
  clusters: '<circle cx="7" cy="8" r="1.6"/><circle cx="10" cy="5.5" r="1.6"/><circle cx="5.5" cy="12" r="1.6"/><circle cx="16" cy="15" r="1.6"/><circle cx="19" cy="18.5" r="1.6"/><circle cx="14.5" cy="19" r="1.6"/><circle cx="18" cy="6" r="1.6"/>',
  chart: '<path d="M5 20v-7M12 20V5M19 20V10"/>',
  timeseries: '<path d="M3 16l5-6 4 3 5-8 4 4"/><path d="M3 21h18"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
};

export interface ViewTabsCallbacks {
  /** Called when the user picks a tab (click or keyboard). */
  onChange: (view: ViewId) => void;
}

/**
 * `Table | Overview | Data Quality | Pivot View | Chart` lens switcher, then
 * the research lane (`Time Series | Map | Outliers | Relationships`), always
 * shown. ARIA tabs pattern: role=tablist, aria-selected and roving tabindex.
 * Lenses never alter data; they only change what is on screen.
 */
export class ViewTabs {
  private readonly buttons = new Map<ViewId, HTMLButtonElement>();
  private readonly researchLane: HTMLElement;
  private view: ViewId = "table";

  constructor(
    private readonly root: HTMLElement,
    private readonly callbacks: ViewTabsCallbacks,
  ) {
    this.root.classList.add("view-tabs");
    this.root.setAttribute("role", "tablist");
    this.root.setAttribute("aria-label", "Views");
    this.researchLane = el("div", { class: "view-tabs-research" });

    for (const id of VIEW_ORDER) {
      const button = el(
        "button",
        {
          class: "view-tab",
          type: "button",
          role: "tab",
          id: `view-tab-${id}`,
          // The four deeper tools say so on hover, alongside the lane's own "Research tools" label.
          title: RESEARCH_VIEWS.includes(id) ? `Research · ${LABELS[id].title}` : LABELS[id].title,
        },
        // Keys 1–9 then 0 reach the first ten tabs; any after them have no key.
        [el("span", { class: "view-tab-key", "data-key": VIEW_ORDER.indexOf(id) < 10 ? String((VIEW_ORDER.indexOf(id) + 1) % 10) : "" }), svgIcon(ICONS[id], "view-tab-icon"), el("span", { class: "view-tab-label" }, [LABELS[id].label])],
      ) as HTMLButtonElement;
      button.addEventListener("click", () => this.select(id));
      this.buttons.set(id, button);
      if (RESEARCH_VIEWS.includes(id)) this.researchLane.append(button);
      else this.root.append(button);
    }
    this.root.append(this.researchLane);
    this.labelResearchLane();
    this.root.addEventListener("keydown", (event) => this.onKeydown(event));
    this.sync();
    this.watchFit();
  }

  /**
   * Every tab shows its icon and its name when they all fit; when the row is too narrow, icons
   * only (the name opens on the active tab, on hover and on focus). Measured, not a fixed screen
   * width, so it holds for any zoom, display scaling and toolbar.
   */
  fit(): void {
    if (!this.root.isConnected) return;
    const fits = (): boolean => this.root.scrollWidth <= this.root.clientWidth + 1;
    // Roomy first; then names kept but closer together, without the number-key hints; then icons.
    this.root.classList.add("labelled");
    this.root.classList.remove("tight");
    if (fits()) return;
    this.root.classList.add("tight");
    if (fits()) return;
    this.root.classList.remove("labelled", "tight");
  }

  private watchFit(): void {
    // Fitting names is layout polish; with no animation frames (a headless DOM) the icons alone stay.
    if (typeof requestAnimationFrame !== "function") return;
    let frame = 0;
    const later = (): void => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => this.fit());
    };
    window.addEventListener("resize", later);
    // The row the tabs share with the toolbar: its width does not depend on the tabs' own.
    const observe = (): void => {
      const row = this.root.parentElement;
      if (row === null) {
        requestAnimationFrame(observe);
        return;
      }
      if (typeof ResizeObserver !== "undefined") new ResizeObserver(later).observe(row);
      later();
    };
    requestAnimationFrame(observe);
    void document.fonts?.ready.then(later);
  }

  /**
   * Hovering (or tabbing into) the green lane shows a small "Research tools" label under it. It floats on the
   * page because the tab bar scrolls sideways and would clip anything drawn below it.
   */
  private labelResearchLane(): void {
    let tip: HTMLElement | null = null;
    const show = (): void => {
      if (tip !== null) return;
      const rect = this.researchLane.getBoundingClientRect();
      tip = el("div", { class: "research-lane-tip", "aria-hidden": "true" }, ["Research tools"]);
      document.body.append(tip);
      tip.style.left = `${Math.max(8, rect.left + rect.width / 2 - tip.offsetWidth / 2)}px`;
      tip.style.top = `${rect.bottom + 6}px`;
    };
    const hide = (): void => {
      if (this.researchLane.matches(":hover") || this.researchLane.contains(document.activeElement)) return;
      tip?.remove();
      tip = null;
    };
    this.researchLane.addEventListener("mouseenter", show);
    this.researchLane.addEventListener("focusin", show);
    this.researchLane.addEventListener("mouseleave", () => queueMicrotask(hide));
    this.researchLane.addEventListener("focusout", () => queueMicrotask(hide));
    this.researchLane.addEventListener("click", () => {
      tip?.remove();
      tip = null;
    });
  }

  /** The tabs, in order; number keys 1–9, then 0, map onto these. */
  visibleViews(): readonly ViewId[] {
    return VIEW_ORDER;
  }

  /** The currently selected lens. */
  get selected(): ViewId {
    return this.view;
  }

  /** User-initiated selection: updates state, then notifies the app. */
  select(view: ViewId): void {
    this.setSelected(view);
    this.callbacks.onChange(view);
  }

  /** Programmatic selection (no callback); used by the app after it decides. */
  setSelected(view: ViewId): void {
    this.view = view;
    this.sync();
  }

  /**
   * Greys a tab whose page this table has nothing for, with the reason on hover; null restores it. The tab
   * stays clickable, and the page says plainly what it needs.
   */
  setUnavailable(view: ViewId, reason: string | null): void {
    const button = this.buttons.get(view);
    if (button === undefined) return;
    const base = RESEARCH_VIEWS.includes(view) ? `Research · ${LABELS[view].title}` : LABELS[view].title;
    button.classList.toggle("unavailable", reason !== null);
    const research = RESEARCH_VIEWS.includes(view) ? "Research · " : "";
    button.title = reason === null ? base : `${research}${LABELS[view].label}: ${reason}`;
    if (reason === null) button.removeAttribute("aria-description");
    else button.setAttribute("aria-description", reason);
  }

  /** Small count badge (e.g. "3 ideas") or null to clear it. */
  setBadge(view: ViewId, label: string | null): void {
    const button = this.buttons.get(view);
    if (button === undefined) return;
    const existing = button.querySelector<HTMLElement>(".view-tab-badge");
    if (label === null) {
      existing?.remove();
    } else {
      const badge = existing ?? el("span", { class: "view-tab-badge" });
      badge.textContent = label;
      if (existing === null) button.append(badge);
    }
    this.fit();
  }

  /** Arrow-key navigation with roving tabindex, per the ARIA tabs pattern. */
  private onKeydown(event: KeyboardEvent): void {
    if (
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }
    const views = this.visibleViews();
    const current = views.indexOf(this.view);
    if (current < 0) return;
    event.preventDefault();
    let next = current;
    if (event.key === "ArrowLeft") next = (current + views.length - 1) % views.length;
    else if (event.key === "ArrowRight") next = (current + 1) % views.length;
    else if (event.key === "Home") next = 0;
    else next = views.length - 1;
    this.select(views[next]);
    this.buttons.get(views[next])?.focus();
  }

  private sync(): void {
    for (const id of VIEW_ORDER) {
      const button = this.buttons.get(id);
      if (button === undefined) continue;
      const selected = id === this.view;
      button.classList.toggle("active", selected);
      button.setAttribute("aria-selected", selected ? "true" : "false");
      button.tabIndex = selected ? 0 : -1;
      if (selected && typeof button.scrollIntoView === "function") {
        button.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
  }
}
