/**
 * Shapes in a table that one reshape fixes, found from the column names and a sample of values. Each hint only
 * suggests: the window it opens starts filled in, and nothing changes until the person applies it.
 *
 * - Wide: three or more columns that are one measure over time or a count (kwh_2019, kwh_2020, kwh_2021;
 *   Jan, Feb, Mar; Q1..Q4) → Melt them into rows.
 * - Lists: a text column whose cells mostly hold several values ("soccer;tennis") → Explode to one row each.
 * - Key/value: a column named like a key (metric, variable, attribute) with a few repeated values beside one named
 *   like a value → Spread the keys into columns.
 */

export type ReshapeHint =
  | { kind: "melt"; columns: number[]; stem: string; examples: string[] }
  | { kind: "explode"; column: number; name: string; delimiter: string; share: number }
  | { kind: "spread"; key: number; value: number; keyName: string; distinct: number };

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
/** A period or a count at one end of a name: 2019, 2019_q1, fy24, q3, jan, 3. */
const PERIOD = `(?:(?:fy|cy)?(?:19|20)\\d\\d(?:[\\s_\\-./]?(?:q[1-4]|h[12]|\\d{1,2}|${MONTHS}))?|(?:fy|cy)\\d\\d|q[1-4]|h[12]|${MONTHS}|w(?:ee)?k?\\d{1,2}|\\d{1,2})`;
const SUFFIX = new RegExp(`^(.*?)[\\s_\\-.]*(${PERIOD})$`, "i");
const PREFIX = new RegExp(`^(${PERIOD})[\\s_\\-.]*(.*)$`, "i");
/** At least this many columns share a stem before it counts as wide. */
const MIN_WIDE = 3;

/** The stem a column shares with its siblings, and the period that tells them apart; null when it has none. */
function splitPeriod(name: string): { stem: string; period: string } | null {
  const text = name.trim();
  const suffix = SUFFIX.exec(text);
  // "kwh_2019", "kwh2019" and "2019" are a period; "abc19x" is not (the regex already wants the period at the end).
  if (suffix !== null && suffix[2] !== "") {
    return { stem: suffix[1]!.replace(/[\s_\-.]+$/, ""), period: suffix[2]! };
  }
  const prefix = PREFIX.exec(text);
  if (prefix !== null && prefix[2] !== "") return { stem: prefix[2]!.replace(/^[\s_\-.]+/, ""), period: prefix[1]! };
  return null;
}

/** Stems that only number the columns (col_1, field_2, Unnamed: 3): a numbered list of unrelated things. */
const GENERIC_STEM = /^(col|column|field|var|variable|v|x|unnamed:?|attr|attribute|f|c)$/i;

/**
 * The largest set of three or more columns that are one measure across periods; null when there is none. Columns
 * of a set hold the same kind of thing: numbers with numbers, text with text.
 */
export function wideColumns(columns: readonly { name: string; numeric: boolean }[]): { columns: number[]; stem: string } | null {
  const groups = new Map<string, { stem: string; columns: number[] }>();
  columns.forEach((column, index) => {
    const split = splitPeriod(column.name);
    if (split === null) return;
    // Grouped ignoring case (Sales Q1 with SALES Q2); the stem keeps the first one's spelling.
    const key = `${split.stem.toLowerCase()}\u0000${column.numeric}`;
    const group = groups.get(key) ?? { stem: split.stem, columns: [] };
    group.columns.push(index);
    groups.set(key, group);
  });
  let best: { columns: number[]; stem: string } | null = null;
  for (const { stem, columns: members } of groups.values()) {
    if (members.length < MIN_WIDE || GENERIC_STEM.test(stem)) continue;
    // Plain small numbers alone (a "1", "2", "3" header row) need a stem to mean anything.
    if (stem === "" && members.every((i) => /^\d{1,2}$/.test(columns[i]!.name.trim()))) continue;
    if (best === null || members.length > best.columns.length) best = { columns: members, stem };
  }
  return best;
}

const DELIMITERS = [";", "|", ","] as const;
/** Share of the non-empty sample whose cells must hold a list. */
const LIST_SHARE = 0.4;

/**
 * The delimiter most cells of a text column use to hold several values, and how many do; null when the cells are
 * single values. A comma counts only between short items, so prose and "Perth, WA" addresses are not lists, and
 * numbers with thousands separators never are.
 */
export function listDelimiter(values: readonly string[]): { delimiter: string; share: number } | null {
  const cells = values.map((value) => value.trim()).filter((value) => value !== "");
  if (cells.length < 5) return null;
  let best: { delimiter: string; share: number } | null = null;
  for (const delimiter of DELIMITERS) {
    let lists = 0;
    let three = 0;
    for (const cell of cells) {
      if (/^[-+$€£]?\d[\d,.\s]*$/.test(cell)) continue;
      const parts = cell.split(delimiter).map((part) => part.trim());
      if (parts.length < 2 || parts.some((part) => part === "")) continue;
      if (delimiter === "," && parts.some((part) => part.split(/\s+/).length > 3)) continue;
      lists++;
      if (parts.length >= 3) three++;
    }
    const share = lists / cells.length;
    // Two comma-separated words are often a place ("Perth, WA"): a comma list must show three items somewhere.
    if (delimiter === "," && three < Math.max(2, lists * 0.2)) continue;
    if (share >= LIST_SHARE && (best === null || share > best.share)) best = { delimiter, share };
  }
  return best;
}

const KEY_NAME = /^(variable|key|attribute|metric|measure|indicator|field|parameter|property|series|item|category|type|name)$/i;
const VALUE_NAME = /^(value|val|amount|reading|measurement|result|score|count|qty|quantity)$/i;

/** A key column (a few repeated names) beside a value column, ready to spread; null when the names do not say so. */
export function keyValueColumns(
  columns: readonly { name: string; numeric: boolean; distinct: number }[],
  rowCount: number,
): { key: number; value: number; distinct: number } | null {
  const value = columns.findIndex((column) => VALUE_NAME.test(column.name.trim()));
  if (value < 0) return null;
  const key = columns.findIndex((column, index) => index !== value && !column.numeric && KEY_NAME.test(column.name.trim()) && column.distinct >= 2 && column.distinct <= 50);
  if (key < 0) return null;
  // Each key must repeat: a key with as many values as rows is an id, not a header.
  if (rowCount < columns[key]!.distinct * 2) return null;
  return { key, value, distinct: columns[key]!.distinct };
}
