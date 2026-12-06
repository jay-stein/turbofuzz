import { test } from "node:test";
import assert from "node:assert/strict";

interface WorkerMessage {
  type: string;
  requestId: number;
  [key: string]: unknown;
}

test("the worker reads a look-up table, suggests the key, profiles it and builds the join step", async () => {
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
  assert.equal((await reply(1)).type, "loaded");

  send({ type: "joinLoad", requestId: 2, name: "customers.csv", delimiter: "auto", hasHeaders: true, buffer: csv("customer_id,segment\nC-1,Enterprise\nC-2,SMB\nC-3,Mid\n") });
  const tables = (await reply(2)) as unknown as { type: string; message?: string; lookup: { rows: number }; suggestions: { main: number; lookup: number }[] };
  assert.equal(tables.type, "joinTables", tables.message ?? "no message");
  assert.equal(tables.lookup.rows, 3);
  assert.deepEqual(tables.suggestions[0] && [tables.suggestions[0].main, tables.suggestions[0].lookup], [1, 0]);

  send({ type: "joinProfile", requestId: 3, mainKey: 1, lookupKey: 0 });
  const profile = (await reply(3)) as unknown as { profile: { rows: number; missing: { key: string }[] } };
  assert.equal(profile.profile.rows, 4);
  assert.deepEqual(profile.profile.missing.map((m) => m.key), ["C-9"]);

  send({ type: "joinBuild", requestId: 4, mainKey: 1, lookupKey: 0, columns: [1], settings: { mode: "normal", caseSensitive: false, strictness: 1 }, keepUnmatched: true });
  const built = (await reply(4)) as unknown as { op: { kind: string; source: { name: string; key: string }; table: { columns: { name: string }[] } } };
  assert.equal(built.op.kind, "lookup");
  assert.deepEqual(built.op.source, { name: "customers.csv", key: "customer_id" });
  assert.deepEqual(built.op.table.columns.map((c) => c.name), ["segment"]);
});
