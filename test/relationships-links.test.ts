import { test } from "node:test";
import assert from "node:assert/strict";
import type { ColumnMeta, ColumnNetworkMessage, CorrelationMessage, DependenciesMessage } from "../src/worker/protocol.js";
import { buildLinks, namesCodeAndName } from "../src/ui/relationships-links.js";

/** Just the fields the link builder reads. */
function meta(name: string, type: string, distinct: number): ColumnMeta {
  return { name, type, stats: { distinct } } as unknown as ColumnMeta;
}

// A cargo-like table: weight in two units, a region rolling up into a summary, an airline and its code, an
// airline rule SkyWest breaks, a load stamp, free-text remarks, and a 1-5 rating.
const metas = [
  meta("Weight LBS", "number", 900), meta("Weight TONS", "number", 900),       // 0, 1
  meta("GEO Region", "category", 9), meta("GEO Summary", "category", 2),      // 2, 3
  meta("Operating Airline", "category", 135), meta("Operating Airline IATA Code", "category", 110), // 4, 5
  meta("Published Airline", "category", 123),                                 // 6
  meta("data_as_of", "string", 300), meta("Remarks", "string", 950),          // 7, 8
  meta("Rating", "category", 5), meta("Fuel", "number", 800),                 // 9, 10
];

const corr = {
  columns: [0, 1, 10, 9], labels: ["Weight LBS", "Weight TONS", "Fuel", "Rating"],
  result: {
    values: Float64Array.from([1, 1, 0.8, 0.1, 1, 1, 0.8, 0.1, 0.8, 0.8, 1, -0.45, 0.1, 0.1, -0.45, 1]),
    counts: new Uint32Array(16).fill(1000),
  },
  checks: { halves: [new Float64Array(16), new Float64Array(16)], same: [{ a: 0, b: 1, slope: 1 / 2204.6, intercept: 0, n: 1000 }] },
} as unknown as CorrelationMessage;

const deps = {
  pairs: [
    { determinantColumn: 2, dependentColumn: 3, determinantLabel: "", dependentLabel: "", rows: 1000, violations: 0, examples: [] },
    { determinantColumn: 4, dependentColumn: 5, determinantLabel: "", dependentLabel: "", rows: 1000, violations: 0, examples: [] },
    { determinantColumn: 4, dependentColumn: 6, determinantLabel: "", dependentLabel: "", rows: 1000, violations: 12, examples: [{ determinant: "SkyWest", values: ["Alaska", "Delta"] }] },
  ],
} as unknown as DependenciesMessage;

const net = {
  nodes: [
    { column: 4, label: "", type: "category", role: "category" }, { column: 0, label: "", type: "number", role: "numeric" },
    { column: 7, label: "", type: "string", role: "text" }, { column: 8, label: "", type: "string", role: "text" },
    { column: 9, label: "", type: "category", role: "category" }, { column: 2, label: "", type: "category", role: "category" },
  ],
  edges: [
    { aColumn: 4, bColumn: 0, aLabel: "", bLabel: "", method: "eta2", effect: 0.25, n: 1000 },
    { aColumn: 7, bColumn: 0, aLabel: "", bLabel: "", method: "eta2", effect: 0.7, n: 1000 },
    { aColumn: 8, bColumn: 4, aLabel: "", bLabel: "", method: "cramersV", effect: 0.9, n: 1000 },
    { aColumn: 9, bColumn: 0, aLabel: "", bLabel: "", method: "eta2", effect: 0.3, n: 1000 },
    { aColumn: 2, bColumn: 3, aLabel: "", bLabel: "", method: "cramersV", effect: 1, n: 1000 },
  ],
} as unknown as ColumnNetworkMessage;

const { nodes, links } = buildLinks({ metas, rowCount: 1000, corr, deps, net, scores: ["Rating"] });
const find = (a: number, b: number) => links.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));

test("each kind of relationship becomes its own kind of link, in plain words", () => {
  assert.equal(find(0, 1)?.kind, "same");
  assert.equal(find(2, 3)?.kind, "rollup", "a lookup rule beats the weaker category link for the same pair");
  assert.equal(find(2, 3)?.a, 2, "the region rolls up into the summary");
  assert.equal(find(4, 5)?.kind, "code", "a name and the same name plus Code read as a code and its name");
  assert.equal(find(4, 6)?.kind, "rule");
  assert.match(find(4, 6)!.text, /decides Published Airline on 98\.8% of rows; 12 rows break the rule\. For example, SkyWest goes with Alaska, Delta\./);
  assert.equal(find(4, 0)?.kind, "drives");
  assert.match(find(4, 0)!.text, /explains 25% of the variation in Weight LBS/);
});

test("numbers move together from the correlation map, the copy and weak pairs left out", () => {
  const moves = links.filter((l) => l.kind === "moves");
  assert.ok(find(0, 10)?.kind === "moves" && find(0, 10)!.sign === 1);
  assert.equal(find(1, 10), undefined, "the second of a same-number pair adds nothing");
  assert.equal(find(10, 9)?.sign, -1, "a score moves with numbers");
  assert.equal(moves.some((l) => l.a === 9 && l.b === 0 || l.a === 0 && l.b === 9), false, "0.1 is too weak to draw");
});

test("bookkeeping, free text and scores-as-categories are left out", () => {
  assert.equal(links.some((l) => l.a === 7 || l.b === 7), false, "data_as_of is a load stamp");
  assert.equal(links.some((l) => l.a === 8 || l.b === 8), false, "free text, almost every value different");
  assert.equal(links.some((l) => l.kind === "drives" && l.a === 9), false, "a rating is a number here, not a category driving one");
  assert.deepEqual(nodes.map((n) => n.column).sort((p, q) => p - q), [0, 1, 2, 3, 4, 5, 6, 9, 10]);
});

test("a code and its name are told apart from other name pairs", () => {
  assert.equal(namesCodeAndName("Operating Airline", "Operating Airline IATA Code"), true);
  assert.equal(namesCodeAndName("Country", "Country ISO"), true);
  assert.equal(namesCodeAndName("GEO Region", "GEO Summary"), false);
  assert.equal(namesCodeAndName("Store", "Store Manager"), false);
});
