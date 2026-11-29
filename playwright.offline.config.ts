import { defineConfig, devices } from "@playwright/test";

/**
 * The offline check runs on the built app (a service worker only runs there), served by `vite preview` with the
 * deployed headers, the page's no-fetch policy and the worker's own one included.   npm run test:offline
 */
const baseURL = "http://127.0.0.1:4175";

export default defineConfig({
  testDir: "./test/offline",
  timeout: 90_000,
  workers: 1,
  expect: { timeout: 30_000 },
  use: { baseURL, trace: "retain-on-failure", reducedMotion: "reduce" },
  webServer: {
    command: "npm run build && npx vite preview --host 127.0.0.1 --port 4175 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 300_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
