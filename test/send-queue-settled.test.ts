import { test } from "node:test";
import assert from "node:assert/strict";
import { SendQueue } from "../src/ui/send-queue.js";

const tick = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test("settled waits for a change still in flight, so an export made now includes it", async () => {
  const queue = new SendQueue(() => 1);
  const applied: string[] = [];
  queue.latest(async () => {
    await tick(30);
    applied.push("blank -999");
  });
  await queue.settled();
  assert.deepEqual(applied, ["blank -999"]);
  // Idle: resolves at once.
  await queue.settled();
});

test("busy is reported once when work starts and once when the queue empties", async () => {
  const seen: boolean[] = [];
  const queue = new SendQueue(() => 1, () => undefined, (busy) => seen.push(busy));
  void queue.inOrder(() => tick(10));
  void queue.inOrder(() => tick(10));
  await queue.settled();
  assert.equal(seen[0], true);
  assert.equal(seen[seen.length - 1], false);
  assert.equal(seen.filter((busy) => !busy).length, 1, "idle is said once, after the last send");
});
