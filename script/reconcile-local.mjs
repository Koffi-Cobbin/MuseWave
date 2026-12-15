/**
 * Local GA4 <-> Django reconciliation run.
 *
 * This script is intentionally local-only: it points the Vite dev server at
 * http://127.0.0.1:8000 and uses the real GA4 measurement ID with
 * VITE_GA_ALLOW_DEV=1. It creates two accounts through the actual signup UI,
 * plays the supplied Cloudinary track for >30s, and records the client-side
 * GA4 dispatch/debug evidence plus the backend API calls.
 *
 * It does not assert receipt in GA4 or BigQuery; that requires the Admin API
 * and the BigQuery export to be enabled.
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const BASE_URL = process.env.E2E_BASE_URL || "http://127.0.0.1:5000";
const API_URL = process.env.E2E_API_URL || "http://127.0.0.1:8000";
const TRACK_ID = process.env.E2E_TRACK_ID || "3133fcb6-06aa-460e-843d-199b640ec308";
const OTHER_TRACK_ID = process.env.E2E_OTHER_TRACK_ID || "56b60f9c-f339-4a53-8005-b5bceb0ea8f2";
const PASSWORD = "MuseWaveTest!2026";
const OUTPUT = resolve("reconciliation-local.json");

const ACCOUNTS = [
  { label: "A", displayName: "GA Test A", email: "ga.test.a@musewave.local" },
  { label: "B", displayName: "GA Test B", email: "ga.test.b@musewave.local" },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForEvent(page, name, timeout = 20_000) {
  await page.waitForFunction(
    (eventName) =>
      window.__mwAnalytics
        ?.getState()
        .events.some((event) => event.name === eventName && !event.blocked),
    name,
    { timeout },
  );
}

async function debugState(page) {
  return page.evaluate(() => {
    const state = window.__mwAnalytics?.getState();
    if (!state) return null;
    return {
      consent: state.consent,
      gtagLoaded: state.gtagLoaded,
      traffic: state.traffic,
      dispatched: state.dispatched,
      queued: state.queued,
      events: state.events,
    };
  });
}

async function currentAudio(page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll("audio")).map((audio) => ({
      src: audio.currentSrc || audio.src,
      currentTime: audio.currentTime,
      duration: audio.duration,
      paused: audio.paused,
      muted: audio.muted,
      readyState: audio.readyState,
    })),
  );
}

async function runAccount(browser, account, { switchAfterQualified }) {
  const context = await browser.newContext({ locale: "en-US" });
  const page = await context.newPage();

  const googleRequests = [];
  const apiCalls = [];
  const consoleErrors = [];
  const pageErrors = [];

  page.on("request", (request) => {
    const url = request.url();
    if (/googletagmanager\.com|google-analytics\.com|analytics\.google\.com/.test(url)) {
      googleRequests.push({ method: request.method(), url });
    }
    if (url.startsWith(API_URL)) {
      apiCalls.push({ phase: "request", method: request.method(), path: url.slice(API_URL.length) });
    }
  });
  page.on("response", (response) => {
    const url = response.url();
    if (url.startsWith(API_URL)) {
      apiCalls.push({
        phase: "response",
        status: response.status(),
        method: response.request().method(),
        path: url.slice(API_URL.length),
      });
    }
  });
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(`${BASE_URL}/?test=1&ga_debug=1`, { waitUntil: "domcontentloaded" });
  await page.getByTestId("button-consent-accept").click();
  await page.waitForFunction(
    () => window.__mwAnalytics?.getState().gtagLoaded === true,
    null,
    { timeout: 20_000 },
  );

  await page.getByTestId("button-open-login").first().click();
  await page.getByTestId("button-switch-to-signup").click();
  await page.getByTestId("input-username").fill(account.displayName);
  await page.getByTestId("input-email").fill(account.email);
  await page.getByTestId("input-signup-password").fill(PASSWORD);
  await page.getByTestId("input-confirm-password").fill(PASSWORD);
  await page.getByTestId("button-signup-submit").click();

  await page.waitForFunction(() => !!localStorage.getItem("accessToken"), null, {
    timeout: 25_000,
  });
  await waitForEvent(page, "sign_up");
  await sleep(1_000);

  const signUpState = await debugState(page);

  const search = page.getByTestId("input-search").first();
  await search.fill("Analytics Test Track");
  await sleep(900);

  const trackCard = page.getByTestId(`card-track-${TRACK_ID}`);
  await trackCard.waitFor({ state: "visible", timeout: 15_000 });
  // Click the visible cover play control. Clicking the card centre can land on
  // the actions menu, which stops propagation, so target the labelled button.
  await page
    .locator(
      `[data-testid="card-track-${TRACK_ID}"] [aria-label="Play Analytics Test Track"]:visible`,
    )
    .click();
  await waitForEvent(page, "track_play", 30_000);

  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll("audio")).some(
        (audio) => !audio.paused && audio.currentTime >= 32,
      ),
    null,
    { timeout: 70_000 },
  );
  await waitForEvent(page, "track_qualified_stream", 15_000);
  await sleep(1_500);

  const qualifiedState = await debugState(page);
  const audioAtQualified = await currentAudio(page);

  let postSwitchState = null;
  let audioAfterSwitch = null;
  if (switchAfterQualified) {
    // Search for the second public track so it is actually rendered (the
    // empty-query home list intentionally hides the newest tracks).
    await search.fill("Street Dreams");
    await sleep(1_000);
    const otherPlayButton = page.locator(
      `[data-testid="card-track-${OTHER_TRACK_ID}"] [aria-label="Play Street Dreams"]:visible`,
    );
    if ((await otherPlayButton.count()) > 0) {
      await otherPlayButton.first().click();
      // The switch flushes the previous session's listen_time and is what
      // makes PlayerBar.recordPlay write the backend Play row.
      await sleep(3_000);
      postSwitchState = await debugState(page);
      audioAfterSwitch = await currentAudio(page);
    }
  }

  await context.close();

  return {
    account,
    url: `${BASE_URL}/?test=1&ga_debug=1`,
    signUpState,
    qualifiedState,
    audioAtQualified,
    postSwitchState,
    audioAfterSwitch,
    googleRequests,
    apiCalls,
    consoleErrors,
    pageErrors,
  };
}

const browser = await chromium.launch({ channel: "chromium" });
const results = [];

try {
  results.push(await runAccount(browser, ACCOUNTS[0], { switchAfterQualified: false }));
  results.push(await runAccount(browser, ACCOUNTS[1], { switchAfterQualified: true }));
} finally {
  await browser.close();
}

const output = {
  generatedAt: new Date().toISOString(),
  baseUrl: BASE_URL,
  apiUrl: API_URL,
  trackId: TRACK_ID,
  passwordHint: "MuseWaveTest!2026",
  accounts: ACCOUNTS,
  results,
};

mkdirSync(dirname(OUTPUT), { recursive: true });
writeFileSync(OUTPUT, `${JSON.stringify(output, null, 2)}\n`, "utf8");

for (const result of results) {
  const eventNames = (result.qualifiedState?.events ?? [])
    .filter((event) => !event.blocked)
    .map((event) => event.name);
  console.log(
    JSON.stringify({
      account: result.account,
      signUp: eventNames.includes("sign_up"),
      trackPlay: eventNames.includes("track_play"),
      qualified: eventNames.includes("track_qualified_stream"),
      switchAfterQualified: Boolean(result.postSwitchState),
      googleRequestCount: result.googleRequests.length,
      apiCalls: result.apiCalls.length,
      consoleErrors: result.consoleErrors,
      pageErrors: result.pageErrors,
    }),
  );
}

console.log(`Wrote ${OUTPUT}`);
