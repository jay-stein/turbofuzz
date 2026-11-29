import { decodeCities, findCity, searchCities } from "../src/data/cities.js";
import { CITY_COORDS, CITY_NAMES } from "../src/data/reference/world-cities.js";
import { parseMarkers } from "../src/data/map-markers.js";
import { measure, ms } from "./bench-utils.js";
import { foldCategories, groupPlaces, MAP_COLOR_TOP } from "../src/data/chart-series.js";

// Latency budgets for the Map page's own work (the map card has its own benches):
//   decode:  first use of the city layer or search, once per session
//   search:  one keystroke in "Find a city"
//   paste:   100 pasted rows of city names, looked up and read as markers
//   placesByText: a 1M-row map's places coloured by a text column, in the worker
const BUDGETS = { decode: 40, search: 4, paste: 15, placesByText: 400 };

let failed = false;
const check = (label: string, p95: number, budget: number): void => {
  const over = p95 > budget;
  if (over) failed = true;
  console.log(`${over ? "OVER" : "ok  "} ${label.padEnd(44)} p95 ${ms(p95).padStart(7)} ms  budget ${budget} ms`);
};

check("cities: decode 7k names", measure(() => decodeCities(CITY_NAMES, CITY_COORDS), { iterations: 8, warmup: 1 }).p95, BUDGETS.decode);
const cities = decodeCities(CITY_NAMES, CITY_COORDS);
const queries = ["l", "lo", "lon", "lond", "sa", "san", "port", "zzz"];
let q = 0;
check("cities: search one keystroke", measure(() => searchCities(cities, queries[q++ % queries.length]!, 8), { iterations: 40, warmup: 4 }).p95, BUDGETS.search);
const names = ["city", ...cities.names.slice(500, 600)].join("\n");
check("markers: paste 100 city names", measure(() => parseMarkers(names, { symbol: "pin", color: "#dc2626" }, 100, [], (n) => findCity(cities, n)), { iterations: 10, warmup: 1 }).p95, BUDGETS.paste);

// Colour by a text column on one dot per place: fold the column to its top values, then count each value at each place.
// 1M rows, 40 values (so Other is used), 20k places; the worker does both on every refetch.
{
  const rows = 1_000_000;
  const raw: string[] = [], x = new Float64Array(rows), y = new Float64Array(rows);
  for (let i = 0; i < rows; i++) {
    raw.push(`species${(i * 7919) % 40}`);
    x[i] = -2 + ((i * 104729) % 20_000) * 0.0005;
    y[i] = 50 + ((i * 104729) % 20_000) * 0.0003;
  }
  const ids = Uint32Array.from({ length: rows }, (_, i) => i);
  const empty = (value: string): boolean => value === "";
  check("places: colour 1M rows by a text column", measure(() => {
    const folded = foldCategories(raw, empty, MAP_COLOR_TOP);
    groupPlaces(x, y, ids, null, "count", 20_000, undefined, { color: folded.codes });
  }, { iterations: 5, warmup: 1 }).p95, BUDGETS.placesByText);
}

if (failed) {
  console.error("Map latency gate failed.");
  process.exitCode = 1;
}
