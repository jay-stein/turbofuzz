import { test } from "node:test";
import assert from "node:assert/strict";

interface WorkerMessage {
  type: string;
  requestId: number;
  [key: string]: unknown;
}

test("a rule's master list: the worker picks its column, hands over its values and profiles the fix", async () => {
  const responses: WorkerMessage[] = [];
  const box: { onmessage: ((event: { data: WorkerMessage }) => void) | null } = { onmessage: null };
  const self = Object.create(globalThis) as Record<string, unknown>;
  Object.defineProperty(self, "onmessage", { set: (h: (event: { data: WorkerMessage }) => void) => { box.onmessage = h; }, get: () => box.onmessage });
  self.postMessage = (message: WorkerMessage): void => { responses.push(message); };
  (globalThis as Record<string, unknown>).self = self;
  await import("../src/worker/search.worker.js");
  const send = (data: Record<string, unknown>): void => box.onmessage!({ data: data as WorkerMessage });
  const reply = async (requestId: number): Promise<WorkerMessage> => {
    for (let waited = 0; waited < 5000; waited += 10) {
      const found = responses.find((r) => r.requestId === requestId && r.type !== "progress" && r.type !== "loadProgress");
      if (found !== undefined) return found;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`no reply to ${requestId}`);
  };
  const csv = (text: string): ArrayBuffer => new TextEncoder().encode(text).buffer as ArrayBuffer;

  send({ type: "load", requestId: 1, name: "orders.csv", delimiter: "auto", hasHeaders: true, buffer: csv("order_id,cust,revenue\nO1,C-1,10\nO2,c-2 ,20\nO3,C-9,30\nO4,C-1,40\n") });
  send({ type: "load", requestId: 1, name: "expenses.csv", delimiter: "auto", hasHeaders: true, buffer: csv("id,cost_centre\n1,CC-1000\n2,cc-2210\n3,cc-2210\n4,CC3150\n5,CC-9999\n6,\n") });
  assert.equal((await reply(1)).type, "loaded");

  // The master list's file: the codes are in the second column, with a blank, a repeat and a padded value.
  send({ type: "joinLoad", requestId: 2, name: "centres.csv", delimiter: "auto", hasHeaders: true, buffer: csv("name,code\nOps,CC-1000\nSales,CC-2210\nIT, CC-3150\nIT2,CC-3150\nNone,\n") });
  assert.equal((await reply(2)).type, "joinTables");

  send({ type: "listColumns", requestId: 3, column: "cost_centre" });
  const columns = (await reply(3)) as unknown as { source: string; best: number; columns: { name: string; share: number }[] };
  assert.equal(columns.source, "centres.csv");
  assert.deepEqual(columns.columns.map((c) => c.name), ["name", "code"]);
  assert.equal(columns.best, 1, "the column holding the rule column's values is picked");

  send({ type: "listValues", requestId: 4, column: 1 });
  const values = (await reply(4)) as unknown as { values: string[]; blanks: number; trimmed: number; repeats: number };
  assert.deepEqual(values.values, ["CC-1000", "CC-2210", "CC-3150"]);
  assert.deepEqual([values.blanks, values.trimmed, values.repeats], [1, 1, 1]);

  send({ type: "listFix", requestId: 5, column: "cost_centre", values: values.values });
  const fix = (await reply(5)) as unknown as { profile: { failRows: number; entries: { value: string; ci: { to: string; level: number } }[] } };
  assert.equal(fix.profile.failRows, 4);
  assert.deepEqual(fix.profile.entries.map((e) => [e.value, e.ci.to, e.ci.level]), [["cc-2210", "CC-2210", 0], ["CC-9999", "", 5], ["CC3150", "CC-3150", 2]]);

  send({ type: "listFix", requestId: 6, column: "gone", values: values.values });
  assert.equal((await reply(6)).type, "error");
});
