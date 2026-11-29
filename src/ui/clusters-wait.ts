/**
 * The Clusters page's wait: soft coloured clouds drifting into groups over the map, with the worker's real
 * stages ticked off as they finish. It appears only when a fit is still running after 0.4 s and goes the
 * moment the result lands; nothing on it is invented (stages, counts and seconds are real).
 */
import { el } from "./dom.js";
import type { ClusterProgressMessage } from "../worker/protocol.js";

const SHOW_AFTER_MS = 400;

const STAGE_LABEL: Record<ClusterProgressMessage["stage"], string> = {
  screen: "Screening the number columns",
  duplicates: "Looking for columns that copy each other",
  weights: "Weighing which columns pull groups apart, against shuffled copies",
  k: "Scoring k = 2 to 8",
  fit: "Fitting and placing every row",
};

/** Cloud positions, sizes and timings: three loose groups that drift and breathe. */
const CLOUDS: { x: number; y: number; size: number; colour: number; delay: number; duration: number }[] = [
  { x: 18, y: 30, size: 120, colour: 1, delay: 0, duration: 7 },
  { x: 28, y: 46, size: 90, colour: 1, delay: -2, duration: 8 },
  { x: 60, y: 24, size: 130, colour: 2, delay: -1, duration: 9 },
  { x: 72, y: 38, size: 95, colour: 2, delay: -3, duration: 7.5 },
  { x: 42, y: 66, size: 125, colour: 3, delay: -4, duration: 8.5 },
  { x: 55, y: 74, size: 85, colour: 3, delay: -1.5, duration: 6.5 },
  { x: 84, y: 66, size: 70, colour: 4, delay: -2.5, duration: 9.5 },
  { x: 10, y: 72, size: 60, colour: 5, delay: -5, duration: 10 },
];

export class ClusterClouds {
  readonly element = el("div", { class: "clu-wait", role: "status", "aria-live": "polite", hidden: "" });
  private readonly title = el("strong", { class: "clu-wait-title" }, ["Finding the groups…"]);
  private readonly steps = el("ol", { class: "clu-wait-steps" });
  private readonly bar = el("span", { class: "clu-wait-bar" }, [el("i")]);
  private readonly clock = el("span", { class: "clu-wait-clock" });
  private timer: number | null = null;
  private ticker: number | null = null;
  private started = 0;
  private seen: ClusterProgressMessage["stage"][] = [];
  private current: ClusterProgressMessage | null = null;

  constructor() {
    const sky = el("div", { class: "clu-wait-sky", "aria-hidden": "true" });
    for (const cloud of CLOUDS) {
      const blob = el("span", { class: "clu-cloud" });
      blob.style.cssText = `left:${cloud.x}%;top:${cloud.y}%;width:${cloud.size}px;height:${cloud.size}px;--c:var(--clu-c${cloud.colour});animation-delay:${cloud.delay}s;animation-duration:${cloud.duration}s`;
      sky.append(blob);
    }
    this.element.append(sky, el("div", { class: "clu-wait-card" }, [this.title, this.steps, this.bar, this.clock]));
  }

  /** A fit started; the clouds show if it is still running after a moment. */
  start(columns: number): void {
    this.stop();
    this.started = performance.now();
    this.seen = [];
    this.current = null;
    this.title.textContent = `Finding the groups in ${columns} column${columns === 1 ? "" : "s"}…`;
    this.paint();
    this.timer = window.setTimeout(() => {
      this.timer = null;
      this.element.hidden = false;
      this.tick();
      this.ticker = window.setInterval(() => this.tick(), 1000);
    }, SHOW_AFTER_MS);
  }

  /** The worker finished a step of a stage. */
  progress(message: ClusterProgressMessage): void {
    if (!this.seen.includes(message.stage)) this.seen.push(message.stage);
    this.current = message;
    this.paint();
  }

  stop(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    if (this.ticker !== null) window.clearInterval(this.ticker);
    this.timer = null;
    this.ticker = null;
    this.element.hidden = true;
  }

  private tick(): void {
    this.clock.textContent = `${Math.floor((performance.now() - this.started) / 1000)} s`;
  }

  private paint(): void {
    const current = this.current;
    if (this.seen.length === 0) {
      // No word from the worker yet: it is still finishing earlier work (often the load's own stats).
      this.steps.replaceChildren(el("li", { class: "now" }, [el("span", { class: "clu-wait-mark", "aria-hidden": "true" }), "Waiting for the worker to finish what it is doing"]));
      this.bar.hidden = true;
      return;
    }
    this.steps.replaceChildren(
      ...this.seen.map((stage) => {
        const now = current?.stage === stage && current.done < current.total;
        const count = now && current.total > 1 ? ` · ${current.done} of ${current.total}` : "";
        return el("li", { class: now ? "now" : "done" }, [el("span", { class: "clu-wait-mark", "aria-hidden": "true" }, [now ? "" : "✓"]), `${STAGE_LABEL[stage]}${count}`]);
      }),
    );
    const share = current !== null && current.total > 0 ? current.done / current.total : 0;
    (this.bar.firstElementChild as HTMLElement).style.width = `${Math.round(share * 100)}%`;
    this.bar.hidden = current === null || current.total <= 1;
  }
}
