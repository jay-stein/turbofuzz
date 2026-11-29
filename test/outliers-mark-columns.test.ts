import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { markColumns } from "../src/ui/outliers-point-tip.js";

const window = new Window();
(globalThis as Record<string, unknown>).document = window.document;

const render = (parts: (string | HTMLElement)[]): string =>
  parts.map((part) => (typeof part === "string" ? part : `[${part.textContent ?? ""}]`)).join("");

test("every whole-word mention of a column is marked, the longest name first", () => {
  const parts = markColumns("Likely: unit price 9,000 is far above the typical 120 · price and qty", ["price", "unit price", "qty"]);
  assert.equal(render(parts), "Likely: [unit price] 9,000 is far above the typical 120 · [price] and [qty]");
  const marked = parts.filter((part): part is HTMLElement => typeof part !== "string");
  assert.ok(marked.every((part) => part.tagName === "STRONG" && part.className === "outliers-col"));
});

test("a name inside a longer word is left alone, and text with no column stays one string", () => {
  assert.equal(render(markColumns("prices and qtys", ["price", "qty"])), "prices and qtys");
  assert.deepEqual(markColumns("No reason", ["price"]), ["No reason"]);
  assert.deepEqual(markColumns("anything", ["", "  "]), ["anything"]);
});
