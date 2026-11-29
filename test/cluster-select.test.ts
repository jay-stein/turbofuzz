import { test } from "node:test";
import assert from "node:assert/strict";
import { mulberry32, pickK } from "../src/data/cluster.js";
import { selectClusterColumns } from "../src/data/cluster-select.js";

/** Three groups on a, b, c; `a_copy` follows a; four noise columns; and three columns that cannot help. */
function table(n = 3000): { raw: Float64Array[]; names: string[] } {
  const rng = mulberry32(5);
  const gauss = (): number => Math.sqrt(-2 * Math.log(rng() || 1e-12)) * Math.cos(2 * Math.PI * rng());
  const names = ["a", "b", "noise1", "a_copy", "c", "noise2", "steady", "half_empty", "flag", "noise3", "noise4"];
  const raw = names.map(() => new Float64Array(n));
  const centres = [
    [0, 0, 0],
    [6, 1, 5],
    [1, 6, -4],
  ];
  for (let i = 0; i < n; i++) {
    const g = i % 3;
    const set = (name: string, v: number): void => void (raw[names.indexOf(name)][i] = v);
    set("a", centres[g][0] + gauss());
    set("b", centres[g][1] + gauss());
    set("c", centres[g][2] + gauss());
    set("a_copy", raw[0][i] * 1.2 + 3 + gauss() * 0.15);
    for (const noise of ["noise1", "noise2", "noise3", "noise4"]) set(noise, gauss() * 2);
    set("steady", i % 50 === 0 ? 2 : 1);
    set("half_empty", i % 2 === 0 ? NaN : gauss());
    set("flag", i % 4 === 0 ? 1 : 0);
  }
  return { raw, names };
}

test("keeps the columns that separate groups, and says why each other column is out", () => {
  const { raw, names } = table();
  const ids = Uint32Array.from({ length: raw[0].length }, (_, i) => i);
  const stages = new Set<string>();
  const pick = selectClusterColumns(raw, names, ids, { seed: 1, onStage: (stage) => stages.add(stage) });
  const verdict = (name: string): string => pick.choices[names.indexOf(name)].verdict;
  assert.deepEqual(pick.chosen.map((j) => names[j]).sort(), ["a", "b", "c"]);
  assert.equal(verdict("a_copy"), "duplicate");
  assert.equal(pick.choices[names.indexOf("a_copy")].representedBy, names.indexOf("a"));
  for (const noise of ["noise1", "noise2", "noise3", "noise4"]) assert.equal(verdict(noise), "noSeparation", noise);
  assert.equal(verdict("steady"), "constant");
  assert.equal(verdict("half_empty"), "missing");
  assert.equal(verdict("flag"), "flag");
  assert.equal(pick.k, 3);
  assert.equal(pick.guardKept, false);
  assert.ok(pick.gap > 0.3, `the groups clear shuffled copies by a gap of ${pick.gap}`);
  assert.deepEqual([...stages], ["screen", "duplicates", "weights"]);
  // The same table gives the same pick.
  assert.deepEqual(selectClusterColumns(raw, names, ids, { seed: 1 }).chosen, pick.chosen);
});

test("pure noise: the guard does not let sparse k-means pretend a few columns hold groups", () => {
  for (const seed of [9, 10, 11]) {
    const rng = mulberry32(seed);
    const gauss = (): number => Math.sqrt(-2 * Math.log(rng() || 1e-12)) * Math.cos(2 * Math.PI * rng());
    for (const shape of ["uniform", "normal"]) {
      const raw = Array.from({ length: 6 }, () => Float64Array.from({ length: 2000 }, () => (shape === "uniform" ? rng() * 10 : gauss())));
      const pick = selectClusterColumns(raw, ["p", "q", "r", "s", "t", "u"], Uint32Array.from({ length: 2000 }, (_, i) => i), { seed: 1 });
      assert.equal(pick.guardKept, true, `${shape} noise, seed ${seed}: no real groups (gap ${pick.gap})`);
      assert.equal(pick.chosen.length, 6, "every column is kept");
    }
  }
});

test("pickK takes the largest k that ties the best silhouette", () => {
  assert.equal(pickK([{ k: 2, silhouette: 0.61 }, { k: 3, silhouette: 0.6 }, { k: 4, silhouette: 0.5 }]), 3);
  assert.equal(pickK([{ k: 2, silhouette: 0.3 }, { k: 5, silhouette: 0.55 }, { k: 6, silhouette: 0.2 }]), 5);
  assert.equal(pickK([{ k: 2, silhouette: NaN }]), null);
});
