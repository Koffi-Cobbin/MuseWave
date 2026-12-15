import { beforeEach, describe, expect, it, vi } from "vitest";

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
}

const storage = new MemoryStorage();

beforeEach(() => {
  storage.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = storage;
});

describe("sanitizeEventParams", () => {
  it("drops identity, credential and special-category keys", async () => {
    const { sanitizeEventParams } = await import("./sanitize");
    const clean = sanitizeEventParams({
      track_id: "abc123",
      page_path: "/discover",
      email: "someone@example.com",
      username: "kofficobbin",
      user_id: "42",
      password: "hunter2",
      token: "jwt",
      gender: "female",
      age: 27,
      interests: "afrobeats",
      phone: "+2348000000000",
    });
    expect(clean).toEqual({ track_id: "abc123", page_path: "/discover" });
  });

  it("redacts e-mail addresses inside otherwise valid strings", async () => {
    const { sanitizeEventParams } = await import("./sanitize");
    const clean = sanitizeEventParams({ search_term: "mail me at fan@example.com" });
    expect(clean.search_term).toBe("mail me at [redacted-email]");
  });

  it("redacts phone numbers pasted into free text", async () => {
    const { sanitizeEventParams } = await import("./sanitize");
    const clean = sanitizeEventParams({ search_term: "call +234 801 234 5678" });
    expect(clean.search_term).toBe("call [redacted-phone]");
  });

  it("keeps primitives, drops nested values, caps string length", async () => {
    const { sanitizeEventParams } = await import("./sanitize");
    const clean = sanitizeEventParams({
      a: 1,
      b: true,
      c: false,
      d: { nested: "no" },
      e: ["no"],
      f: null,
      g: "x".repeat(500),
      h: Number.NaN,
    });
    expect(clean).toMatchObject({ a: 1, b: true, c: false });
    expect(clean.d).toBeUndefined();
    expect(clean.e).toBeUndefined();
    expect(clean.f).toBeUndefined();
    expect(clean.h).toBeUndefined();
    expect(String(clean.g)).toHaveLength(100);
  });
});

describe("URL sanitizers", () => {
  it("keeps only campaign parameters", async () => {
    const { sanitizePageLocation } = await import("./sanitize");
    expect(
      sanitizePageLocation(
        "https://muse-wave.web.app/discover?utm_source=newsletter&utm_campaign=launch&token=secret&q=email%40x.com",
      ),
    ).toBe("https://muse-wave.web.app/discover?utm_source=newsletter&utm_campaign=launch");
  });

  it("normalises dynamic route segments that carry identifiers", async () => {
    const { sanitizePagePath } = await import("./sanitize");
    expect(sanitizePagePath("/artist/kofficobbin")).toBe("/artist/:slug");
    expect(sanitizePagePath("/playlists/link/abc-secret-token")).toBe("/playlists/link/:token");
    expect(sanitizePagePath("/playlists/6612ab")).toBe("/playlists/:id");
    expect(sanitizePagePath("/verify-email/abc/def")).toBe("/verify-email/:uid/:token");
    expect(sanitizePagePath("/discover?utm_source=x&q=private")).toBe("/discover?utm_source=x");
  });
});

describe("consent store", () => {
  it("defaults to unset and persists explicit decisions", async () => {
    const {
      readAnalyticsConsent,
      writeAnalyticsConsent,
      __resetAnalyticsConsentForTests,
    } = await import("./consent");

    __resetAnalyticsConsentForTests();
    expect(readAnalyticsConsent()).toBe("unset");

    writeAnalyticsConsent("granted");
    expect(readAnalyticsConsent()).toBe("granted");
    expect(storage.getItem("mw_analytics_consent_v1")).toBe("granted");

    writeAnalyticsConsent("denied");
    expect(readAnalyticsConsent()).toBe("denied");

    writeAnalyticsConsent("unset");
    expect(storage.getItem("mw_analytics_consent_v1")).toBeNull();
  });

  it("notifies subscribers on change", async () => {
    const {
      writeAnalyticsConsent,
      subscribeAnalyticsConsent,
      __resetAnalyticsConsentForTests,
    } = await import("./consent");
    __resetAnalyticsConsentForTests();

    const listener = vi.fn();
    const unsubscribe = subscribeAnalyticsConsent(listener);
    writeAnalyticsConsent("granted");
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    writeAnalyticsConsent("denied");
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("client gating", () => {
  it("never sends without an explicit grant", async () => {
    const { track, getAnalyticsDebugState } = await import("./client");
    expect(track("page_view", { page_path: "/" })).toBe(false);
    expect(track("track_play", { track_id: "x" })).toBe(false);
    const state = getAnalyticsDebugState();
    expect(state.enabled).toBe(true);
    expect(state.consent).not.toBe("granted");
    expect(state.events.length).toBeGreaterThan(0);
    expect(state.events.every((event) => event.blocked)).toBe(true);
  });

  it("refuses to collect without granted consent", async () => {
    const { __analyticsInternals } = await import("./client");
    expect(__analyticsInternals.isCollectionAllowed()).toBe(false);
  });
});
