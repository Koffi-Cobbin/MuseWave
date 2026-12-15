/**
 * PII scrubbing for every parameter that leaves the browser.
 *
 * Rules:
 *  - Drop keys that could carry identity or credentials (email, name, phone…).
 *  - Redact email-like values inside otherwise useful strings (e.g. a search
 *    term where someone pasted their address).
 *  - Only allow primitives; nested objects/arrays are dropped.
 *  - Cap string length so free-text cannot smuggle bulk data.
 *  - Page URLs are stripped of every query parameter except campaign keys.
 */

const FORBIDDEN_KEY_PATTERN =
  /(^|_)(e[-_]?mail|password|passwd|secret|token|session|phone|mobile|address|ssn|social|birth|dob|gender|age|interest|interests)($|_)/i;

const FORBIDDEN_EXACT_KEYS =
  /^(user[-_]?id|userid|uid|username|display[-_]?name|full[-_]?name|first[-_]?name|last[-_]?name|ip[-_]?address|lat|latitude|longitude|geo)$/i;

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_PATTERN = /\+?\d(?:[\s().-]?\d){8,}/g;
const MAX_STRING_LENGTH = 100;
const MAX_PARAMS = 25;

const ALLOWED_URL_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "utm_source_platform",
  "utm_creative_format",
  "utm_marketing_tactic",
]);

export type AnalyticsParamValue = string | number | boolean;

export function redactPii(value: string): string {
  return value
    .replace(EMAIL_PATTERN, "[redacted-email]")
    .replace(PHONE_PATTERN, "[redacted-phone]")
    .slice(0, MAX_STRING_LENGTH);
}

export function isForbiddenParamName(key: string): boolean {
  const normalized = key.trim();
  return FORBIDDEN_EXACT_KEYS.test(normalized) || FORBIDDEN_KEY_PATTERN.test(normalized);
}

/**
 * Returns a clean, GA4-safe parameter bag. Never throws.
 */
export function sanitizeEventParams(
  params: Record<string, unknown> | undefined | null,
): Record<string, AnalyticsParamValue> {
  const clean: Record<string, AnalyticsParamValue> = {};
  if (!params) return clean;

  let count = 0;
  for (const [rawKey, rawValue] of Object.entries(params)) {
    if (count >= MAX_PARAMS) break;
    if (!rawKey || isForbiddenParamName(rawKey)) continue;

    let value: AnalyticsParamValue | null = null;
    if (typeof rawValue === "string") {
      value = redactPii(rawValue);
    } else if (typeof rawValue === "number" && Number.isFinite(rawValue)) {
      value = rawValue;
    } else if (typeof rawValue === "boolean") {
      value = rawValue;
    }

    if (value === null) continue;
    if (typeof value === "string" && value.length === 0) continue;

    clean[rawKey] = value;
    count += 1;
  }
  return clean;
}

/**
 * Keeps the origin + path and only the campaign parameters that marketing
 * needs. Drops tokens, user ids, search queries, etc.
 */
export function sanitizePageLocation(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const url = new URL(rawUrl);
    const kept = new URLSearchParams();
    url.searchParams.forEach((value, key) => {
      if (ALLOWED_URL_PARAMS.has(key.toLowerCase())) kept.append(key, redactPii(value));
    });
    const search = kept.toString();
    return `${url.origin}${url.pathname}${search ? `?${search}` : ""}`;
  } catch {
    return "";
  }
}

/**
 * Normalises dynamic route segments that can contain personal identifiers
 * (artist usernames, share tokens, reset links) into route patterns.
 */
export function sanitizePagePath(rawPath: string): string {
  const [pathAndQuery] = rawPath.split("#");
  const [pathname, query = ""] = (pathAndQuery || "/").split("?");
  const safePath = pathname
    .replace(/^\/artist\/[^/]+/, "/artist/:slug")
    .replace(/^\/playlists\/link\/[^/]+/, "/playlists/link/:token")
    .replace(/^\/playlists\/(?!link\/)[^/]+/, "/playlists/:id")
    .replace(/^\/albums\/[^/]+/, "/albums/:id")
    .replace(/^\/library\/playlists\/[^/]+/, "/library/playlists/:id")
    .replace(/^\/verify-email\/[^/]+\/[^/]+/, "/verify-email/:uid/:token")
    .replace(/^\/reset-password\/[^/]+\/[^/]+/, "/reset-password/:uid/:token");

  if (!query) return safePath || "/";
  const params = new URLSearchParams(query);
  const kept = new URLSearchParams();
  params.forEach((value, key) => {
    if (ALLOWED_URL_PARAMS.has(key.toLowerCase())) kept.append(key, redactPii(value));
  });
  const search = kept.toString();
  return `${safePath || "/"}${search ? `?${search}` : ""}`;
}

export function sanitizeEventName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_{2,}/g, "_")
    .slice(0, 40);
}
