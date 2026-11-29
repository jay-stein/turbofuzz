import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { precacheList, swSource, SW_CSP } from "../scripts/offline-sw.js";
import { offlineText } from "../src/ui/offline.js";

test("every build file is saved, the page as /, host files and source maps left out", () => {
  const list = precacheList(["index.html", "assets/index-abc.js", "assets/world-50m-x.js", "favicon.svg", "_headers", "sw.js", "assets/index-abc.js.map"]);
  assert.deepEqual(list, ["/", "/assets/index-abc.js", "/assets/world-50m-x.js", "/favicon.svg"]);
});

test("the worker gets the list, the size and the version written in, and nothing is left to fill", () => {
  const template = readFileSync(new URL("../scripts/sw-template.js", import.meta.url), "utf8");
  const source = swSource(template, ["/", "/assets/a.js"], "abc123", 5_500_000);
  assert.match(source, /const VERSION = "abc123";/);
  assert.match(source, /const FILES = \["\/","\/assets\/a.js"\];/);
  assert.match(source, /const BYTES = 5500000;/);
  assert.doesNotMatch(source, /__[A-Z]+__/);
  assert.doesNotThrow(() => new Function(source), "the filled worker parses");
});

test("the worker's own policy on Cloudflare matches the one preview serves", () => {
  const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const block = /\/sw\.js\n((?:  .*\n)+)/.exec(headers)?.[1] ?? "";
  assert.match(block, /! Content-Security-Policy/);
  assert.ok(block.includes(`Content-Security-Policy: ${SW_CSP}`), block);
  // The page itself still may not fetch anything.
  assert.match(headers, /\/\*\n  Content-Security-Policy: [^\n]*connect-src 'none'/);
});

test("the Version card says where saving stands", () => {
  assert.equal(offlineText({ state: "ready", bytes: 5_512_000 }), "Saved on this device (5.5 MB): works with no internet.");
  assert.equal(offlineText({ state: "saving", done: 12, total: 40 }), "Saving for use with no internet… 12 of 40 files");
  assert.match(offlineText({ state: "failed", why: "quota" }), /^Could not save .*quota.*still works while online/);
});
