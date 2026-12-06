import { allowedLevel, type JoinMatchMode, type JoinMatchSettings } from "../../data/join-match.js";
import type { LookupOp } from "../../data/join-op.js";
import { joinCounts, pairVerdict, type JoinPair, type JoinProfile } from "../../data/join-plan.js";
import type { JoinTablesMessage } from "../../worker/protocol.js";
import type { SearchWorkerClient } from "../worker-client.js";
import { el } from "../dom.js";

/**
 * "Join two tables", the set-up page: your table and the look-up table side by side with their keys, a ring for how
 * many rows find their match, how keys must match (exactly, ignoring spaces and accents, or allowing typos at three
 * strictnesses; capitals on or off) with examples from the keys re-judged as the controls move, why the rest do not
 * match and what happens to them, a preview, and the result's shape. Every count comes from one profile per key
 * pair, so the controls answer at once; only a new key pair asks the worker again.
 */
export interface JoinSetupOptions {
  client: SearchWorkerClient;
  tables: JoinTablesMessage;
  onJoin(op: LookupOp, label: string): void;
  onCancel(): void;
  onError(message: string): void;
}

const nf = new Intl.NumberFormat("en");
const plural = (n: number, one: string, many = `${one}s`): string => `${nf.format(n)} ${n === 1 ? one : many}`;
const STRICTNESS = ["Strict", "Normal", "Loose"] as const;

function list(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export class JoinSetup {
  readonly element: HTMLElement;
  private mainKey: number;
  private lookupKey: number;
  private settings: JoinMatchSettings = { mode: "exact", caseSensitive: true, strictness: 1 };
  private picked = new Set<number>();
  private keepUnmatched = true;
  private profile: JoinProfile | null = null;
  private request = 0;
  private busy = false;

  // Hosts the controls write into; the controls themselves are built once, so focus survives every update.
  private readonly sentence = el("p", { class: "jn-sentence" });
  private readonly mainKeys = el("select", { class: "jn-key-select", "aria-label": "Key column in your table" });
  private readonly lookupKeys = el("select", { class: "jn-key-select", "aria-label": "Key column in the look-up table" });
  private readonly mainColumns = el("div", { class: "jn-columns" });
  private readonly chips = el("div", { class: "jn-chips", role: "group", "aria-label": "Columns to bring in" });
  private readonly middle = el("div", { class: "jn-middle", "aria-live": "polite" });
  private readonly modeInputs = new Map<JoinMatchMode, HTMLInputElement>();
  private readonly modeLabels = new Map<JoinMatchMode, HTMLElement>();
  private readonly slider = el("input", { type: "range", min: "0", max: "2", step: "1", id: "jn-strictness", class: "jn-slider" });
  private readonly sliderBox = el("div", { class: "jn-slider-box" });
  private readonly strictLabels: HTMLElement[] = [];
  private readonly caseBox = el("input", { type: "checkbox", class: "jn-check" });
  private readonly gain = el("span", { class: "jn-gain" });
  private readonly examples = el("div", { class: "jn-examples" });
  private readonly review = el("div", { class: "jn-review" });
  private readonly reasonsTitle = el("h2", { class: "jn-h2", id: "jn-unmatched-title" });
  private readonly bar = el("div", { class: "jn-bar", role: "img" });
  private readonly reasons = el("div", { class: "jn-reasons" });
  private readonly copyMissing = el("button", { class: "ghost small", type: "button" });
  private readonly keepButton = el("button", { class: "jn-seg", type: "button" }, ["Keep them, new columns empty"]);
  private readonly dropButton = el("button", { class: "jn-seg", type: "button" }, ["Leave them out"]);
  private readonly flow = el("div", { class: "jn-flow" });
  private readonly consequence = el("p", { class: "jn-consequence" });
  private readonly preview = el("div", { class: "jn-preview-scroll" });
  private readonly summary = el("span", { class: "jn-summary" });
  private readonly summaryNote = el("span", { class: "jn-summary-note" });
  private readonly joinButton = el("button", { class: "jn-go", type: "button" }, ["Join and open"]);

  constructor(private readonly options: JoinSetupOptions) {
    const { tables } = options;
    const best = tables.suggestions[0];
    this.mainKey = best?.main ?? 0;
    this.lookupKey = best?.lookup ?? 0;
    this.defaultColumns();

    const cancel = el("button", { class: "ghost small jn-cancel", type: "button" }, ["Cancel"]);
    cancel.addEventListener("click", () => options.onCancel());
    const top = el("header", { class: "jn-top" }, [
      el("span", { class: "jn-brand" }, ["TurboFuzz"]),
      el("span", { class: "jn-crumb" }, ["Join two tables"]),
      el("span", { class: "grow" }),
      cancel,
    ]);

    for (const [select, info] of [[this.mainKeys, tables.main], [this.lookupKeys, tables.lookup]] as const) {
      info.columns.forEach((column, index) => select.append(el("option", { value: String(index) }, [column.name])));
    }
    this.mainKeys.value = String(this.mainKey);
    this.lookupKeys.value = String(this.lookupKey);
    this.mainKeys.addEventListener("change", () => this.setKeys(Number(this.mainKeys.value), this.lookupKey));
    this.lookupKeys.addEventListener("change", () => this.setKeys(this.mainKey, Number(this.lookupKeys.value)));

    const tile = (side: "main" | "lookup", label: string, info: JoinTablesMessage["main"], select: HTMLSelectElement, body: HTMLElement): HTMLElement =>
      el("div", { class: `jn-tile ${side}` }, [
        el("span", { class: "jn-tile-label" }, [label]),
        el("span", { class: "jn-tile-name", title: info.name }, [info.name]),
        el("span", { class: "jn-tile-sub" }, [side === "main" ? `${plural(info.rows, "row")} · keeps every one` : plural(info.rows, "row")]),
        el("label", { class: "jn-key" }, [el("span", {}, ["Key"]), select]),
        body,
      ]);
    const stage = el("section", { class: "jn-stage", "aria-label": "The two tables and how they match" }, [
      tile("main", "Your table", tables.main, this.mainKeys, this.mainColumns),
      this.middle,
      tile("lookup", "Look values up in", tables.lookup, this.lookupKeys, el("div", { class: "jn-chip-wrap" }, [el("span", { class: "jn-hint" }, ["Tap the columns to bring in"]), this.chips])),
    ]);

    this.element = el("div", { class: "join-mode", role: "dialog", "aria-modal": "true", "aria-labelledby": "jn-title" }, [
      top,
      el("main", { class: "jn-main" }, [
        el("div", { class: "jn-head" }, [el("h1", { id: "jn-title" }, ["Bring columns in from another table"]), this.sentence]),
        stage,
        this.buildMatchPanel(),
        this.buildUnmatchedPanel(),
        el("section", { class: "jn-card", "aria-labelledby": "jn-preview-title" }, [
          el("div", { class: "jn-row" }, [el("h2", { class: "jn-h2", id: "jn-preview-title" }, ["Preview"]), el("span", { class: "jn-dim" }, ["the first rows as they will look · new columns in violet"])]),
          this.preview,
        ]),
        el("div", { class: "jn-footer" }, [el("div", { class: "jn-footer-text" }, [this.summary, this.summaryNote]), this.joinButton]),
        el("p", { class: "jn-fine" }, ["A Recipe step: undo it, change it later, or export it to pandas or Polars. Nothing leaves this browser."]),
      ]),
    ]);
    this.joinButton.addEventListener("click", () => void this.join());
    this.element.addEventListener("keydown", (event) => {
      if (event.key === "Escape") options.onCancel();
    });
    this.renderChips();
    this.update();
    void this.loadProfile();
  }

  private buildMatchPanel(): HTMLElement {
    const radio = (mode: JoinMatchMode, title: string, note: string): HTMLElement => {
      const input = el("input", { type: "radio", name: "jn-mode", value: mode, class: "jn-radio" });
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
      el("label", { for: "jn-strictness", class: "jn-slider-title" }, ["How close is close enough"]),
      this.slider,
      el("div", { class: "jn-steps" }, [step(0, "Strict", "missing punctuation"), step(1, "Normal", "typos, never a different digit"), step(2, "Loose", "anything close: check the list")]),
    );
    this.caseBox.addEventListener("change", () => this.set({ caseSensitive: this.caseBox.checked }));
    return el("section", { class: "jn-card jn-match", "aria-labelledby": "jn-how" }, [
      el("div", { class: "jn-controls" }, [
        el("h2", { class: "jn-h2", id: "jn-how" }, ["How keys must match"]),
        el("p", { class: "jn-dim" }, ["Looser pairs more rows, and risks pairing the wrong one. The examples are re-judged as you change this."]),
        el("div", { class: "jn-options", role: "radiogroup", "aria-label": "How keys must match" }, [
          radio("exact", "Exactly", "Character for character. Safest; misses keys typed differently."),
          radio("normal", "Ignore spaces and accents", "“C-00921 ” = “C-00921”, “Müller” = “Muller”. Never changes a letter or digit."),
          radio("fuzzy", "Allow typos (fuzzy)", "Also pairs keys that are nearly the same. Every pair is listed for you to check."),
        ]),
        this.sliderBox,
        el("label", { class: "jn-option" }, [this.caseBox, el("span", { class: "jn-option-text" }, [el("strong", {}, ["Capitals matter"]), el("span", {}, ["Ticked, “c-00921” and “C-00921” are different keys. Untick when your systems disagree on case."])])]),
      ]),
      el("div", { class: "jn-example-col" }, [el("div", { class: "jn-row" }, [el("h3", { class: "jn-h3" }, ["Examples from your keys"]), this.gain]), this.examples, this.review]),
    ]);
  }

  private buildUnmatchedPanel(): HTMLElement {
    this.keepButton.addEventListener("click", () => this.setKeep(true));
    this.dropButton.addEventListener("click", () => this.setKeep(false));
    this.copyMissing.addEventListener("click", () => void this.copyMissingKeys());
    return el("section", { class: "jn-card", "aria-labelledby": "jn-unmatched-title" }, [
      this.reasonsTitle,
      el("p", { class: "jn-dim" }, ["They are counted, never hidden. Here is why they don’t match, and what the join will do with them."]),
      el("div", { class: "jn-two" }, [
        el("div", { class: "jn-why" }, [el("h3", { class: "jn-h3" }, ["Why they don’t match"]), this.bar, this.reasons, el("div", { class: "jn-row" }, [this.copyMissing])]),
        el("div", { class: "jn-what" }, [
          el("h3", { class: "jn-h3" }, ["What happens to them"]),
          el("div", { class: "jn-segs", role: "group", "aria-label": "Rows with no match" }, [this.keepButton, this.dropButton]),
          this.flow,
          this.consequence,
        ]),
      ]),
    ]);
  }

  /** Every look-up column but the key and those your table already has, most likely what is wanted. */
  private defaultColumns(): void {
    const own = new Set(this.options.tables.main.columns.map((c) => c.name.trim().toLowerCase()));
    this.picked = new Set(
      this.options.tables.lookup.columns
        .map((column, index) => ({ column, index }))
        .filter(({ column, index }) => index !== this.lookupKey && !own.has(column.name.trim().toLowerCase()))
        .slice(0, 8)
        .map(({ index }) => index),
    );
  }

  private set(change: Partial<JoinMatchSettings>): void {
    this.settings = { ...this.settings, ...change };
    this.update();
  }

  private setKeep(keep: boolean): void {
    this.keepUnmatched = keep;
    this.update();
  }

  private setKeys(main: number, lookup: number): void {
    const lookupChanged = lookup !== this.lookupKey;
    this.mainKey = main;
    this.lookupKey = lookup;
    if (lookupChanged) {
      this.defaultColumns();
      this.renderChips();
    }
    this.profile = null;
    this.update();
    void this.loadProfile();
  }

  private async loadProfile(): Promise<void> {
    const ticket = ++this.request;
    try {
      const message = await this.options.client.joinProfile(this.mainKey, this.lookupKey);
      if (ticket !== this.request) return;
      this.profile = message.profile;
      if (!message.profile.fuzzyAvailable && this.settings.mode === "fuzzy") this.settings = { ...this.settings, mode: "normal" };
      this.update();
    } catch (error) {
      if (ticket === this.request) this.options.onError(error instanceof Error ? error.message : "Could not match the keys");
    }
  }

  private renderChips(): void {
    const own = new Set(this.options.tables.main.columns.map((c) => c.name.trim().toLowerCase()));
    this.chips.replaceChildren(
      ...this.options.tables.lookup.columns.map((column, index) => {
        if (index === this.lookupKey) return el("span", { class: "jn-chip key" }, [column.name, el("span", { class: "jn-chip-mark" }, ["KEY"])]);
        const chip = el("button", { class: "jn-chip", type: "button", "data-index": String(index) }, [column.name, el("span", { class: "jn-chip-mark" }, [""])]);
        if (own.has(column.name.trim().toLowerCase())) chip.title = "Your table already has a column of this name: brought in, it is named with (2)";
        chip.addEventListener("click", () => {
          if (this.picked.has(index)) this.picked.delete(index);
          else this.picked.add(index);
          this.update();
        });
        return chip;
      }),
    );
  }

  /** Brings every part of the page in line with the state. */
  private update(): void {
    const { tables } = this.options;
    const profile = this.profile;
    const counts = profile === null ? null : joinCounts(profile, this.settings);
    const chosen = [...this.picked].sort((a, b) => a - b).map((index) => tables.lookup.columns[index]!.name);

    // Controls: synced, never rebuilt.
    for (const [mode, input] of this.modeInputs) {
      input.checked = this.settings.mode === mode;
      this.modeLabels.get(mode)?.classList.toggle("on", this.settings.mode === mode);
    }
    const fuzzyOff = profile !== null && !profile.fuzzyAvailable;
    this.modeInputs.get("fuzzy")!.disabled = fuzzyOff;
    this.modeLabels.get("fuzzy")!.title = fuzzyOff ? "Too many keys for the typo search here: exact and spaces-and-accents still work" : "";
    this.slider.value = String(this.settings.strictness);
    this.slider.disabled = this.settings.mode !== "fuzzy";
    this.sliderBox.classList.toggle("off", this.settings.mode !== "fuzzy");
    this.strictLabels.forEach((label, i) => label.classList.toggle("on", this.settings.mode === "fuzzy" && this.settings.strictness === i));
    this.caseBox.checked = this.settings.caseSensitive;
    for (const chip of this.chips.querySelectorAll<HTMLButtonElement>("button.jn-chip")) {
      const on = this.picked.has(Number(chip.dataset.index));
      chip.classList.toggle("on", on);
      chip.setAttribute("aria-pressed", on ? "true" : "false");
      chip.lastElementChild!.textContent = on ? "added" : "+ add";
    }
    this.keepButton.setAttribute("aria-pressed", String(this.keepUnmatched));
    this.dropButton.setAttribute("aria-pressed", String(!this.keepUnmatched));

    const mainKeyName = tables.main.columns[this.mainKey]?.name ?? "";
    this.mainColumns.replaceChildren(
      ...tables.main.columns.slice(0, 5).map((column, index) => el("span", { class: index === this.mainKey ? "jn-col key" : "jn-col" }, [column.name])),
      ...(tables.main.columns.length > 5 ? [el("span", { class: "jn-col more" }, [`+ ${tables.main.columns.length - 5} more`])] : []),
    );
    if (this.mainKey >= 5) this.mainColumns.prepend(el("span", { class: "jn-col key" }, [mainKeyName]));

    this.sentence.textContent =
      chosen.length === 0
        ? "Pick at least one column to bring in."
        : `Every row gets ${list(chosen)} from its match in ${tables.lookup.name}. Your ${nf.format(tables.main.rows)} rows stay ${this.keepUnmatched ? nf.format(tables.main.rows) : `${nf.format(tables.main.rows)}, less the ones with no match`}.`;

    this.renderMiddle(counts);
    this.renderExamples(counts);
    this.renderUnmatched(counts, chosen);
    this.renderPreview(chosen);

    const matched = counts?.matchedRows ?? 0;
    const rows = counts === null ? tables.main.rows : this.keepUnmatched ? tables.main.rows : matched;
    this.summary.textContent = `${nf.format(rows)} rows × ${nf.format(tables.main.columns.length + chosen.length)} columns`;
    this.summaryNote.textContent = counts === null ? "Working out the matches…" : `${plural(chosen.length, "new column")} · matched ${this.howWords()} · ${plural(counts.unmatchedRows, "row")} with no match ${this.keepUnmatched ? "kept" : "left out"}`;
    this.joinButton.disabled = this.busy || counts === null || chosen.length === 0;
  }

  private howWords(): string {
    const s = this.settings;
    const how = s.mode === "exact" ? "exactly" : s.mode === "normal" ? "ignoring spaces and accents" : `allowing typos (${STRICTNESS[s.strictness]})`;
    return `${how}, ${s.caseSensitive ? "capitals matter" : "any capitals"}`;
  }

  private renderMiddle(counts: ReturnType<typeof joinCounts> | null): void {
    const { tables } = this.options;
    if (counts === null || this.profile === null) {
      this.middle.replaceChildren(el("div", { class: "jn-ring" }, [el("div", { class: "jn-ring-hole" }, [el("span", { class: "jn-ring-sub" }, ["matching…"])])]));
      return;
    }
    const share = this.profile.rows === 0 ? 0 : counts.matchedRows / this.profile.rows;
    const ring = el("div", { class: "jn-ring", role: "img", "aria-label": `${(share * 100).toFixed(1)} percent of rows find their match` }, [
      el("div", { class: "jn-ring-hole" }, [el("span", { class: "jn-ring-pct" }, [`${(share * 100).toFixed(1)}%`]), el("span", { class: "jn-ring-sub" }, ["matched"])]),
    ]);
    ring.style.setProperty("--jn-deg", `${Math.round(share * 360)}deg`);
    const key = tables.main.columns[this.mainKey];
    const repeats = key !== undefined && key.distinct < key.filled;
    const dupes = this.settings.caseSensitive ? this.profile.duplicatesCS : this.profile.duplicatesCI;
    this.middle.replaceChildren(
      ring,
      el("span", { class: "jn-count" }, [`${nf.format(counts.matchedRows)} rows find their match`, el("br"), el("span", { class: "jn-warn-text" }, [`${nf.format(counts.unmatchedRows)} don’t`])]),
      el("div", { class: "jn-relation" }, [
        el("span", { class: "jn-dots", "aria-hidden": "true" }, repeats ? Array.from({ length: 6 }, () => el("i")) : [el("i")]),
        el("span", { class: "jn-arrow", "aria-hidden": "true" }, ["→"]),
        el("span", { class: "jn-dot-one", "aria-hidden": "true" }),
        el("strong", {}, [repeats ? "Many rows, one match" : "One row, one match"]),
      ]),
      dupes === 0
        ? el("span", { class: "jn-ok-text" }, [`Each key is in ${tables.lookup.name} once, so no row is copied`])
        : el("span", { class: "jn-warn-text" }, [`${plural(dupes, "key")} appear${dupes === 1 ? "s" : ""} more than once in ${tables.lookup.name}: each uses its first row, so no row is copied`]),
    );
  }

  private whyText(pair: JoinPair, matches: boolean): string {
    const sim = `similarity ${pair.similarity.toFixed(2)}`;
    if (pair.cs === 0) return "Identical.";
    if (pair.ci === 0) return matches ? "Only the capitals differ, and capitals don’t matter." : "Only the capitals differ: untick “Capitals matter” to pair them.";
    const level = Math.min(pair.cs, pair.ci);
    if (level === 1) return matches ? "Spaces or accents differ, and are ignored." : "Spaces or accents differ: “Ignore spaces and accents” pairs them.";
    if (level === 2) return `Punctuation differs · ${sim} · ${matches ? "paired" : "needs “Allow typos”"}.`;
    if (level === 3) return `A typo · ${sim} · paired from Normal up.`;
    return pair.riskyCS || pair.riskyCI ? `Digits differ · ${sim} · only Loose pairs it, and it is most likely a different record.` : `Two edits apart · ${sim} · only Loose pairs it.`;
  }

  private renderExamples(counts: ReturnType<typeof joinCounts> | null): void {
    const profile = this.profile;
    if (profile === null || counts === null) {
      this.examples.replaceChildren(el("p", { class: "jn-dim" }, ["Matching the keys…"]));
      this.gain.textContent = "";
      this.review.replaceChildren();
      return;
    }
    this.gain.textContent = counts.gainedRows === 0 ? "Exact matching: no extra rows paired" : `+${nf.format(counts.gainedRows)} rows paired by these settings`;
    this.examples.replaceChildren(
      ...(profile.examples.length === 0 ? [el("p", { class: "jn-dim" }, ["No key in your table is found in the look-up, even loosely: check the key columns above."])] : []),
      ...profile.examples.map((pair) => {
        const verdict = pairVerdict(pair, this.settings);
        const risky = verdict.matches && verdict.risky;
        const state = risky ? "risky" : verdict.matches ? "yes" : "no";
        return el("div", { class: `jn-example ${state}` }, [
          el("div", { class: "jn-example-pair" }, [
            el("span", { class: "jn-key-text main" }, [pair.main]),
            el("span", { class: "jn-dim" }, ["vs"]),
            el("span", { class: "jn-key-text lookup" }, [pair.lookup]),
            el("span", { class: "grow" }),
            el("span", { class: `jn-verdict ${state}` }, [risky ? "Matches: check it" : verdict.matches ? "Matches" : "No match"]),
          ]),
          el("span", { class: "jn-example-why" }, [this.whyText(pair, verdict.matches)]),
        ]);
      }),
    );
    // Every pair beyond spaces and accents that this setting accepts, listed before anything is joined.
    const limit = allowedLevel(this.settings);
    const accepted = profile.pairs.filter((pair) => {
      const level = this.settings.caseSensitive ? pair.cs : pair.ci;
      return level >= 2 && level <= limit;
    });
    if (accepted.length === 0) {
      this.review.replaceChildren(el("p", { class: "jn-dim" }, [this.settings.mode === "fuzzy" ? "No pair needs a typo at this setting." : "Fuzzy pairs are always listed here for review before the join."]));
      return;
    }
    const risky = accepted.filter((pair) => (this.settings.caseSensitive ? pair.riskyCS : pair.riskyCI)).length;
    this.review.replaceChildren(
      el("details", { class: "jn-review-list" }, [
        el("summary", {}, [`Review the ${plural(counts.fuzzyKeys, "fuzzy pair")}${risky > 0 ? ` · ${nf.format(risky)} differ by a digit` : ""}`]),
        el("table", { class: "jn-review-table" }, [
          el("thead", {}, [el("tr", {}, [el("th", {}, ["Your key"]), el("th", {}, ["Paired with"]), el("th", { class: "num" }, ["Similarity"]), el("th", { class: "num" }, ["Rows"])])]),
          el("tbody", {}, accepted.slice(0, 200).map((pair) => {
            const flagged = this.settings.caseSensitive ? pair.riskyCS : pair.riskyCI;
            return el("tr", flagged ? { class: "risky" } : {}, [el("td", {}, [pair.main]), el("td", {}, [pair.lookup]), el("td", { class: "num" }, [pair.similarity.toFixed(2)]), el("td", { class: "num" }, [nf.format(pair.rows)])]);
          })),
        ]),
      ]),
    );
  }

  private renderUnmatched(counts: ReturnType<typeof joinCounts> | null, chosen: readonly string[]): void {
    const profile = this.profile;
    const { tables } = this.options;
    if (profile === null || counts === null) {
      this.reasonsTitle.textContent = "Rows with no match";
      this.bar.replaceChildren();
      this.reasons.replaceChildren();
      this.flow.replaceChildren();
      this.consequence.textContent = "";
      this.copyMissing.hidden = true;
      return;
    }
    this.reasonsTitle.textContent = `Rows with no match: ${nf.format(counts.unmatchedRows)}`;
    const example = (kind: "written" | "typo"): string => {
      const pair = profile.examples.find((p) => (kind === "written" ? Math.min(p.cs, p.ci) <= 2 && p.cs !== 0 : Math.min(p.cs, p.ci) >= 3));
      return pair === undefined ? "" : `e.g. ${pair.main}`;
    };
    const fuzzy = this.settings.mode === "fuzzy";
    const reasons = [
      { id: "missing", label: `Not in ${tables.lookup.name}`, count: counts.notFoundRows, example: profile.missing[0] === undefined ? "" : `e.g. ${profile.missing[0].key}`, hint: "Missing from the look-up? Copy the keys and send them to whoever keeps it." },
      { id: "blank", label: "No key at all", count: counts.blankRows, example: "blank", hint: "These rows were never given a key. No setting will match them." },
      { id: "typo", label: "Typos", count: counts.typoRows, example: example("typo"), hint: counts.typoRows === 0 ? "None left at this setting." : fuzzy ? "Still too far apart at this strictness." : "“Allow typos” would pair some of these." },
      { id: "written", label: "Written differently", count: counts.writtenRows, example: example("written"), hint: counts.writtenRows === 0 ? "None left at this setting." : this.settings.caseSensitive ? "Capitals, spaces or punctuation: untick “Capitals matter” or loosen the match." : "Spaces, accents or punctuation: loosen the match to pair them." },
    ];
    const total = Math.max(1, counts.unmatchedRows);
    this.bar.setAttribute("aria-label", reasons.map((r) => `${r.label} ${nf.format(r.count)}`).join(", "));
    this.bar.replaceChildren(...reasons.filter((r) => r.count > 0).map((r) => {
      const part = el("span", { class: `jn-bar-part ${r.id}` });
      part.style.width = `${(r.count / total) * 100}%`;
      return part;
    }));
    this.reasons.replaceChildren(...reasons.map((r) =>
      el("div", { class: "jn-reason" }, [
        el("span", { class: `jn-swatch ${r.id}`, "aria-hidden": "true" }),
        el("div", { class: "jn-reason-text" }, [
          el("div", { class: "jn-row" }, [el("strong", {}, [r.label]), el("span", { class: "jn-mono" }, [nf.format(r.count)]), el("span", { class: "jn-mono jn-dim" }, [r.example])]),
          el("span", { class: "jn-dim" }, [r.hint]),
        ]),
      ]),
    ));
    this.copyMissing.hidden = profile.missingTotal === 0;
    this.copyMissing.textContent = `Copy the ${plural(profile.missingTotal, "missing key")}`;

    // One row with no match, step by step: the row, the look-up ("not found"), the result.
    const lost = profile.preview.find((row) => (this.settings.caseSensitive ? row.cs.level : row.ci.level) > allowedLevel(this.settings));
    const keyText = lost?.values[0] ?? profile.missing[0]?.key ?? "";
    const rowCells = lost === undefined ? [keyText] : lost.values;
    const result = this.keepUnmatched
      ? el("div", { class: "jn-flow-result" }, [...rowCells.map((v) => el("span", { class: "jn-cell" }, [v === "" ? "(blank)" : v])), ...chosen.map((name) => el("span", { class: "jn-cell empty" }, [`${name}: empty`]))])
      : el("div", { class: "jn-flow-result gone" }, [...rowCells.map((v) => el("span", { class: "jn-cell" }, [v === "" ? "(blank)" : v])), el("span", { class: "jn-gone" }, ["left out"])]);
    this.flow.replaceChildren(
      el("div", { class: "jn-flow-box main" }, [el("span", { class: "jn-flow-label" }, ["Your row"]), el("span", { class: "jn-mono" }, [keyText === "" ? "(no key)" : keyText])]),
      el("span", { class: "jn-arrow", "aria-hidden": "true" }, ["→"]),
      el("div", { class: "jn-flow-box lookup" }, [el("span", { class: "jn-flow-label" }, [tables.lookup.name]), el("span", { class: "jn-notfound" }, [`no ${keyText === "" ? "key" : keyText} in ${plural(tables.lookup.rows, "row")}`])]),
      el("span", { class: "jn-arrow", "aria-hidden": "true" }, ["→"]),
      result,
    );
    this.consequence.classList.toggle("drop", !this.keepUnmatched);
    this.consequence.textContent = this.keepUnmatched
      ? `Kept: every row is still there, so totals don’t change. Their ${chosen.length === 0 ? "new columns" : list(chosen)} stay empty, so a pivot shows them as “(blank)”: ${plural(counts.unmatchedRows, "row")} you can find and fix later.`
      : `Left out: ${plural(counts.unmatchedRows, "row")} drop out of every count, total and chart. Pick this only when a row with no match is not a real row.`;
  }

  private renderPreview(chosen: readonly string[]): void {
    const profile = this.profile;
    if (profile === null) {
      this.preview.replaceChildren(el("p", { class: "jn-dim" }, ["Working out the matches…"]));
      return;
    }
    const indexes = [...this.picked].sort((a, b) => a - b);
    const limit = allowedLevel(this.settings);
    const cs = this.settings.caseSensitive;
    // `strict` is the level with capitals mattering: an exact match that needed capitals ignored says so.
    const note = (level: number, strict: number): string =>
      level === 0 ? (strict === 0 ? "exact" : "capitals ignored") : level === 1 ? "spaces or accents ignored" : level === 2 ? "punctuation ignored" : level === 3 ? "typo" : "loose: check it";
    const head = el("tr", {}, [
      ...profile.previewColumns.map((name) => el("th", {}, [name])),
      ...chosen.map((name) => el("th", { class: "new" }, [name])),
      el("th", { class: "note" }, ["how it matched"]),
    ]);
    const body = profile.preview.map((row) => {
      const match = cs ? row.cs : row.ci;
      const hit = match.level <= limit && match.row >= 0;
      const values = hit ? profile.lookupRows[match.row] ?? [] : [];
      const out = !hit && !this.keepUnmatched;
      return el("tr", out ? { class: "out" } : {}, [
        ...row.values.map((value) => el("td", {}, [value])),
        ...indexes.map((index) => el("td", { class: hit ? "new" : "new miss" }, [hit ? (values[index] ?? "") : "—"])),
        el("td", { class: hit ? "note ok" : "note miss" }, [hit ? note(match.level, row.cs.level) : out ? "no match: left out" : "no match: kept, empty"]),
      ]);
    });
    this.preview.replaceChildren(el("table", { class: "jn-preview" }, [el("thead", {}, [head]), el("tbody", {}, body)]));
  }

  private async copyMissingKeys(): Promise<void> {
    const keys = this.profile?.missing.map((entry) => entry.key) ?? [];
    try {
      await navigator.clipboard.writeText(keys.join("\n"));
      this.copyMissing.textContent = `Copied ${plural(keys.length, "key")}`;
    } catch {
      this.copyMissing.textContent = "The browser blocked the clipboard";
    }
  }

  private async join(): Promise<void> {
    if (this.busy || this.picked.size === 0) return;
    this.busy = true;
    this.update();
    const chosen = [...this.picked].sort((a, b) => a - b);
    try {
      const { op } = await this.options.client.joinBuild({ mainKey: this.mainKey, lookupKey: this.lookupKey, columns: chosen, settings: this.settings, keepUnmatched: this.keepUnmatched });
      const names = chosen.map((index) => `“${this.options.tables.lookup.columns[index]!.name}”`);
      this.options.onJoin(op, `Joined ${list(names)} from “${this.options.tables.lookup.name}”`);
    } catch (error) {
      this.options.onError(error instanceof Error ? error.message : "Could not join the tables");
    } finally {
      this.busy = false;
      if (this.element.isConnected) this.update();
    }
  }
}
