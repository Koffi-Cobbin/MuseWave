/**
 * Consent-gated GA4 client.
 *
 * Design decisions (global / strictest-regime build):
 *  - The Google Tag Manager container (`gtm.js`) is NOT injected until
 *    consent is `granted`. Before that there are zero requests to Google and
 *    zero analytics cookies.
 *  - Every hit passes through PII scrubbing and a consent check.
 *  - Declining/withdrawing sets the documented `ga-disable-<ID>` kill switch,
 *    updates consent mode to denied, removes `_ga*` cookies and drops the queue.
 *  - Events fired while offline are queued in localStorage (bounded, 24h TTL)
 *    and flushed on reconnect.
 *  - Internal/test traffic is tagged with `mw_traffic` on every event. The
 *    original name `traffic_type` is a GA4-managed internal-traffic parameter
 *    and gtag silently drops it, so it must never be used as a custom param.
 *
 * GA4 reports are never treated as the source of truth; see docs/analytics.
 */

import {
  ANALYTICS_DEBUG_DEFAULT,
  ANALYTICS_DISABLE_FLAG,
  ANALYTICS_ENABLED,
  GTM_CONTAINER_ID,
} from "./config";
import {
  ANALYTICS_CONSENT_STORAGE_KEY,
  readAnalyticsConsent,
  subscribeAnalyticsConsent,
  syncAnalyticsConsentFromStorage,
  writeAnalyticsConsent,
  type AnalyticsConsent,
} from "./consent";
import {
  sanitizeEventName,
  sanitizeEventParams,
  sanitizePageLocation,
  sanitizePagePath,
  type AnalyticsParamValue,
} from "./sanitize";

export type TrafficType = "external" | "internal" | "test";

const ANALYTICS_QUEUE_KEY = "mw_analytics_queue_v1";
const MAX_QUEUE_EVENTS = 50;
const QUEUE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_DEBUG_EVENTS = 100;
const TRAFFIC_STORAGE_KEY = "mw_traffic_type";

interface TrackedEvent {
  name: string;
  params: Record<string, AnalyticsParamValue>;
  ts: number;
  traffic: TrafficType;
  /** True when the event was dropped by the consent/disabled gate. */
  blocked?: boolean;
}

interface AnalyticsDebugState {
  enabled: boolean;
  consent: AnalyticsConsent;
  gtagLoaded: boolean;
  traffic: TrafficType;
  debug: boolean;
  queued: number;
  dispatched: number;
  events: TrackedEvent[];
}

interface AnalyticsDebugApi {
  accept: () => void;
  decline: () => void;
  withdraw: () => void;
  setConsent: (consent: AnalyticsConsent) => void;
  getState: () => AnalyticsDebugState;
  track: (name: string, params?: Record<string, unknown>) => boolean;
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __mwAnalytics?: AnalyticsDebugApi;
  }
}

let initialized = false;
let gtagLoaded = false;
let debugEvents: TrackedEvent[] = [];
let dispatchedCount = 0;

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function getWindow(): (Window & Record<string, unknown>) | null {
  return isBrowser() ? (window as unknown as Window & Record<string, unknown>) : null;
}

/** Tag traffic as internal/test via ?internal=1 / ?test=1 or localStorage. */
export function getTrafficType(): TrafficType {
  const win = getWindow();
  if (!win) return "external";
  try {
    const url = new URL(win.location.href);
    if (url.searchParams.get("internal") === "1") {
      win.sessionStorage.setItem(TRAFFIC_STORAGE_KEY, "internal");
    }
    if (url.searchParams.get("test") === "1") {
      win.sessionStorage.setItem(TRAFFIC_STORAGE_KEY, "test");
    }
    const stored = win.sessionStorage.getItem(TRAFFIC_STORAGE_KEY);
    if (stored === "internal" || stored === "test") return stored;
    if (win.localStorage.getItem("mw_internal") === "1") return "internal";
  } catch {
    // storage blocked — treat as external
  }
  return "external";
}

export function isAnalyticsDebugMode(): boolean {
  if (ANALYTICS_DEBUG_DEFAULT) return true;
  const win = getWindow();
  if (!win) return false;
  try {
    return new URL(win.location.href).searchParams.get("ga_debug") === "1";
  } catch {
    return false;
  }
}

export function hasAnalyticsConsent(): boolean {
  return readAnalyticsConsent() === "granted";
}

function collectionAllowed(): boolean {
  if (!ANALYTICS_ENABLED || !isBrowser()) return false;
  if (readAnalyticsConsent() !== "granted") return false;
  const win = getWindow();
  if (!win) return false;
  if (win[ANALYTICS_DISABLE_FLAG] === true) return false;
  return true;
}

/**
 * Inject the Google Tag Manager container once, with consent granted.
 *
 * The GA4 stream is configured inside the GTM container
 * (`GTM-T3DZB93N`): the destination Google tag loads with
 * `send_page_view=false`, and custom-event triggers forward the plain
 * dataLayer events pushed by `dispatch()` through one GA4 Event tag.
 *
 * `gtag()` is still used only for consent mode and shared settings; GA4
 * events are NOT sent with `gtag("event", ...)` because GTM does not turn
 * those calls into Custom Event trigger fires.
 */
function ensureGtag(): boolean {
  if (!ANALYTICS_ENABLED || !isBrowser()) return false;
  if (gtagLoaded) return true;

  const win = window as unknown as Window & Record<string, unknown>;
  win.dataLayer = (win.dataLayer as unknown[] | undefined) ?? [];
  if (typeof win.gtag !== "function") {
    // Match the canonical gtag snippet exactly: push the `arguments` object,
    // not a rest-array. GTM's gtag integration expects this shape.
    win.gtag = function gtag() {
      (win.dataLayer as unknown[]).push(arguments);
    };
  }

  const gtag = win.gtag as (...args: unknown[]) => void;
  gtag("consent", "default", {
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    analytics_storage: "granted",
    functionality_storage: "granted",
    security_storage: "granted",
  });
  gtag("js", new Date());
  // The container owns both Google tags: the GA4 destination tag (page views
  // off) and the GA4 Event tag. Do not send `config` here: a second config
  // can double-count hits.
  const setParams: Record<string, unknown> = {};
  if (window.location.protocol === "https:") setParams.cookie_flags = "SameSite=Lax;Secure";
  if (isAnalyticsDebugMode()) setParams.debug_mode = true;
  if (Object.keys(setParams).length > 0) gtag("set", setParams);

  // Standard GTM snippet marker. App events are pushed after this entry and
  // are picked up by the container's Custom Event trigger.
  (win.dataLayer as unknown[]).push({ "gtm.start": Date.now(), event: "gtm.js" });

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(GTM_CONTAINER_ID)}`;
  script.dataset.mwAnalytics = "gtm";
  document.head.appendChild(script);

  gtagLoaded = true;
  return true;
}

function removeGaCookies(): void {
  if (!isBrowser()) return;
  try {
    const host = window.location.hostname;
    const names = document.cookie
      .split(";")
      .map((entry) => entry.split("=")[0]?.trim())
      .filter((name): name is string => Boolean(name));
    for (const name of names) {
      if (!/^_g(a|id|at|cl)/.test(name)) continue;
      const expire = "Max-Age=0; path=/; SameSite=Lax";
      document.cookie = `${name}=; ${expire}`;
      if (host) {
        document.cookie = `${name}=; ${expire}; domain=${host}`;
        document.cookie = `${name}=; ${expire}; domain=.${host}`;
      }
    }
  } catch {
    // ignore
  }
}

function readQueue(): TrackedEvent[] {
  try {
    const raw = localStorage.getItem(ANALYTICS_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - QUEUE_TTL_MS;
    return parsed.filter((item): item is TrackedEvent => {
      const event = item as TrackedEvent;
      return (
        typeof event?.name === "string" &&
        typeof event?.ts === "number" &&
        event.ts >= cutoff &&
        typeof event?.params === "object" &&
        event.params !== null
      );
    });
  } catch {
    return [];
  }
}

function writeQueue(events: TrackedEvent[]): void {
  try {
    if (events.length === 0) localStorage.removeItem(ANALYTICS_QUEUE_KEY);
    else localStorage.setItem(ANALYTICS_QUEUE_KEY, JSON.stringify(events.slice(-MAX_QUEUE_EVENTS)));
  } catch {
    // quota/private mode — drop rather than retry forever
  }
}

function enqueue(event: TrackedEvent): void {
  const queue = readQueue();
  queue.push(event);
  writeQueue(queue);
}

function clearQueue(): void {
  writeQueue([]);
}

function rememberForDebug(event: TrackedEvent): void {
  debugEvents.push(event);
  if (debugEvents.length > MAX_DEBUG_EVENTS) {
    debugEvents = debugEvents.slice(-MAX_DEBUG_EVENTS);
  }
}

function dispatch(event: TrackedEvent): void {
  if (!ensureGtag()) return;
  const win = getWindow();
  if (!win) return;
  win.dataLayer = (win.dataLayer as unknown[] | undefined) ?? [];
  // Plain dataLayer event object: GTM Custom Event triggers match on `event`
  // and the GA4 Event tag reads each parameter from its Data Layer Variable.
  (win.dataLayer as unknown[]).push({ ...event.params, event: event.name });
  dispatchedCount += 1;
  if (isAnalyticsDebugMode()) {
    // eslint-disable-next-line no-console
    console.debug("[analytics]", event.name, event.params);
  }
}

/** Flush events queued while offline. Safe to call repeatedly. */
export function flushAnalyticsQueue(): number {
  if (!collectionAllowed() || !isBrowser()) return 0;
  if (navigator.onLine === false) return 0;
  const queue = readQueue();
  if (queue.length === 0) return 0;
  clearQueue();
  for (const event of queue) dispatch(event);
  return queue.length;
}

/**
 * Send a GA4 event. Returns false when the event was intentionally dropped
 * (no consent, disabled build, invalid name).
 */
export function track(name: string, params: Record<string, unknown> = {}): boolean {
  const eventName = sanitizeEventName(name);
  if (!eventName || !ANALYTICS_ENABLED) return false;

  const traffic = getTrafficType();
  const clean = sanitizeEventParams(params);
  clean.mw_traffic = traffic;
  if (isAnalyticsDebugMode()) clean.debug_mode = true;

  const event: TrackedEvent = { name: eventName, params: clean, ts: Date.now(), traffic };
  const allowed = collectionAllowed();
  if (!allowed) event.blocked = true;
  rememberForDebug(event);

  if (!allowed) {
    if (isAnalyticsDebugMode()) {
      // eslint-disable-next-line no-console
      console.debug("[analytics] blocked (no consent)", eventName);
    }
    return false;
  }

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    enqueue(event);
    return true;
  }

  dispatch(event);
  return true;
}

export function trackPageView(path?: string, title?: string): boolean {
  if (!isBrowser()) return false;
  const location = sanitizePageLocation(window.location.href);
  const referrer = sanitizePageLocation(document.referrer || "");
  return track("page_view", {
    page_path: sanitizePagePath(
      path || `${window.location.pathname}${window.location.search}` || "/",
    ),
    page_title: title || document.title || "MuseWave",
    page_location: location,
    ...(referrer ? { page_referrer: referrer } : {}),
  });
}

function applyConsentState(consent: AnalyticsConsent): void {
  const win = getWindow();
  if (!win) return;

  if (consent === "granted") {
    win[ANALYTICS_DISABLE_FLAG] = false;
    ensureGtag();
    if (typeof win.gtag === "function") {
      (win.gtag as (...args: unknown[]) => void)("consent", "update", {
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
        analytics_storage: "granted",
      });
    }
    flushAnalyticsQueue();
    return;
  }

  // denied or unset → collection fully off
  win[ANALYTICS_DISABLE_FLAG] = true;
  if (gtagLoaded && typeof win.gtag === "function") {
    (win.gtag as (...args: unknown[]) => void)("consent", "update", {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied",
    });
  }
  removeGaCookies();
  clearQueue();
}

/** Persist a consent decision. Used by the banner and privacy page. */
export function setAnalyticsConsent(consent: AnalyticsConsent): void {
  const wasGranted = readAnalyticsConsent() === "granted";
  writeAnalyticsConsent(consent);
  applyConsentState(consent);
  // The landing page view is normally sent by AnalyticsProvider on mount, but
  // when consent is granted later the initial view was blocked. Re-send it so
  // opting in does not silently lose the visit.
  if (consent === "granted" && !wasGranted) {
    trackPageView();
  }
}

export function acceptAnalytics(): void {
  setAnalyticsConsent("granted");
}

export function declineAnalytics(): void {
  setAnalyticsConsent("denied");
}

export function withdrawAnalyticsConsent(): void {
  setAnalyticsConsent("denied");
}

export function getAnalyticsDebugState(): AnalyticsDebugState {
  return {
    enabled: ANALYTICS_ENABLED,
    consent: readAnalyticsConsent(),
    gtagLoaded,
    traffic: getTrafficType(),
    debug: isAnalyticsDebugMode(),
    queued: isBrowser() ? readQueue().length : 0,
    dispatched: dispatchedCount,
    events: [...debugEvents],
  };
}

/** Call once at app boot. Idempotent. */
export function initAnalytics(): void {
  if (!ANALYTICS_ENABLED || !isBrowser() || initialized) return;
  initialized = true;

  const win = window as unknown as Window & Record<string, unknown>;
  win.__mwAnalytics = {
    accept: acceptAnalytics,
    decline: declineAnalytics,
    withdraw: withdrawAnalyticsConsent,
    setConsent: setAnalyticsConsent,
    getState: getAnalyticsDebugState,
    track,
  };

  const initial = readAnalyticsConsent();
  if (initial === "granted") ensureGtag();
  else applyConsentState(initial);

  subscribeAnalyticsConsent(() => {
    applyConsentState(readAnalyticsConsent());
  });

  window.addEventListener("online", () => {
    flushAnalyticsQueue();
  });

  window.addEventListener("storage", (event) => {
    if (event.key === ANALYTICS_CONSENT_STORAGE_KEY) {
      const next = syncAnalyticsConsentFromStorage();
      applyConsentState(next);
    }
  });
}

export const __analyticsInternals = {
  isCollectionAllowed: collectionAllowed,
  isGtagLoaded: () => gtagLoaded,
  readQueue,
  resetForTests: () => {
    initialized = false;
    gtagLoaded = false;
    debugEvents = [];
    dispatchedCount = 0;
  },
};
