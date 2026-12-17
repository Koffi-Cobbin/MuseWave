import { defineConfig } from "@playwright/test";

const PORT = 5000;
const BASE_URL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;

/**
 * Analytics verification suite.
 *
 * Runs against the Vite dev server with a throwaway measurement ID and
 * VITE_GA_ALLOW_DEV=1 so the consent-gated client actually loads. Point
 * E2E_BASE_URL at a staging deployment to run the same specs there.
 *
 * Note: `channel: "chromium"` uses the full Chrome for Testing build instead
 * of the separate headless shell.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: BASE_URL,
    channel: "chromium",
    locale: "en-US",
    trace: "retain-on-failure",
    video: "off",
    screenshot: "only-on-failure",
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run dev:client",
        url: BASE_URL,
        reuseExistingServer: true,
        timeout: 180_000,
        env: {
          ...process.env,
          VITE_GA_MEASUREMENT_ID: process.env.E2E_GA_ID ?? "G-TEST000001",
          VITE_GTM_CONTAINER_ID: process.env.E2E_GTM_ID ?? "GTM-TEST0001",
          VITE_GA_ALLOW_DEV: "1",
          VITE_GA_DEBUG: "1",
        } as Record<string, string>,
      },
});
