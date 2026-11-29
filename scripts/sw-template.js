/*
 * TurboFuzz offline service worker. scripts/offline-sw.ts copies this into the build as /sw.js and fills in
 * VERSION, FILES and BYTES. It saves every file of the build on this device, so the whole app (the map's
 * detailed world, the Excel reader, every worker) opens and works with no internet.
 *
 * Its own Content-Security-Policy (public/_headers) allows fetches to this site only: it can save the app's
 * files and nothing else. The page itself still may not fetch anything.
 *
 * Pages: network first, so a new deploy shows as soon as you are online; the saved copy when offline.
 * Files: content-hashed, so a saved copy is always right; looked up in every saved version, so a page from a
 * newer deploy finds its files in the newer version's cache while that version waits to take over.
 * A new version installs beside the old one and takes over once every tab of the old one is closed.
 */
const VERSION = "__VERSION__";
const FILES = __FILES__;
const BYTES = __BYTES__;
const CACHE = `turbofuzz-${VERSION}`;
const COMPLETE = "/__offline-complete";
const PAGE_WAIT_MS = 4000;

async function tell(message) {
  const windows = await self.clients.matchAll({ includeUncontrolled: true, type: "window" });
  for (const client of windows) client.postMessage({ type: "turbofuzz-offline", version: VERSION, ...message });
}

async function precache() {
  const cache = await caches.open(CACHE);
  const queue = [...FILES];
  let done = 0;
  async function saveNext() {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      // A hashed file saved by an earlier version is the same bytes: copied, not downloaded again.
      const earlier = path.startsWith("/assets/") ? await caches.match(path, { ignoreVary: true }) : undefined;
      if (earlier !== undefined) await cache.put(path, earlier);
      else {
        const response = await fetch(path, { cache: "no-cache" });
        if (!response.ok) throw new Error(`${path} answered ${response.status}`);
        await cache.put(path, response);
      }
      done++;
      void tell({ state: "saving", done, total: FILES.length });
    }
  }
  // Four at a time: steady progress, and the page keeps the connection for anything it asks for meanwhile.
  await Promise.all([saveNext(), saveNext(), saveNext(), saveNext()]);
  await cache.put(COMPLETE, new Response(JSON.stringify({ version: VERSION, bytes: BYTES, files: FILES.length })));
  await tell({ state: "ready", bytes: BYTES });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    precache().catch(async (error) => {
      await caches.delete(CACHE);
      await tell({ state: "failed", why: String(error?.message ?? error) });
      throw error;
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith("turbofuzz-") && key !== CACHE) await caches.delete(key);
      // The first install takes the open page at once, so what it loads next comes from the saved copy.
      await self.clients.claim();
    })(),
  );
});

async function page(request) {
  const saved = await caches.match("/", { ignoreVary: true });
  const network = fetch(request);
  if (saved === undefined) return network;
  // A connection that hangs (a captive portal, a train) falls back to the saved page after a few seconds.
  const late = new Promise((resolve) => setTimeout(() => resolve(saved), PAGE_WAIT_MS));
  return Promise.race([network.catch(() => saved), late]);
}

async function file(request) {
  // Module scripts ask with an Origin header and the server may answer "Vary: Origin" or "Accept-Encoding"; the
  // saved copy was fetched without one. The file names carry their content hash, so the copy is right regardless.
  const saved = await caches.match(request, { ignoreVary: true });
  return saved ?? fetch(request);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(request.mode === "navigate" ? page(request) : file(request));
});
