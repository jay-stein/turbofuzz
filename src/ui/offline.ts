/**
 * Saving the app on this device so it works with no internet (the service worker is scripts/sw-template.js).
 * It starts once the page has loaded and gone quiet, so saving never competes with opening the app, and the
 * Version card says where it stands: saving, saved, or why it could not be.
 */

export type OfflineState =
  | { state: "off"; why: string }
  | { state: "saving"; done: number; total: number }
  | { state: "ready"; bytes: number }
  | { state: "failed"; why: string };

let current: OfflineState = { state: "off", why: "a development build is not saved" };
const listeners = new Set<(state: OfflineState) => void>();

function set(next: OfflineState): void {
  current = next;
  for (const listener of listeners) listener(next);
}

/** Calls back now and on every change; returns the way to stop. */
export function onOfflineChange(listener: (state: OfflineState) => void): () => void {
  listeners.add(listener);
  listener(current);
  return () => listeners.delete(listener);
}

/** "5.5 MB" */
function megabytes(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** One line for the Version card. */
export function offlineText(state: OfflineState): string {
  switch (state.state) {
    case "ready":
      return `Saved on this device (${megabytes(state.bytes)}): works with no internet.`;
    case "saving":
      return `Saving for use with no internet… ${state.done} of ${state.total} files`;
    case "failed":
      return `Could not save for use with no internet (${state.why}). It still works while online.`;
    case "off":
      return `Not saved for use with no internet: ${state.why}.`;
  }
}

/** A finished save leaves a note in its cache: the app is ready offline. */
async function savedState(): Promise<OfflineState | null> {
  if (typeof caches === "undefined") return null;
  for (const key of await caches.keys()) {
    if (!key.startsWith("turbofuzz-")) continue;
    const note = await (await caches.open(key)).match("/__offline-complete");
    if (note === undefined) continue;
    const { bytes } = (await note.json()) as { bytes: number };
    return { state: "ready", bytes };
  }
  return null;
}

export function startOffline(): void {
  if (!("serviceWorker" in navigator)) {
    set({ state: "off", why: "this browser cannot save web apps (a private window often cannot)" });
    return;
  }
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
    const data = event.data as { type?: string; state?: string; done?: number; total?: number; bytes?: number; why?: string } | null;
    if (data?.type !== "turbofuzz-offline") return;
    // An older saved copy keeps the app working while a newer one saves: progress is not shown over it.
    if (data.state === "saving" && current.state !== "ready") set({ state: "saving", done: data.done ?? 0, total: data.total ?? 0 });
    else if (data.state === "ready") set({ state: "ready", bytes: data.bytes ?? 0 });
    else if (data.state === "failed" && current.state !== "ready") set({ state: "failed", why: data.why ?? "unknown error" });
  });
  set({ state: "saving", done: 0, total: 0 });
  const begin = (): void => {
    void savedState()
      .then((saved) => {
        if (saved !== null) set(saved);
        return navigator.serviceWorker.register("/sw.js");
      })
      .catch((error: unknown) => {
        if (current.state !== "ready") set({ state: "failed", why: error instanceof Error ? error.message : String(error) });
      });
  };
  const whenQuiet = (): void => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(begin, { timeout: 4000 });
    else window.setTimeout(begin, 1500);
  };
  if (document.readyState === "complete") whenQuiet();
  else window.addEventListener("load", whenQuiet, { once: true });
}
