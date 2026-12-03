/**
 * The chart's Calc setting: which post-aggregation step it runs, and the words the chart uses
 * for it. Rolling takes a window size and a statistic; Difference and % change take how many
 * periods back they compare with.
 */
import type { PostOp, RollingStat } from "../data/aggregate.js";
import type { ChartCardConfig } from "./chart-card-types.js";

export const CALC_OPTIONS: readonly (readonly [NonNullable<ChartCardConfig["valueCalc"]> | "", string])[] = [
  ["", "None"],
  ["rolling7", "Rolling"],
  ["cumulative", "Cumulative"],
  ["diff", "Difference"],
  ["pctChange", "% change"],
  ["pctTotal", "% of total"],
  ["pctRows", "% of rows"],
  ["rank", "Rank"],
  ["yoy", "Year-over-year %"],
];

export const ROLLING_STATS: readonly (readonly [RollingStat, string])[] = [
  ["mean", "Mean"],
  ["sum", "Sum"],
  ["median", "Median"],
  ["min", "Min"],
  ["max", "Max"],
];

export const DEFAULT_CALC_WINDOW = 7;
export const MAX_CALC_PERIODS = 1000;

/** A typed window or lag, kept whole and in range; undefined when it is the default or not a number. */
export function cleanPeriods(text: string, min: number, fallback: number): number | undefined {
  const value = Math.floor(Number(text));
  if (!Number.isFinite(value) || text.trim() === "") return undefined;
  const clamped = Math.min(MAX_CALC_PERIODS, Math.max(min, value));
  return clamped === fallback ? undefined : clamped;
}

export function calcWindow(config: ChartCardConfig): number {
  return config.valueCalcWindow ?? DEFAULT_CALC_WINDOW;
}

export function calcLag(config: ChartCardConfig): number {
  return config.valueCalcLag ?? 1;
}

/** Calcs whose values are shares (0.25 = 25%), so the chart reads them as percentages. */
export function calcIsShare(config: ChartCardConfig): boolean {
  const calc = config.valueCalc;
  return calc === "pctChange" || calc === "pctTotal" || calc === "pctRows" || calc === "yoy";
}

/** A share as a percentage: compact ("25%", "1.5%", "-120%") for axes and labels, else one decimal. */
export function percentText(share: number, compact: boolean): string {
  const pct = share * 100;
  if (!compact) return `${pct.toLocaleString("en", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  return `${Math.abs(pct) >= 100 ? Math.round(pct).toLocaleString("en") : Number(pct.toPrecision(3)).toLocaleString("en")}%`;
}

/** The engine step for the card's Calc, or undefined for none. */
export function calcPost(config: ChartCardConfig): PostOp | undefined {
  switch (config.valueCalc) {
    case undefined:
      return undefined;
    case "rolling7":
      return { op: "rolling", window: calcWindow(config), ...(config.valueCalcStat === undefined ? {} : { stat: config.valueCalcStat }) };
    case "diff":
    case "pctChange":
      return { op: config.valueCalc, ...(config.valueCalcLag === undefined ? {} : { lag: config.valueCalcLag }) };
    default:
      return { op: config.valueCalc };
  }
}

/**
 * The Calc in words for the chart's note and summary: "Rolling sum of 4 weeks",
 * "% change from 12 months before". `unit(n)` names n periods ("week", "weeks").
 */
export function calcLabel(config: ChartCardConfig, unit: (n: number) => string): string {
  const calc = config.valueCalc;
  if (calc === undefined) return "";
  if (calc === "rolling7") {
    const window = calcWindow(config);
    const stat = (ROLLING_STATS.find(([value]) => value === (config.valueCalcStat ?? "mean"))?.[1] ?? "Mean").toLowerCase();
    return `Rolling ${stat} of ${window} ${unit(window)}`;
  }
  if (calc === "diff" || calc === "pctChange") {
    const lag = calcLag(config);
    const what = calc === "diff" ? "Difference" : "% change";
    return lag === 1 ? `${what} from the previous ${unit(1)}` : `${what} from ${lag} ${unit(lag)} before`;
  }
  return CALC_OPTIONS.find(([value]) => value === calc)?.[1] ?? calc;
}
