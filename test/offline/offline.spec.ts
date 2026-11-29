import { test, expect } from "@playwright/test";

const CSV = ["site,lat,lon,visits", ...Array.from({ length: 40 }, (_, i) => `s${i},${40 + (i % 8)},${-5 + (i % 10)},${i}`)].join("\n");

test("once saved, the whole app opens and works with the network cut", async ({ page, context }) => {
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /Content.Security.Policy|Refused/i.test(message.text())) blocked.push(message.text());
  });
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto("/");
  const line = page.getByTestId("offline-line");
  await expect(line).toHaveAttribute("data-state", "ready");
  await expect(line).toHaveText(/^Saved on this device \(\d+\.\d MB\): works with no internet\.$/);

  // Every file of the build is in the saved copy, the lazily loaded ones too.
  const saved = await page.evaluate(async () => {
    const key = (await caches.keys()).find((name) => name.startsWith("turbofuzz-"));
    const cache = await caches.open(key ?? "");
    return (await cache.keys()).map((request) => new URL(request.url).pathname);
  });
  for (const part of ["/", "world-50m", "world-110m", "xlsx", "search.worker", "world-cities"]) {
    expect(saved.some((path) => (part === "/" ? path === "/" : path.includes(part))), part).toBe(true);
  }

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("version-line")).toBeVisible();
  await expect(line).toHaveAttribute("data-state", "ready");

  // A file opens and the map draws, with no network.
  await page.locator('input[type="file"]').first().setInputFiles({ name: "sites.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
  await page.locator(".nav-row").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".view-tabs button", { hasText: "Map" }).click();
  await expect(page.locator(".map-page canvas.chart-canvas")).toBeVisible();

  // Parts the app loads only when asked for (the detailed world, the Excel reader) load from the saved copy.
  const lazy = saved.filter((path) => /world-50m|xlsx/.test(path));
  expect(lazy.length).toBeGreaterThanOrEqual(2);
  const loaded = await page.evaluate(async (urls) => {
    const results = await Promise.allSettled(urls.map((url) => import(/* @vite-ignore */ url)));
    return results.map((result) => result.status);
  }, lazy);
  expect(loaded).toEqual(lazy.map(() => "fulfilled"));
  expect(blocked).toEqual([]);
});
