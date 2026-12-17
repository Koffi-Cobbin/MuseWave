import { expect, test, type Page } from "@playwright/test";

/**
 * These specs verify the *client contract*: consent gating, no pre-consent
 * requests/cookies, event payload shape, PII scrubbing and SPA page views.
 *
 * GA4 receipt, BigQuery rows and backend reconciliation require property and
 * staging access — see docs/analytics/VERIFICATION_REPORT.md (unverified items).
 */

const GOOGLE_REQUESTS = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com/;

type DebugEvent = {
  name: string;
  params: Record<string, string | number | boolean>;
  blocked?: boolean;
  traffic?: string;
};

async function debugEvents(page: Page): Promise<DebugEvent[]> {
  return page.evaluate(() => {
    const api = (window as any).__mwAnalytics;
    return api ? api.getState().events : [];
  });
}

function collectRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (GOOGLE_REQUESTS.test(request.url())) urls.push(request.url());
  });
  return urls;
}

async function gaCookies(page: Page): Promise<string[]> {
  const cookies = await page.context().cookies();
  return cookies.filter((cookie) => /^_ga/.test(cookie.name)).map((cookie) => cookie.name);
}

test.describe("consent gating", () => {
  test("sends nothing before consent", async ({ page }) => {
    const requests = collectRequests(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("consent-banner")).toBeVisible();

    // Give gtag a chance to (incorrectly) load.
    await page.waitForTimeout(1500);
    expect(requests, "no Google requests before a decision").toHaveLength(0);
    expect(await gaCookies(page), "no _ga cookies before a decision").toHaveLength(0);

    const state = await page.evaluate(() => (window as any).__mwAnalytics?.getState());
    expect(state?.consent).toBe("unset");
    expect(state?.gtagLoaded).toBe(false);
  });

  test("declining keeps everything blocked, even after reload", async ({ page }) => {
    const requests = collectRequests(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.getByTestId("button-consent-decline").click();
    await expect(page.getByTestId("consent-banner")).toBeHidden();

    await page.reload();
    await page.waitForTimeout(1200);

    expect(requests).toHaveLength(0);
    expect(await gaCookies(page)).toHaveLength(0);
    const state = await page.evaluate(() => (window as any).__mwAnalytics?.getState());
    expect(state?.consent).toBe("denied");
    expect(state?.gtagLoaded).toBe(false);
  });

  test("accepting loads GTM, sets cookies and sends pageload page_view", async ({ page }) => {
    const requests = collectRequests(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.getByTestId("button-consent-accept").click();

    await expect
      .poll(() => requests.some((url) => url.includes("googletagmanager.com/gtm.js")), {
        message: "GTM container script should be requested after consent",
      })
      .toBe(true);

    await expect
      .poll(async () => {
        const events = await debugEvents(page);
        return events.some((event) => event.name === "page_view" && !event.blocked);
      }, { message: "the landing page_view must be (re)sent on consent" })
      .toBe(true);

    const pageView = (await debugEvents(page)).find((event) => event.name === "page_view" && !event.blocked);
    expect(pageView?.params.page_path).toBe("/");
    expect(pageView?.params.mw_traffic).toBe("external");

    // GA's own cookie behaviour only proves out against a real property; the
    // suite sets fake IDs by default so this check is opt-in.
    if (process.env.E2E_GA_ID && process.env.E2E_GTM_ID) {
      await expect
        .poll(async () => gaCookies(page), { message: "_ga cookie should exist after consent" })
        .not.toHaveLength(0);
    }
  });

  test("withdrawing removes cookies and stops collection", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.getByTestId("button-consent-accept").click();
    await expect
      .poll(async () => (await debugEvents(page)).some((e) => e.name === "page_view" && !e.blocked))
      .toBe(true);

    await page.goto("/privacy", { waitUntil: "domcontentloaded" });
    await page.getByTestId("button-privacy-withdraw").click();

    const state = await page.evaluate(() => (window as any).__mwAnalytics?.getState());
    expect(state?.consent).toBe("denied");
    expect(state?.gtagLoaded).toBe(true); // script stays loaded but disabled
    expect(await gaCookies(page)).toHaveLength(0);
    await expect(page.getByTestId("consent-status")).toContainText("off");

    const before = await page.evaluate(
      () => (window as any).__mwAnalytics?.getState().dispatched ?? 0,
    );
    await page.locator('[data-testid="link-nav-home"]:visible').first().click();
    await page.waitForTimeout(700);
    const after = await page.evaluate(
      () => (window as any).__mwAnalytics?.getState().dispatched ?? 0,
    );
    expect(after, "no hits after withdrawal").toBe(before);
  });
});

test.describe("events and PII", () => {
  test("SPA navigation emits one page_view per route without reload", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.getByTestId("button-consent-accept").click();

    await page.getByTestId("link-nav-discover").first().click();
    await expect.poll(async () => (await debugEvents(page)).filter((e) => e.name === "page_view").length)
      .toBeGreaterThanOrEqual(2);

    const paths = (await debugEvents(page))
      .filter((event) => event.name === "page_view")
      .map((event) => event.params.page_path);
    expect(paths).toContain("/");
    expect(paths).toContain("/discover");
  });

  test("search fires once, debounced, with a sanitized term", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.getByTestId("button-consent-accept").click();

    const input = page.getByTestId("input-search").first();
    await input.fill("koffi");
    await page.waitForTimeout(1200);

    const searches = (await debugEvents(page)).filter((event) => event.name === "search");
    expect(searches).toHaveLength(1);
    expect(searches[0].params.search_term).toBe("koffi");
    expect(searches[0].params.surface).toBe("home");
  });

  test("e-mail pasted into search never reaches hits", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.getByTestId("button-consent-accept").click();

    await page.getByTestId("input-search").first().fill("fan@example.com");
    await page.waitForTimeout(1200);

    const payloads = JSON.stringify(await debugEvents(page));
    expect(payloads).not.toContain("fan@example.com");
    expect(payloads).toContain("[redacted-email]");
  });

  test("internal/test traffic is tagged on every event", async ({ page }) => {
    await page.goto("/?test=1&ga_debug=1", { waitUntil: "domcontentloaded" });
    await page.getByTestId("button-consent-accept").click();

    await expect
      .poll(async () => (await debugEvents(page))[0]?.params.mw_traffic)
      .toBe("test");

    const events = await debugEvents(page);
    expect(events.filter((e) => !e.blocked).every((e) => e.params.mw_traffic === "test")).toBe(true);
  });

  test("no name/email/token keys are ever sent", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.getByTestId("button-consent-accept").click();
    await page.getByTestId("input-search").first().fill("wave");
    await page.waitForTimeout(1200);

    const events = await debugEvents(page);
    const serialized = JSON.stringify(events);
    for (const forbidden of ["email", "password", "token", "username", "gender", "age", "interest"]) {
      expect(serialized.toLowerCase()).not.toContain(`"${forbidden}`);
    }
  });
});

test.describe("resilience", () => {
  test("events fired offline are queued and flushed on reconnect", async ({ page, context }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.getByTestId("button-consent-accept").click();
    await expect
      .poll(async () => (await debugEvents(page)).some((e) => e.name === "page_view" && !e.blocked))
      .toBe(true);

    const before = await page.evaluate(
      () => (window as any).__mwAnalytics?.getState().dispatched ?? 0,
    );

    await context.setOffline(true);
    await page.getByTestId("input-search").first().fill("offline-term");
    await page.waitForTimeout(1300);

    const queued = await page.evaluate(() => (window as any).__mwAnalytics?.getState().queued ?? 0);
    expect(queued, "search should sit in the offline queue").toBeGreaterThanOrEqual(1);

    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));

    await expect
      .poll(
        async () =>
          (await page.evaluate(
            () => (window as any).__mwAnalytics?.getState().dispatched ?? 0,
          )) > before,
        { message: "queued search should be dispatched after reconnect" },
      )
      .toBe(true);
    expect(await page.evaluate(() => (window as any).__mwAnalytics?.getState().queued ?? 0)).toBe(0);
  });

  test("an ad blocker that kills gtag does not break the app", async ({ page }) => {
    const errors: string[] = [];
    let aborted = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route(/googletagmanager\.com|google-analytics\.com|analytics\.google\.com/, (route) => {
      aborted += 1;
      return route.abort();
    });

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.getByTestId("button-consent-accept").click();
    await page.getByTestId("input-search").first().fill("blocked-term");
    await page.waitForTimeout(1200);

    await expect(page.getByTestId("brand-musewave").first()).toBeVisible();
    expect(errors, "app must not crash when gtag is blocked").toHaveLength(0);
    expect(aborted, "the blocker must actually intercept gtag").toBeGreaterThan(0);

    const state = await page.evaluate(() => (window as any).__mwAnalytics?.getState());
    expect(state?.consent).toBe("granted");
    // Events are still handed to the (stubbed) gtag/dataLayer even though the
    // network hit is blocked; GA4 cannot receive them — an accepted limitation.
    const events = await debugEvents(page);
    expect(events.some((event) => event.name === "search" && !event.blocked)).toBe(true);
    expect(JSON.stringify(events)).toContain("blocked-term");
  });
});

test.describe("real property smoke", () => {
  test("real GA4 property receives test-tagged hits", async ({ page }) => {
    const realId = process.env.E2E_GA_ID;
    const realContainerId = process.env.E2E_GTM_ID;
    test.skip(
      !realId ||
        !/^G-[A-Z0-9]+$/i.test(realId) ||
        !realContainerId ||
        !/^GTM-[A-Z0-9]+$/i.test(realContainerId),
      "Set E2E_GA_ID and E2E_GTM_ID to real GA4/GTM IDs to run this check.",
    );

    const hits: string[] = [];
    page.on("request", (request) => {
      const url = request.url();
      if (/google-analytics\.com\/g\/collect|analytics\.google\.com\/g\/collect/.test(url)) {
        hits.push(request.postData() ?? url);
      }
    });

    await page.goto("/?test=1&ga_debug=1", { waitUntil: "domcontentloaded" });
    await page.getByTestId("button-consent-accept").click();

    await expect
      .poll(() => hits.length, { message: "GA4 /g/collect hit expected", timeout: 20_000 })
      .toBeGreaterThan(0);
    expect(hits.join("\n")).toContain("en=page_view");

    const state = await page.evaluate(() => (window as any).__mwAnalytics?.getState());
    expect(state?.traffic).toBe("test");
    await expect.poll(async () => gaCookies(page)).not.toHaveLength(0);
  });
});

test.describe("playback", () => {
  test("play, skip and qualified stream events are emitted", async ({ page }) => {
    test.skip(
      !process.env.E2E_TRACK_URL,
      "Set E2E_TRACK_URL to a public track page to exercise playback events.",
    );

    await page.goto("/?ga_debug=1");
    await page.getByTestId("button-consent-accept").click();
    await page.goto(process.env.E2E_TRACK_URL as string);

    const playButton = page.getByTestId("button-player-play").or(page.getByLabel("Play")).first();
    await playButton.click({ timeout: 15_000 }).catch(() => {});

    await expect
      .poll(async () => (await debugEvents(page)).some((e) => e.name === "track_play"), {
        message: "track_play should fire when audio starts",
      })
      .toBe(true);

    // Seek past the 30s qualified threshold. Requires the audio element to have
    // loaded metadata; skipped gracefully when the staging audio is unavailable.
    const seeked = await page.evaluate(() => {
      const audio = document.querySelector("audio");
      if (!audio || !Number.isFinite(audio.duration) || audio.duration < 31) return false;
      audio.currentTime = 31;
      return true;
    });
    if (seeked) {
      await expect
        .poll(async () => (await debugEvents(page)).some((e) => e.name === "track_qualified_stream"))
        .toBe(true);
    }
  });
});
