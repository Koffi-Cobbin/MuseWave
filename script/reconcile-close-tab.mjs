/**
 * Proves the qualified-stream recording fix.
 *
 * A backend Play row is written when *verified listening* crosses the
 * qualification threshold (30s, or half the track for tracks ≤60s), and the
 * same `clientPlayId` is re-sent on switch/end/pagehide so the row is updated
 * instead of duplicated. Closing the tab therefore leaves exactly one row.
 *
 * This run logs in as an existing account, plays the public test track past
 * 30s, closes the context without switching tracks, then reads the backend
 * plays API to confirm there is exactly one row for the session's
 * clientPlayId.
 */
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const BASE_URL = process.env.E2E_BASE_URL || "http://127.0.0.1:5000";
const API_URL = process.env.E2E_API_URL || "http://127.0.0.1:8000";
const TRACK_ID = "3133fcb6-06aa-460e-843d-199b640ec308";
const USER_ID = "51ca5a1e-b62f-433b-bfe9-4006da6aa57c";
const EMAIL = "ga.test.b@musewave.local";
const PASSWORD = "MuseWaveTest!2026";
const OUTPUT = "reconciliation-close-tab.json";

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
    playRequests.push({ method: request.method(), body: request.postData() });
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

let token = null;
let qualifiedState = null;
let audioAtClose = null;

try {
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
  await page.waitForFunction(() => !!localStorage.getItem("accessToken"), null, {
    timeout: 25_000,
  });
  token = await page.evaluate(() => localStorage.getItem("accessToken"));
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
        (audio) => !audio.paused && audio.currentTime >= 34,
      ),
    null,
    { timeout: 80_000 },
  );
  await waitForEvent(page, "track_qualified_stream", 20_000);

  // Give the threshold-triggered POST time to reach the backend.
  await sleep(2_500);
  qualifiedState = await page.evaluate(() => window.__mwAnalytics?.getState());
  audioAtClose = await page.evaluate(() =>
    Array.from(document.querySelectorAll("audio")).map((audio) => ({
      currentTime: audio.currentTime,
      paused: audio.paused,
      src: audio.currentSrc || audio.src,
    })),
  );
} finally {
  await context.close();
  await browser.close();
}

// Read back the backend rows for this user. This happens after the tab is
// closed, so any row present must have been written before the close.
let backendPlays = null;
let backendError = null;
try {
  const response = await fetch(`${API_URL}/api/users/${USER_ID}/plays`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  backendPlays = await response.json();
  if (!response.ok) backendError = `HTTP ${response.status}`;
} catch (error) {
  backendError = error.message;
}

const rows = Array.isArray(backendPlays) ? backendPlays : [];
const sessionRows = rows.filter((row) => row.track_id === TRACK_ID);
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
const rowsForSession = sessionRows.filter(
  (row) => clientPlayId && row.client_play_id === clientPlayId,
);
const latest = rowsForSession[0] ?? null;

const output = {
  generatedAt: new Date().toISOString(),
  baseUrl: BASE_URL,
  apiUrl: API_URL,
  trackId: TRACK_ID,
  userId: USER_ID,
  qualifiedEvents: (qualifiedState?.events ?? [])
    .filter((event) => !event.blocked)
    .map((event) => event.name),
  audioAtClose,
  playRequests,
  playResponses,
  backendError,
  clientPlayId,
  backendPlayCountForTrack: sessionRows.length,
  backendRowsForSession: rowsForSession.length,
  latestBackendPlay: latest,
  consoleErrors,
  pageErrors,
};

writeFileSync(OUTPUT, `${JSON.stringify(output, null, 2)}\n`, "utf8");

console.log(
  JSON.stringify(
    {
      qualified: output.qualifiedEvents.includes("track_qualified_stream"),
      playPosts: playRequests.length,
      playPostStatuses: playResponses.map((response) => response.status),
      backendRowsForSession: rowsForSession.length,
      latestDuration: latest?.duration ?? null,
      latestListenedSeconds: latest?.listened_seconds ?? null,
      latestPlayInstance: latest?.play_instance ?? null,
      latestSource: latest?.source ?? null,
      latestCompleted: latest?.completed ?? null,
      latestClientPlayId: latest?.client_play_id ?? null,
      backendError,
      consoleErrors,
      pageErrors,
    },
    null,
    2,
  ),
);
