import { allowedLevel, NO_MATCH, type JoinMatchMode, type JoinMatchSettings } from "../../data/join-match.js";
import { describeListFix, hasAnyMatch, isTicked, listFixMatch, planListFix, type ListFixEntry, type ListFixProfile } from "../../data/list-fix.js";
import { describeListSource, type Rule } from "../../data/rules.js";
import { el } from "../dom.js";

/**
 * Fix to the list: every value failing a "One of a list" rule beside the listed value it would become, at the
 * matching the person chooses (the same controls as Join two tables). Pairs are ticked to apply; a pair whose
 * digits differ starts unticked. Applying makes one whole-value recode, a Recipe step like any other fix.
 */
export interface ListFixPageOptions {
  rule: Rule;
  profile: ListFixProfile;
  onApply(pairs: [string, string][], label: string): void;
  onCancel(): void;
  notify(message: string): void;
}

const STRICTNESS = ["Strict", "Normal", "Loose"] as const;
/** Pairs drawn per group; the rest are still fixed, and counted. */
const SHOWN = 200;
const n = (value: number): string => value.toLocaleString();
const rows = (value: number): string => `${n(value)} row${value === 1 ? "" : "s"}`;

export class ListFixPage {
  readonly element: HTMLElement;
  private settings: JoinMatchSettings = { mode: "fuzzy", caseSensitive: false, strictness: 1 };
  private readonly ticks = new Map<string, boolean>();
  private readonly sentence = el("p", { class: "jn-sentence" });
  private readonly before = el("span", { class: "lf-before" });
  private readonly after = el("strong", { class: "lf-after" });
  private readonly share = el("span", { class: "jn-dim" });
  private readonly bar = el("div", { class: "jn-bar lf-bar", role: "img" });
  private readonly legend = el("div", { class: "lf-legend" });
  private readonly lists = el("div", { class: "lf-lists" });
  private readonly modeInputs = new Map<JoinMatchMode, HTMLInputElement>();
  private readonly modeLabels = new Map<JoinMatchMode, HTMLElement>();
  private readonly slider = el("input", { type: "range", min: "0", max: "2", step: "1", id: "lf-strictness", class: "jn-slider", "aria-valuetext": "Normal" }) as HTMLInputElement;
  private readonly sliderBox = el("div", { class: "jn-slider-box" });
  private readonly strictLabels: HTMLElement[] = [];
  private readonly caseBox = el("input", { type: "checkbox", class: "jn-check" }) as HTMLInputElement;
  private readonly summary = el("span", { class: "jn-summary" });
  private readonly summaryNote = el("span", { class: "jn-summary-note" });
  private readonly apply = el("button", { class: "jn-go", type: "button" }, ["Fix the values"]) as HTMLButtonElement;

  constructor(private readonly options: ListFixPageOptions) {
    const { rule, profile } = options;
    if (!profile.fuzzyAvailable) this.settings = { ...this.settings, mode: "normal" };
    const cancel = el("button", { class: "ghost small jn-cancel", type: "button" }, ["Cancel"]);
    cancel.addEventListener("click", () => options.onCancel());
    const from = rule.source === undefined ? `its list of ${n(profile.listSize)} values` : describeListSource(rule.source);
    this.element = el("div", { class: "join-mode lf-page", role: "dialog", "aria-modal": "true", "aria-labelledby": "lf-title" }, [
      el("header", { class: "jn-top" }, [el("span", { class: "jn-brand" }, ["TurboFuzz"]), el("span", { class: "jn-crumb" }, ["Fix to the list"]), el("span", { class: "grow" }), cancel]),
      el("main", { class: "jn-main" }, [
        el("div", { class: "jn-head" }, [el("h1", { id: "lf-title" }, [`Fix “${rule.column}” to ${from}`]), this.sentence]),
        el("section", { class: "jn-card lf-status", "aria-label": "Failing rows before and after" }, [
          el("div", { class: "lf-status-line" }, [this.before, el("span", { class: "jn-dim", "aria-hidden": "true" }, ["→"]), this.after, this.share]),
          this.bar,
          this.legend,
        ]),
        el("section", { class: "jn-card jn-match" }, [this.buildControls(), this.lists]),
        el("div", { class: "jn-footer" }, [el("div", { class: "jn-footer-text" }, [this.summary, this.summaryNote]), this.apply]),
        el("p", { class: "jn-fine" }, ["A Recipe step: each value is replaced wherever it is written that way. Undo it, or export it to pandas or Polars. Nothing leaves this browser."]),
      ]),
    ]);
    this.apply.addEventListener("click", () => {
      const plan = planListFix(profile, this.settings, this.ticks);
      if (plan.pairs.length > 0) options.onApply(plan.pairs, `Fixed ${rule.column} to its list: ${n(plan.pairs.length)} value${plan.pairs.length === 1 ? "" : "s"}`);
    });
    this.element.addEventListener("keydown", (event) => {
      if (event.key === "Escape") options.onCancel();
    });
    this.update();
  }

  private buildControls(): HTMLElement {
    const radio = (mode: JoinMatchMode, title: string, note: string): HTMLElement => {
      const input = el("input", { type: "radio", name: "lf-mode", value: mode, class: "jn-radio" }) as HTMLInputElement;
      input.addEventListener("change", () => this.set({ mode }));
      this.modeInputs.set(mode, input);
      const label = el("label", { class: "jn-option" }, [input, el("span", { class: "jn-option-text" }, [el("strong", {}, [title]), el("span", {}, [note])])]);
      this.modeLabels.set(mode, label);
      return label;
    };
    this.slider.addEventListener("input", () => this.set({ strictness: Number(this.slider.value) as 0 | 1 | 2 }));
    const step = (i: number, name: string, note: string): HTMLElement => {
      const label = el("span", { class: "jn-step" }, [el("strong", {}, [name]), el("span", {}, [note])]);
      this.strictLabels[i] = label;
      return label;
    };
    this.sliderBox.append(
      el("label", { for: "lf-strictness", class: "jn-slider-title" }, ["How close is close enough"]),
      this.slider,
      el("div", { class: "jn-steps" }, [step(0, "Strict", "missing punctuation"), step(1, "Normal", "typos, never a different digit"), step(2, "Loose", "anything close: check each")]),
    );
    this.caseBox.addEventListener("change", () => this.set({ caseSensitive: this.caseBox.checked }));
    return el("div", { class: "jn-controls lf-controls" }, [
      el("h2", { class: "jn-h2", id: "lf-how" }, ["How values must match"]),
      el("p", { class: "jn-dim" }, ["The same matching as Join two tables. Every pair is listed before anything changes."]),
      el("div", { class: "jn-options", role: "radiogroup", "aria-labelledby": "lf-how" }, [
        radio("exact", "Only capitals", "“cc-2210” becomes “CC-2210”. Nothing else changes."),
        radio("normal", "Also spaces and accents", "“Muller” becomes “Müller”. Never a letter or digit."),
        radio("fuzzy", "Also punctuation and typos", "“CC2210”, “CC-22l0”. A pair whose digits differ is never ticked for you."),
      ]),
      this.sliderBox,
      el("label", { class: "jn-option" }, [this.caseBox, el("span", { class: "jn-option-text" }, [el("strong", {}, ["Capitals matter"]), el("span", {}, ["Ticked, “cc-2210” is a different value from “CC-2210” and stays a failure."])])]),
    ]);
  }

  private set(change: Partial<JoinMatchSettings>): void {
    this.settings = { ...this.settings, ...change };
    this.update();
  }

  /** What would pair a value that is close but not paired now. */
  private needs(entry: ListFixEntry): string {
    const s = this.settings;
    if (s.caseSensitive && entry.ci.level <= allowedLevel(s)) return "capitals differ: untick “Capitals matter”";
    const level = s.caseSensitive ? entry.cs.level : entry.ci.level;
    if (level === NO_MATCH) return "capitals differ: untick “Capitals matter”";
    if (level <= 1) return "needs “Also spaces and accents”";
    if (!this.options.profile.fuzzyAvailable) return "needs typos: too many values to search here";
    return `needs typos at ${STRICTNESS[Math.min(2, level - 2)]}`;
  }

  private pairRow(entry: ListFixEntry, to: string, note: string, tick: HTMLInputElement | null): HTMLElement {
    const cells = [
      el("span", { class: "lf-from" }, [entry.value]),
      el("span", { class: "lf-arrow", "aria-hidden": "true" }, ["→"]),
      el("span", { class: "lf-to" }, [to]),
      el("span", { class: "lf-note" }, [note]),
      el("span", { class: "lf-rows" }, [rows(entry.rows)]),
    ];
    return tick === null ? el("div", { class: "lf-pair" }, [el("span"), ...cells]) : el("label", { class: "lf-pair" }, [tick, ...cells]);
  }

  private group(title: string, hint: string, kind: string, items: HTMLElement[], total: number): HTMLElement {
    const more = total > items.length ? [el("p", { class: "jn-dim" }, [`and ${n(total - items.length)} more, treated the same way`])] : [];
    return el("section", { class: `lf-group ${kind}`, "aria-label": title }, [el("h3", { class: "jn-h3" }, [title, el("span", { class: "lf-hint" }, [hint])]), ...items, ...more]);
  }

  private update(): void {
    const { profile } = this.options;
    const s = this.settings;
    const plan = planListFix(profile, s, this.ticks);

    // Controls.
    for (const [mode, input] of this.modeInputs) {
      input.checked = s.mode === mode;
      this.modeLabels.get(mode)?.classList.toggle("on", s.mode === mode);
    }
    this.modeInputs.get("fuzzy")!.disabled = !profile.fuzzyAvailable;
    this.modeLabels.get("fuzzy")!.title = profile.fuzzyAvailable ? "" : "Too many values for the typo search here: capitals, spaces and accents still work";
    this.slider.value = String(s.strictness);
    this.slider.disabled = s.mode !== "fuzzy";
    this.slider.setAttribute("aria-valuetext", STRICTNESS[s.strictness]);
    this.sliderBox.classList.toggle("off", s.mode !== "fuzzy");
    this.strictLabels.forEach((label, i) => label.classList.toggle("on", s.mode === "fuzzy" && s.strictness === i));
    this.caseBox.checked = s.caseSensitive;

    // Status.
    const rule = this.options.rule;
    const after = plan.remaining / Math.max(1, profile.compared);
    const passes = after <= rule.allowedFailure;
    this.sentence.textContent = `${rows(plan.fixedRows)} of the ${n(profile.failRows)} failing get a listed value. Every other cell stays as it is.`;
    this.before.textContent = `${rows(profile.failRows)} fail the rule today`;
    this.after.textContent = `${n(plan.remaining)} after this fix`;
    this.share.textContent = `(${(after * 100).toFixed(2)}% of ${n(profile.compared)} · ${(rule.allowedFailure * 100).toFixed(1).replace(/\.0$/, "")}% may fail)`;
    const part = (kind: string, value: number): HTMLElement => {
      const node = el("span", { class: `jn-bar-part ${kind}` });
      node.style.width = `${(value / Math.max(1, profile.failRows)) * 100}%`;
      return node;
    };
    this.bar.replaceChildren(part("lf-fixed", plan.fixedRows), part("lf-close", plan.closeRows), part("lf-none", plan.noneRows));
    this.bar.setAttribute("aria-label", `${rows(plan.fixedRows)} fixed, ${rows(plan.closeRows)} close but not fixed, ${rows(plan.noneRows)} with nothing close`);
    const key = (kind: string, value: number, text: string): HTMLElement => el("span", { class: "lf-key" }, [el("span", { class: `jn-swatch ${kind}` }), el("strong", {}, [n(value)]), ` ${text}`]);
    this.legend.replaceChildren(key("lf-fixed", plan.fixedRows, "fixed"), key("lf-close", plan.closeRows, "close, not fixed at these settings"), key("lf-none", plan.noneRows, "nothing close on the list"));

    // The pairs.
    const safe: HTMLElement[] = [];
    const risky: HTMLElement[] = [];
    const close: HTMLElement[] = [];
    const none: ListFixEntry[] = [];
    let safeTotal = 0;
    let riskyTotal = 0;
    let closeTotal = 0;
    for (const entry of profile.entries) {
      const match = listFixMatch(entry, s);
      if (match === null) {
        if (!hasAnyMatch(entry)) none.push(entry);
        else if (closeTotal++ < SHOWN) close.push(this.pairRow(entry, (entry.ci.to || entry.cs.to), this.needs(entry), null));
        continue;
      }
      const tick = el("input", { type: "checkbox", class: "jn-check", "aria-label": `Fix ${entry.value} to ${match.to}` }) as HTMLInputElement;
      tick.checked = isTicked(entry, match, this.ticks);
      tick.addEventListener("change", () => {
        this.ticks.set(entry.value, tick.checked);
        this.update();
      });
      const row = this.pairRow(entry, match.to, describeListFix(entry.value, match), tick);
      if (match.risky) {
        if (riskyTotal++ < SHOWN) risky.push(row);
      } else if (safeTotal++ < SHOWN) safe.push(row);
    }
    const groups: HTMLElement[] = [
      this.group("Will be fixed", " · untick any you disagree with", "safe", safe.length > 0 ? safe : [el("p", { class: "jn-dim" }, ["Nothing at these settings."])], Math.max(safeTotal, safe.length)),
    ];
    if (riskyTotal > 0) groups.push(this.group("A digit differs", " · probably another value: tick only if you know", "risky", risky, riskyTotal));
    if (closeTotal > 0) groups.push(this.group("Close, but not at these settings", "", "close", close, closeTotal));
    const noneValues = none.length + profile.hiddenValues;
    if (noneValues > 0) {
      const chips = el("div", { class: "lf-chips" }, none.slice(0, 40).map((entry) => el("span", { class: "lf-chip" }, [entry.value, el("span", { class: "jn-dim" }, [` · ${rows(entry.rows)}`])])));
      const copy = el("button", { class: "ghost small", type: "button" }, [`Copy the ${n(none.length)} value${none.length === 1 ? "" : "s"}`]);
      copy.addEventListener("click", () => {
        void navigator.clipboard.writeText(none.map((entry) => entry.value).join("\n")).then(
          () => this.options.notify(`Copied ${n(none.length)} value${none.length === 1 ? "" : "s"} not on the list`),
          () => this.options.notify("The browser did not allow copying"),
        );
      });
      groups.push(
        el("section", { class: "lf-group none", "aria-label": "Nothing close on the list" }, [
          el("h3", { class: "jn-h3" }, ["Nothing close on the list", el("span", { class: "lf-hint" }, [" · these stay failures"])]),
          chips,
          ...(profile.hiddenValues > 0 ? [el("p", { class: "jn-dim" }, [`and ${n(profile.hiddenValues)} rarer values (${rows(profile.hiddenRows)}) not searched`])] : []),
          el("p", { class: "jn-dim" }, ["Either the list is missing them, or they were never real values. Send them to whoever keeps the list, or add them to the rule if they are valid."]),
          ...(none.length > 0 ? [copy] : []),
        ]),
      );
    }
    this.lists.replaceChildren(...groups);

    // Footer.
    const values = plan.pairs.length;
    this.summary.textContent = values === 0 ? "Nothing to fix at these settings" : `Fix ${n(values)} value${values === 1 ? "" : "s"} in ${rows(plan.fixedRows)}`;
    this.summaryNote.textContent = passes
      ? "The rule passes after this."
      : plan.noneRows > 0
        ? "The rule still fails after this, on values with nothing close on the list: those need the list fixed, not the data."
        : "The rule still fails after this: loosen the matching or tick more pairs.";
    this.apply.disabled = values === 0;
    this.apply.textContent = values === 0 ? "Fix the values" : `Fix ${n(values)} value${values === 1 ? "" : "s"}`;
  }
}
