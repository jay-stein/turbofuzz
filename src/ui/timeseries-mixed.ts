/** The words of the "several rows in one point" notice on the Time Series page: its title and its two sentences. */

import type { TsAgg } from "../data/timeseries/aggregate.js";
import { nf } from "../data/timeseries/format.js";
import type { SeriesShape } from "../data/timeseries/shape.js";
import { escapeHtml } from "./timeseries-findings.js";

const WHOLE: Partial<Record<TsAgg, string>> = { sum: "total", mean: "average", twmean: "time-weighted average", median: "median", min: "lowest value", max: "highest value" };

/**
 * A sum, mean, median, min or max of the rows is one honest series (a total, an average) and fine to forecast. Only first or
 * last among rows that share a moment is arbitrary: they have no order. `where` is the opening clause ("Each moment in Date
 * holds 102 rows"). The lead is two sentences at most: what the rows are (one per player, or across the columns that vary
 * among them, broadest groups first and the finest last), then why the line is usable and how to follow one of them instead.
 */
export function mixedWords(agg: TsAgg, repeats: boolean, shape: SeriesShape, where: string, usual: number): { title: string; lead: string } {
  const arbitrary = repeats && (agg === "first" || agg === "last");
  const whole = WHOLE[agg] ?? agg;
  const title = arbitrary ? `Each point keeps the ${agg} of several rows` : `Each point is the ${whole} of several rows`;
  const key = shape.keys[0], sug = shape.suggest[0];
  const name = key ? escapeHtml(key.name) : "";
  const across = (key ? [] : shape.mixes).map((m) => `<b>${nf.format(m.distinct)}</b> ${escapeHtml(m.name)}`);
  const list = across.length > 1 ? `${across.slice(0, -1).join(", ")} and ${across[across.length - 1]}` : across[0];
  const makeup = key ? `, one per <b>${name}</b>` : list ? `, across ${list} values` : "";
  const follow = key ? `follow one <b>${name}</b> below` : sug ? `follow one <b>${escapeHtml(sug.name)}</b> below` : "filter the Table to just one";
  const said = arbitrary
    ? ` They have no order, so the ${agg} row is arbitrary: change how they combine in the headline, or ${follow}.`
    : ` Their ${whole} is one series and fine to forecast; to see one of them instead, ${follow}.`;
  return { title, lead: `${where}${shape.most > usual ? ` (up to ${nf.format(shape.most)})` : ""}${makeup}.${said}` };
}
