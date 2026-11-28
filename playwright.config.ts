import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173";

export default defineConfig({
  testDir: "./test/e2e",
  timeout: 30_000,
  // Few workers on purpose: with many, a busy machine makes timing-sensitive specs fail for no reason
  // and a red run stops meaning a real break.
  workers: process.env.CI ? 2 : 3,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Specs read chart pixels the moment a chart has drawn; the charts' grow-in must not be mid-reveal.
    // A spec that tests motion asks for it with page.emulateMedia({ reducedMotion: "no-preference" }).
    reducedMotion: "reduce",
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: "npm run dev -- --host 127.0.0.1 --port 4173 --strictPort",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
