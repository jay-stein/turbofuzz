/**
 * Relationships page: the headline cards at the top. Up to three findings in plain words, one per kind (how the
 * numbers move, how the columns nest or what drives a number, and what to fix in the text), each with a button that
 * takes you to the section that explains it.
 */

import { el } from "./dom.js";

export interface Headline {
  /** Short label above the sentence: "Numbers", "Structure", "To fix". */
  label: string;
  text: string;
  /** The section the button scrolls to. */
  target: HTMLElement;
  tone?: "warn";
}

export class HeadlineCards {
  readonly element = el("div", { class: "rel-heads", role: "list", "aria-label": "Headline findings" });

  set(items: readonly Headline[]): void {
    this.element.hidden = items.length === 0;
    this.element.replaceChildren(...items.slice(0, 3).map((h) => {
      const go = el("button", { type: "button", class: "ts-link rel-head-go" }, ["Show me ↓"]);
      go.addEventListener("click", () => h.target.scrollIntoView({ behavior: "smooth", block: "start" }));
      return el("article", { class: `rel-head${h.tone === "warn" ? " warn" : ""}`, role: "listitem" }, [
        el("span", { class: "rel-head-label" }, [h.label]),
        el("p", {}, [h.text]),
        go,
      ]);
    }));
  }
}
