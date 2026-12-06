import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

interface WorkerMessage {
  type: string;
  requestId: number;
  [key: string]: unknown;
}

test("the worker loads a pandas-written Parquet file: columns, rows and no ragged rows", async () => {
  const responses: WorkerMessage[] = [];
  const box: { onmessage: ((event: { data: WorkerMessage }) => void) | null } = { onmessage: null };
  // Built on the real globals: the parquet reader is imported lazily and looks up typed arrays on self.
  const self = Object.create(globalThis) as Record<string, unknown>;
  Object.defineProperty(self, "onmessage", {
    set: (handler: (event: { data: WorkerMessage }) => void) => {
      box.onmessage = handler;
    },
    get: () => box.onmessage,
  });
  self.postMessage = (message: WorkerMessage): void => {
    responses.push(message);
  };
  (globalThis as Record<string, unknown>).self = self;
  await import("../src/worker/search.worker.js");
  const bytes = readFileSync(new URL("./fixtures/orders_small.parquet", import.meta.url));
  assert.ok(box.onmessage !== null);
  box.onmessage({
    data: {
      type: "load",
      requestId: 1,
      name: "orders_small.parquet",
      delimiter: "auto",
      hasHeaders: true,
      buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    },
  });
  const settled = (): WorkerMessage | undefined => responses.find((r) => r.requestId === 1 && (r.type === "loaded" || r.type === "error"));
  for (let waited = 0; waited < 5000 && settled() === undefined; waited += 10) await new Promise((resolve) => setTimeout(resolve, 10));
  const reply = settled() as unknown as { type: string; message?: string; headers: string[]; rowCount: number; ragged: { paddedRows: number } };
  assert.equal(reply.type, "loaded", reply.message ?? "no reply");
  assert.deepEqual(reply.headers, ["order_id", "amount", "region"]);
  assert.equal(reply.rowCount, 3);
  assert.equal(reply.ragged.paddedRows, 0);

  // A big file defers its metrics; the reply must say so, or the page never finalises duplicates and outliers.
  box.onmessage({
    data: {
      type: "load",
      requestId: 2,
      name: "orders_small.parquet",
      delimiter: "auto",
      hasHeaders: true,
      deferStats: true,
      buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    },
  });
  const deferred = (): WorkerMessage | undefined => responses.find((r) => r.requestId === 2 && (r.type === "loaded" || r.type === "error"));
  for (let waited = 0; waited < 5000 && deferred() === undefined; waited += 10) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal((deferred() as unknown as { statsPending?: boolean }).statsPending, true);
});
