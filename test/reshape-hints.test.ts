import { test } from "node:test";
import assert from "node:assert/strict";
import { keyValueColumns, listDelimiter, wideColumns } from "../src/data/reshape-hints.js";

const cols = (names: string[], numeric = true) => names.map((name) => ({ name, numeric }));

test("wide: one measure over years, months, quarters or a count is found", () => {
  assert.deepEqual(wideColumns([{ name: "site", numeric: false }, ...cols(["kwh_2019", "kwh_2020", "kwh_2021"]), { name: "cost", numeric: true }]), { columns: [1, 2, 3], stem: "kwh" });
  assert.deepEqual(wideColumns([{ name: "region", numeric: false }, ...cols(["Jan", "Feb", "March", "Apr"])])?.columns, [1, 2, 3, 4]);
  assert.deepEqual(wideColumns(cols(["Sales Q1", "sales Q2", "SALES Q3", "Sales Q4"])), { columns: [0, 1, 2, 3], stem: "Sales" });
  assert.deepEqual(wideColumns(cols(["2019", "2020", "2021"]))?.columns, [0, 1, 2]);
  assert.deepEqual(wideColumns(cols(["2019_kwh", "2020_kwh", "2021_kwh"]))?.stem, "kwh");
  assert.deepEqual(wideColumns(cols(["kwh2019", "kwh2020", "kwh2021"]))?.stem, "kwh");
  assert.deepEqual(wideColumns(cols(["visits_wk1", "visits_wk2", "visits_wk3"]))?.stem, "visits");
  // The largest set wins.
  assert.deepEqual(wideColumns(cols(["a_2019", "a_2020", "a_2021", "b_2019", "b_2020", "b_2021", "b_2022"]))?.stem, "b");
});

test("wide: not for two columns, numbered generic names, or a mix of numbers and text", () => {
  assert.equal(wideColumns(cols(["kwh_2019", "kwh_2020"])), null);
  assert.equal(wideColumns(cols(["col_0", "col_1", "col_2", "col_3"])), null);
  assert.equal(wideColumns(cols(["Unnamed: 1", "Unnamed: 2", "Unnamed: 3"])), null);
  assert.equal(wideColumns(cols(["1", "2", "3"])), null);
  assert.equal(wideColumns(cols(["name", "age", "town", "cost"])), null);
  assert.equal(wideColumns([{ name: "x_2019", numeric: true }, { name: "x_2020", numeric: false }, { name: "x_2021", numeric: true }]), null);
});

test("lists: cells holding several values, by their delimiter", () => {
  const sports = ["soccer;tennis", "golf", "tennis;golf;swim", "soccer;swim", "golf;tennis", "swim"];
  assert.deepEqual(listDelimiter(sports), { delimiter: ";", share: 4 / 6 });
  assert.equal(listDelimiter(["a|b", "c|d|e", "f", "g|h", "i|j"])?.delimiter, "|");
  assert.equal(listDelimiter(["red, green, blue", "red, blue", "green", "blue, red, green", "red, green"])?.delimiter, ",");
});

test("lists: not places, prose, money or single values", () => {
  assert.equal(listDelimiter(["Perth, WA", "Sydney, NSW", "Darwin, NT", "Hobart, TAS", "Perth, WA"]), null);
  assert.equal(listDelimiter(["We went to the shop, then home again.", "It was late, so we left after the show ended.", "No.", "Fine, thanks for asking about it today.", "Yes, it was very good indeed overall."]), null);
  assert.equal(listDelimiter(["1,234", "$2,500.00", "3,000", "12", "4,100"]), null);
  assert.equal(listDelimiter(["Perth", "Joondalup", "Perth", "Fremantle", "Perth"]), null);
  assert.equal(listDelimiter(["a;b", "c;d"]), null, "too few to tell");
});

test("key/value: a key column of repeated names beside a value column", () => {
  const columns = [
    { name: "site", numeric: false, distinct: 10 },
    { name: "metric", numeric: false, distinct: 3 },
    { name: "value", numeric: true, distinct: 25 },
  ];
  assert.deepEqual(keyValueColumns(columns, 30), { key: 1, value: 2, distinct: 3 });
  // A key with about as many values as rows is an id.
  assert.equal(keyValueColumns([{ name: "key", numeric: false, distinct: 40 }, { name: "value", numeric: true, distinct: 40 }], 40), null);
  assert.equal(keyValueColumns([{ name: "site", numeric: false, distinct: 3 }, { name: "cost", numeric: true, distinct: 9 }], 30), null);
});
