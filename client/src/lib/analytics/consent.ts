/**
 * Analytics consent store (opt-in, global build).
 *
 * States:
 *  - "unset"   → the visitor has not decided. Nothing analytics-related is loaded.
 *  - "granted" → GA4 may load and collect.
 *  - "denied"  → GA4 is blocked and any `_ga*` cookies are removed.
 *
 * This module is intentionally DOM-light so it can be unit-tested in Node and
 * consumed by both React components and the analytics client.
 */

export type AnalyticsConsent = "granted" | "denied" | "unset";

export const ANALYTICS_CONSENT_STORAGE_KEY = "mw_analytics_consent_v1";
export const ANALYTICS_CONSENT_EVENT = "mw:analytics-consent";

const listeners = new Set<() => void>();
let cached: AnalyticsConsent | null = null;

function getStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    // Safari private mode / blocked storage
    return null;
  }
}

export function readAnalyticsConsent(): AnalyticsConsent {
  if (cached) return cached;
  let raw: string | null = null;
  try {
    raw = getStorage()?.getItem(ANALYTICS_CONSENT_STORAGE_KEY) ?? null;
  } catch {
    raw = null;
  }
  cached = raw === "granted" || raw === "denied" ? raw : "unset";
  return cached;
}

function emit(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // never let a listener break consent changes
    }
  });
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(ANALYTICS_CONSENT_EVENT));
    } catch {
      // ignore
    }
  }
}

/** Persist a decision and notify every subscriber. */
export function writeAnalyticsConsent(next: AnalyticsConsent): void {
  cached = next;
  try {
    const storage = getStorage();
    if (!storage) return;
    // "unset" is represented by removing the key so the banner can reappear.
    if (next === "unset") storage.removeItem(ANALYTICS_CONSENT_STORAGE_KEY);
    else storage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, next);
  } catch {
    // ignore quota errors
  }
  emit();
}

/** Re-read consent after another tab changed it. */
export function syncAnalyticsConsentFromStorage(): AnalyticsConsent {
  cached = null;
  const next = readAnalyticsConsent();
  emit();
  return next;
}

export function subscribeAnalyticsConsent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test-only helper: clears the in-memory cache. */
export function __resetAnalyticsConsentForTests(): void {
  cached = null;
  listeners.clear();
}
