/**
 * Live production smoke test: consent gate -> real GA4 receipt -> backend Play.
 *
 * This is the no-BigQuery reconciliation path. It proves, against the deployed
 * site, that:
 *   1. no Google request/cookie exists before consent,
 *   2. after Accept the real property receives page_view / track_play /
 *      track_qualified_stream hits (captured on the wire and read back through
 *      the GA4 Data API realtime endpoint),
 *   3. the qualified event corresponds to exactly one backend Play row with the
 *      same clientPlayId, and Track.plays increments once.
 *
 * BigQuery-only checks (event-level parameter audit, <=1% loss at volume,
 * sessions-vs-CDN) remain out of scope for this harness.
 *
 * Usage:
 *   node script/reconcile-live.mjs
 *   node script/reconcile-live.mjs --track <uuid> --title "Track title"
 *
 * Credentials: GOOGLE_APPLICATION_CREDENTIALS or the default local path.
 * Output: reconciliation-live-<date>.json (raw evidence).
 */
import { chromium } from "playwright";
import { readFile, writeFile } from "node:fs/promises";
import { createSign } from "node:crypto";
import { randomUUID } from "node:crypto";

const BASE_URL = process.env.E2E_BASE_URL || "https://muse-wave.web.app";
const API_URL = process.env.E2E_API_URL || "https://kofficobbin.pythonanywhere.com";
const PROPERTY_ID = process.env.GA4_PROPERTY_ID || "569410779";
const CREDENTIALS =
  process.env.GOOGLE_APPLICATION_CREDENTIALS ||
  "C:\\Users\\3Farmate Robotics\\.config\\musewave\\ga4-service-account.json";
const TRACK_ID =
  process.env.E2E_TRACK_ID || "18d441bf-d199-4e9f-87cb-d3ebed8c6db3"; // "Loliwe"
const TRACK_TITLE = process.env.E2E_TRACK_TITLE || "Loliwe";
const EMAIL = process.env.E2E_EMAIL || "";
const PASSWORD = process.env.E2E_PASSWORD || "";
const OUTPUT =
  process.env.OUT ||
  `reconciliation-live-${new Date().toISOString().slice(0, 10)}.json`;
const RUN_ID = randomUUID();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const DATA_API = "https://analyticsdata.googleapis.com";
const SCOPES = "https://www.googleapis.com/auth/analytics.readonly";

const googleRequests = [];
const collectHits = [];
const playRequests = [];
const playResponses = [];
const consoleErrors = [];
const pageErrors = [];

function b64url(value) {
  return Buffer.from(value).toString("base64url");
}

async function getAccessToken() {
  const credentials = JSON.parse(await readFile(CREDENTIALS, "utf8"));
  if (!credentials.client_email || !credentials.private_key) {
    throw new Error("credentials file is not a service-account key");
  }
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = credentials.token_uri || "https://oauth2.googleapis.com/token";
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      iss: credentials.client_email,
      scope: SCOPES,
      aud: tokenUri,
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const assertion = `${unsigned}.${signer.sign(credentials.private_key).toString("base64url")}`;
  const response = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`token request failed (${response.status}): ${text.slice(0, 300)}`);
  const data = JSON.parse(text);
  if (!data.access_token) throw new Error("token response did not contain access_token");
  return data.access_token;
}

async function dataApi(method, body) {
  const token = await getAccessToken();
  const response = await fetch(
    `${DATA_API}/v1beta/properties/${PROPERTY_ID}:${method}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
  const text = await response.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!response.ok) {
    throw new Error(`${method} ${response.status}: ${text.slice(0, 500)}`);
  }
  return json;
}

function eventCounts(response) {
  const out = {};
  for (const row of response?.rows ?? []) {
    const name = row.dimensionValues?.[0]?.value ?? "(none)";
    out[name] = Number(row.metricValues?.[0]?.value ?? 0);
  }
  return out;
}

function hitsWithEvent(hits, eventName) {
  return hits.filter((hit) => {
    const haystack = `${hit.url} ${hit.body ?? ""}`;
    return new RegExp(`(^|[&?])en=${eventName}(&|$)`).test(haystack);
  });
}

async function gaCookies(page) {
  return (await page.context().cookies())
    .filter((cookie) => /^_ga/.test(cookie.name))
    .map((cookie) => cookie.name);
}

async function getJson(path) {
  const response = await fetch(`${API_URL}${path}`);
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body };
}

const result = {
  generatedAt: new Date().toISOString(),
  runId: RUN_ID,
  baseUrl: BASE_URL,
  apiUrl: API_URL,
  propertyId: PROPERTY_ID,
  trackId: TRACK_ID,
  trackTitle: TRACK_TITLE,
  steps: {},
  preConsent: null,
  postConsent: null,
  playback: null,
  backend: null,
  ga4: null,
  ga4Baseline: null,
  consoleErrors,
  pageErrors,
  verdict: null,
};

let browser;
let context;

try {
  const beforeTrack = await getJson(`/api/tracks/${TRACK_ID}`);
  const beforePlays = await getJson(`/api/tracks/${TRACK_ID}/plays`);
  result.steps.before = {
    trackStatus: beforeTrack.status,
    playsStatus: beforePlays.status,
    playsCount: Array.isArray(beforePlays.body) ? beforePlays.body.length : null,
    trackPlays: beforeTrack.body?.plays ?? null,
  };

  const realtimeEventFilter = {
    filter: {
      fieldName: "eventName",
      inListFilter: {
        values: ["track_play", "track_qualified_stream"],
      },
    },
  };
  const realtimeEventBody = {
    dimensions: [{ name: "eventName" }],
    metrics: [{ name: "eventCount" }],
    dimensionFilter: realtimeEventFilter,
    limit: 20,
  };
  try {
    const baseline = await dataApi("runRealtimeReport", realtimeEventBody);
    result.ga4Baseline = {
      rows: baseline.rows ?? [],
      counts: eventCounts(baseline),
    };
  } catch (error) {
    result.steps.realtimeBaseline = `failed: ${error.message}`;
    result.ga4Baseline = { rows: [], counts: {} };
  }

  browser = await chromium.launch({ channel: "chromium" });
  // GA4 bot filtering drops the default `HeadlessChrome/...` user agent, so
  // use a normal desktop Chrome UA for the production probe. Everything else
  // (scripts, consent gate, cookies, network hits) is unchanged.
  context = await browser.newContext({
    locale: "en-US",
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  });
  const page = await context.newPage();

  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("request", (request) => {
    const url = request.url();
    if (/googletagmanager\.com|google-analytics\.com|analytics\.google\.com/.test(url)) {
      googleRequests.push(url);
    }
    if (/\/g\/collect/.test(url)) {
      collectHits.push({ url, body: request.postData() });
    }
    if (url.includes(`/tracks/${TRACK_ID}/play`)) {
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

  const url = `${BASE_URL}/?test=1&mw_smoke=${RUN_ID}`;
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByTestId("consent-banner").waitFor({ state: "visible", timeout: 30_000 });
  await page.waitForTimeout(2_000);

  result.preConsent = {
    url,
    googleRequests: [...googleRequests],
    gaCookies: await gaCookies(page),
    state: await page.evaluate(() => window.__mwAnalytics?.getState() ?? null),
  };

  await page.getByTestId("button-consent-accept").click();
  await page.waitForFunction(() => window.__mwAnalytics?.getState().gtagLoaded === true, null, {
    timeout: 30_000,
  });
  await page.waitForFunction(
    () =>
      window.__mwAnalytics
        ?.getState()
        .events.some((event) => event.name === "page_view" && !event.blocked),
    null,
    { timeout: 30_000 },
  );

  // Optional authenticated leg. Anonymous playback is valid, but the backend
  // only attributes a Play to a user when a bearer token is present.
  if (EMAIL && PASSWORD) {
    try {
      await page.getByTestId("button-open-login").first().click();
      await page.getByTestId("input-identifier").fill(EMAIL);
      await page.getByTestId("input-password").fill(PASSWORD);
      await page.getByTestId("button-login-submit").click();
      await page.waitForFunction(() => !!localStorage.getItem("accessToken"), null, {
        timeout: 25_000,
      });
      result.steps.login = "authenticated";
    } catch (error) {
      result.steps.login = `failed: ${error.message}`;
    }
  } else {
    result.steps.login = "anonymous (set E2E_EMAIL/E2E_PASSWORD to test attribution)";
  }

  const search = page.getByTestId("input-search").first();
  await search.fill(TRACK_TITLE);
  await page.waitForTimeout(1_200);

  const card = page.locator(`[data-testid="card-track-${TRACK_ID}"]`);
  await card.waitFor({ state: "visible", timeout: 30_000 });
  const playLabel = page.locator(
    `[data-testid="card-track-${TRACK_ID}"] [aria-label="Play ${TRACK_TITLE}"]:visible`,
  );
  if (await playLabel.count()) {
    await playLabel.first().click();
  } else {
    await page.getByTestId("button-player-play").first().click({ timeout: 15_000 });
  }

  await page.waitForFunction(
    () =>
      window.__mwAnalytics
        ?.getState()
        .events.some((event) => event.name === "track_play" && !event.blocked),
    null,
    { timeout: 30_000 },
  );

  const startedAt = Date.now();
  await page.waitForFunction(
    () =>
      window.__mwAnalytics
        ?.getState()
        .events.some((event) => event.name === "track_qualified_stream" && !event.blocked),
    null,
    { timeout: 120_000 },
  );
  const qualifiedAfterMs = Date.now() - startedAt;

  // Let the qualified POST land, then simulate the close path so the same
  // clientPlayId is re-sent and the upsert (not a duplicate) is exercised.
  await sleep(3_000);
  const qualifiedRequests = playRequests.length;
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await sleep(2_500);
  void qualifiedRequests;

  result.playback = {
    qualifiedAfterMs,
    events: await page.evaluate(() =>
      window.__mwAnalytics
        ?.getState()
        .events.filter((event) => !event.blocked)
        .map((event) => ({ name: event.name, params: event.params })),
    ),
    state: await page.evaluate(() => window.__mwAnalytics?.getState() ?? null),
    collectHitCount: collectHits.length,
    collectHits: collectHits.map((hit) => {
      const params = {};
      try {
        for (const [key, value] of new URL(hit.url).searchParams) params[key] = value;
        if (hit.body) for (const [key, value] of new URLSearchParams(hit.body)) params[key] = value;
      } catch {
        // leave params empty for malformed URLs
      }
      const eventParams = {};
      for (const [key, value] of Object.entries(params)) {
        if (/^(ep\.|epn\.)/.test(key) || ["en", "tid", "gcs", "gcd"].includes(key)) {
          eventParams[key] = value;
        }
      }
      return {
        en: params.en ?? null,
        tid: params.tid ?? null,
        track_id: params["ep.track_id"] ?? params.track_id ?? null,
        mw_traffic: params["ep.mw_traffic"] ?? params.mw_traffic ?? null,
        played_seconds:
          params["epn.played_seconds"] ?? params["ep.played_seconds"] ?? params.played_seconds ?? null,
        threshold_seconds:
          params["epn.threshold_seconds"] ??
          params["ep.threshold_seconds"] ??
          params.threshold_seconds ??
          null,
        search_term: params["ep.search_term"] ?? params.search_term ?? null,
        seconds: params["epn.seconds"] ?? params["ep.seconds"] ?? params.seconds ?? null,
        eventParams,
        url: hit.url.slice(0, 200),
      };
    }),
    playRequests,
    playResponses,
  };

  await context.close();
  context = null;
  await browser.close();
  browser = null;

  const afterTrack = await getJson(`/api/tracks/${TRACK_ID}`);
  const afterPlays = await getJson(`/api/tracks/${TRACK_ID}/plays`);

  const clientPlayId =
    playRequests
      .map((request) => {
        try {
          return JSON.parse(request.body ?? "{}").clientPlayId ?? null;
        } catch {
          return null;
        }
      })
      .filter(Boolean)[0] ?? null;
  const rows = Array.isArray(afterPlays.body) ? afterPlays.body : [];
  const rowsForSession = rows.filter((row) => clientPlayId && row.client_play_id === clientPlayId);
  const latest = rowsForSession[0] ?? null;

  result.backend = {
    trackStatus: afterTrack.status,
    playsStatus: afterPlays.status,
    trackPlays: afterTrack.body?.plays ?? null,
    trackPlaysDelta:
      typeof beforeTrack.body?.plays === "number" && typeof afterTrack.body?.plays === "number"
        ? afterTrack.body.plays - beforeTrack.body.plays
        : null,
    totalRows: rows.length,
    authMode: EMAIL ? "authenticated" : "anonymous",
    clientPlayId,
    rowsForSession: rowsForSession.length,
    latest,
    playPostStatuses: playResponses.map((response) => response.status),
  };

  // ── GA4 Data API ────────────────────────────────────────────────────────
  const ga4 = { realtime: {}, standard: {}, errors: [] };
  const trackFilter = {
    andGroup: {
      expressions: [
        {
          filter: {
            fieldName: "eventName",
            inListFilter: {
              values: ["track_play", "track_qualified_stream"],
            },
          },
        },
        {
          filter: {
            fieldName: "customEvent:track_id",
            stringFilter: { matchType: "EXACT", value: TRACK_ID },
          },
        },
      ],
    },
  };

  // Realtime reports reject custom dimensions. Use eventName only for receipt
  // and compare the count delta against the backend row.
  const realtimeTrackBody = {
    dimensions: [{ name: "eventName" }],
    metrics: [{ name: "eventCount" }],
    dimensionFilter: realtimeEventFilter,
    limit: 20,
  };

  const realtimeAllBody = {
    dimensions: [{ name: "eventName" }],
    metrics: [{ name: "eventCount" }],
    limit: 50,
  };

  const standardTrackBody = {
    dateRanges: [{ startDate: "today", endDate: "today" }],
    dimensions: [
      { name: "eventName" },
      { name: "customEvent:track_id" },
      { name: "customEvent:mw_traffic" },
    ],
    metrics: [{ name: "eventCount" }],
    dimensionFilter: trackFilter,
    limit: 20,
  };

  let realtimeTrack = null;
  for (let attempt = 1; attempt <= 16; attempt += 1) {
    try {
      realtimeTrack = await dataApi("runRealtimeReport", realtimeTrackBody);
    } catch (error) {
      ga4.errors.push(`realtime track attempt ${attempt}: ${error.message}`);
      if (/403|PERMISSION_DENIED/.test(error.message)) break;
    }
    const counts = eventCounts(realtimeTrack);
    const qualified = counts["track_qualified_stream"] ?? 0;
    if (qualified > 0) break;
    await sleep(15_000);
  }

  ga4.realtime.track = {
    rows: realtimeTrack?.rows ?? [],
    counts: eventCounts(realtimeTrack),
  };

  try {
    const realtimeAll = await dataApi("runRealtimeReport", realtimeAllBody);
    ga4.realtime.all = { rows: realtimeAll.rows ?? [], counts: eventCounts(realtimeAll) };
  } catch (error) {
    ga4.errors.push(`realtime all: ${error.message}`);
  }

  try {
    const standardTrack = await dataApi("runReport", standardTrackBody);
    ga4.standard.track = { rows: standardTrack.rows ?? [], counts: eventCounts(standardTrack) };
  } catch (error) {
    ga4.errors.push(`standard track: ${error.message}`);
  }

  result.ga4 = ga4;

  // ── Verdict ─────────────────────────────────────────────────────────────
  const qualifiedHits = hitsWithEvent(collectHits, "track_qualified_stream").length;
  const playHits = hitsWithEvent(collectHits, "track_play").length;
  const pageViewHits = hitsWithEvent(collectHits, "page_view").length;
  const untaggedPageViews = result.playback.collectHits.filter(
    (hit) => hit.en === "page_view" && !hit.mw_traffic,
  ).length;
  const baselineQualified = result.ga4Baseline?.counts?.["track_qualified_stream"] ?? 0;
  const baselinePlay = result.ga4Baseline?.counts?.["track_play"] ?? 0;
  const gaQualifiedAfter = ga4.realtime.track.counts["track_qualified_stream"] ?? 0;
  const gaPlayAfter = ga4.realtime.track.counts["track_play"] ?? 0;
  const gaQualified = Math.max(0, gaQualifiedAfter - baselineQualified);
  const gaPlay = Math.max(0, gaPlayAfter - baselinePlay);
  const gaBlocked = ga4.errors.some((error) => /403|PERMISSION_DENIED/.test(error));
  const playStatuses = result.backend.playPostStatuses;
  const authBlocked = playStatuses.length > 0 && playStatuses.every((status) => status === 401);
  const preConsentClean =
    result.preConsent.googleRequests.length === 0 &&
    result.preConsent.gaCookies.length === 0 &&
    result.preConsent.state?.gtagLoaded === false;

  result.verdict = {
    consentGate: preConsentClean ? "PASS" : "FAIL",
    qualifiedHitOnWire: qualifiedHits > 0 ? "PASS" : "FAIL",
    playHitOnWire: playHits > 0 ? "PASS" : "FAIL",
    pageViewTagCoverage:
      untaggedPageViews === 0
        ? "PASS"
        : `FAIL (${untaggedPageViews}/${pageViewHits} page_view hits lack mw_traffic; automatic Google tag page_view)`,
    ga4RealtimeReceipt:
      gaQualified > 0
        ? "PASS"
        : gaBlocked
          ? "BLOCKED (Data API 403)"
          : "UNVERIFIED (no GA4 rows yet)",
    oneBackendRowPerInstance:
      rowsForSession.length === 1
        ? "PASS"
        : authBlocked
          ? "BLOCKED (401 on every play POST)"
          : "FAIL",
    backendTrackPlaysIncrement:
      result.backend.trackPlaysDelta === 1
        ? "PASS"
        : authBlocked
          ? "BLOCKED (401)"
          : `CHECK (${result.backend.trackPlaysDelta})`,
    qualifiedParity:
      gaQualified > 0 && rowsForSession.length === 1 && gaQualified === rowsForSession.length
        ? "PASS (1:1)"
        : gaBlocked
          ? "BLOCKED (GA4 Data API 403)"
          : authBlocked
            ? "BLOCKED (no backend row; 401)"
            : `MISMATCH (ga=${gaQualified}, backend=${rowsForSession.length})`,
    gaRealtimeCounts: {
      after: { track_play: gaPlayAfter, track_qualified_stream: gaQualifiedAfter },
      baseline: { track_play: baselinePlay, track_qualified_stream: baselineQualified },
      delta: { track_play: gaPlay, track_qualified_stream: gaQualified },
    },
    wireCounts: { page_view: pageViewHits, track_play: playHits, track_qualified_stream: qualifiedHits },
  };
} catch (error) {
  result.error = { message: error.message, stack: error.stack };
} finally {
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  await writeFile(OUTPUT, `${JSON.stringify(result, null, 2)}\n`, "utf8");
}

console.log(
  JSON.stringify(
    {
      output: OUTPUT,
      runId: RUN_ID,
      preConsent: result.preConsent
        ? {
            googleRequests: result.preConsent.googleRequests.length,
            gaCookies: result.preConsent.gaCookies,
            gtagLoaded: result.preConsent.state?.gtagLoaded,
            consent: result.preConsent.state?.consent,
          }
        : null,
      playback: result.playback
        ? {
            qualifiedAfterMs: result.playback.qualifiedAfterMs,
            traffic: result.playback.state?.traffic,
            collectHits: result.playback.collectHitCount,
            playPostStatuses: result.playback.playResponses.map((r) => r.status),
          }
        : null,
      backend: result.backend
        ? {
            trackPlays: result.backend.trackPlays,
            trackPlaysDelta: result.backend.trackPlaysDelta,
            rowsForSession: result.backend.rowsForSession,
            clientPlayId: result.backend.clientPlayId,
            listenedSeconds: result.backend.latest?.listened_seconds,
            playInstance: result.backend.latest?.play_instance,
            source: result.backend.latest?.source,
            completed: result.backend.latest?.completed,
          }
        : null,
      ga4: result.ga4
        ? {
            realtime: result.verdict?.gaRealtimeCounts,
            standard: result.ga4.standard.track?.counts,
            trafficTypes: (result.ga4.standard.track?.rows ?? []).map(
              (row) => row.dimensionValues?.[2]?.value,
            ),
            errors: result.ga4.errors,
          }
        : null,
      verdict: result.verdict,
      error: result.error?.message ?? null,
      consoleErrors: result.consoleErrors,
      pageErrors: result.pageErrors,
    },
    null,
    2,
  ),
);

if (result.error) process.exitCode = 1;
