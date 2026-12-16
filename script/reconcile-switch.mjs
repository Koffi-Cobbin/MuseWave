/**
 * Track-switch proof for qualified-stream recording.
 *
 * Verified playback crosses the threshold (backend Play written at
 * qualification), then switches to another track. The switch re-sends the
 * instance's clientPlayId, so the backend must UPDATE the existing row rather
 * than insert a second one. The row's listened/position/completed fields
 * reflect the final state of that instance.
 */
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const BASE_URL = process.env.E2E_BASE_URL || "http://127.0.0.1:5000";
const API_URL = process.env.E2E_API_URL || "http://127.0.0.1:8000";
const TRACK_ID = "3133fcb6-06aa-460e-843d-199b640ec308";
const USER_ID = "51ca5a1e-b62f-433b-bfe9-4006da6aa57c";
const OTHER_TITLE = "Street Dreams";
const EMAIL = "ga.test.b@musewave.local";
const PASSWORD = "MuseWaveTest!2026";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForEvent(page, name, timeout = 30_000) {
  await page.waitForFunction(
    (eventName) =>
      window.__mwAnalytics
        ?.getState()
        .events.some((event) => event.name === eventName && !event.blocked),
    name,
    { timeout },
  );
}

async function state(page) {
  return page.evaluate(() => window.__mwAnalytics?.getState());
}

const browser = await chromium.launch({ channel: "chromium" });
const context = await browser.newContext({ locale: "en-US" });
const page = await context.newPage();

const consoleErrors = [];
const pageErrors = [];
const playRequests = [];
const playResponses = [];

page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => pageErrors.push(error.message));
page.on("request", (request) => {
  if (request.url().includes(`/tracks/${TRACK_ID}/play`)) {
    playRequests.push({
      at: Date.now(),
      body: request.postData(),
    });
  }
});
page.on("response", async (response) => {
  if (response.url().includes(`/tracks/${TRACK_ID}/play`)) {
    playResponses.push({
      status: response.status(),
      body: await response.text().catch(() => null),
    });
  }
});

await page.goto(`${BASE_URL}/?test=1&ga_debug=1`, {
  waitUntil: "domcontentloaded",
  timeout: 120_000,
});
await page.getByTestId("button-consent-accept").click();
await page.waitForFunction(() => window.__mwAnalytics?.getState().gtagLoaded === true);
await page.getByTestId("button-open-login").first().click();
await page.getByTestId("input-identifier").fill(EMAIL);
await page.getByTestId("input-password").fill(PASSWORD);
await page.getByTestId("button-login-submit").click();
await page.waitForFunction(() => !!localStorage.getItem("accessToken"), null, { timeout: 25_000 });
const token = await page.evaluate(() => localStorage.getItem("accessToken"));
await sleep(1_000);

const search = page.getByTestId("input-search").first();
await search.fill("Analytics Test Track");
await sleep(900);
await page
  .locator(
    `[data-testid="card-track-${TRACK_ID}"] [aria-label="Play Analytics Test Track"]:visible`,
  )
  .click();
await waitForEvent(page, "track_play");
await page.waitForFunction(
  () =>
    Array.from(document.querySelectorAll("audio")).some(
      (audio) => !audio.paused && audio.currentTime >= 32,
    ),
  null,
  { timeout: 80_000 },
);
await waitForEvent(page, "track_qualified_stream", 20_000);

// Let the threshold POST reach the backend before switching.
await sleep(2_500);
const beforeSwitch = await state(page);
const postsBeforeSwitch = playRequests.length;

await search.fill(OTHER_TITLE);
await sleep(1_000);
await page.locator(`[aria-label="Play ${OTHER_TITLE}"]:visible`).first().click();
await sleep(3_000);

const afterSwitch = await state(page);
const audioAfterSwitch = await page.evaluate(() =>
  Array.from(document.querySelectorAll("audio")).map((audio) => ({
    src: audio.currentSrc || audio.src,
    currentTime: audio.currentTime,
    paused: audio.paused,
  })),
);

await context.close();
await browser.close();

// Read the session's row back after the tab is closed.
const response = await fetch(`${API_URL}/api/users/${USER_ID}/plays`, {
  headers: token ? { Authorization: `Bearer ${token}` } : {},
});
const backendPlays = await response.json();
const sessionClientIds = playRequests
  .map((request) => {
    try {
      return JSON.parse(request.body ?? "{}").clientPlayId ?? null;
    } catch {
      return null;
    }
  })
  .filter(Boolean);
const clientPlayId = sessionClientIds[0] ?? null;
const rowsForSession = (Array.isArray(backendPlays) ? backendPlays : []).filter(
  (row) => clientPlayId && row.client_play_id === clientPlayId,
);

const result = {
  generatedAt: new Date().toISOString(),
  beforeSwitch,
  afterSwitch,
  audioAfterSwitch,
  playRequests: playRequests.map((request) => request.body),
  playPostStatuses: playResponses.map((entry) => entry.status),
  postsBeforeSwitch,
  postsAfterSwitch: playRequests.length,
  clientPlayId,
  backendRowsForSession: rowsForSession.length,
  backendSessionRow: rowsForSession[0] ?? null,
  consoleErrors,
  pageErrors,
};
writeFileSync("reconciliation-switch.json", `${JSON.stringify(result, null, 2)}\n`, "utf8");

console.log(
  JSON.stringify(
    {
      qualified: beforeSwitch?.events.some(
        (event) => event.name === "track_qualified_stream" && !event.blocked,
      ),
      switched: afterSwitch?.events.some(
        (event) =>
          event.name === "listen_time" && event.params?.track_id === TRACK_ID,
      ),
      postsBeforeSwitch,
      postsAfterSwitch: playRequests.length,
      playPostStatuses: result.playPostStatuses,
      clientPlayId,
      backendRowsForSession: rowsForSession.length,
      backendDuration: rowsForSession[0]?.duration ?? null,
      backendListenedSeconds: rowsForSession[0]?.listened_seconds ?? null,
      backendPositionSeconds: rowsForSession[0]?.position_seconds ?? null,
      backendPlayInstance: rowsForSession[0]?.play_instance ?? null,
      backendSource: rowsForSession[0]?.source ?? null,
      backendCompleted: rowsForSession[0]?.completed ?? null,
      consoleErrors,
      pageErrors,
    },
    null,
    2,
  ),
);
