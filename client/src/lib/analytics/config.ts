/**
 * Analytics configuration.
 *
 * Both IDs are baked in at build time: the GA4 measurement ID
 * (`VITE_GA_MEASUREMENT_ID`) is used for the `ga-disable-<ID>` kill switch,
 * and the GTM web container ID (`VITE_GTM_CONTAINER_ID`) is the script that
 * loads. When either is absent the entire analytics layer is a no-op, so
 * local dev and previews never send hits by accident.
 */

type EnvRecord = Record<string, string | boolean | undefined>;

const env: EnvRecord = ((import.meta as unknown as { env?: EnvRecord }).env ?? {}) as EnvRecord;

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export const GA_MEASUREMENT_ID = str(env.VITE_GA_MEASUREMENT_ID);
export const GTM_CONTAINER_ID = str(env.VITE_GTM_CONTAINER_ID);

export const ANALYTICS_HAS_MEASUREMENT_ID = /^G-[A-Z0-9]{4,}$/i.test(GA_MEASUREMENT_ID);
export const ANALYTICS_HAS_GTM_CONTAINER_ID = /^GTM-[A-Z0-9]{4,}$/i.test(GTM_CONTAINER_ID);

/** Debug/verbose logging, also forces GA4 DebugView via `debug_mode`. */
export const ANALYTICS_DEBUG_DEFAULT = ["1", "true", "yes"].includes(
  str(env.VITE_GA_DEBUG).toLowerCase(),
);

/**
 * By default analytics only runs in production builds. Set VITE_GA_ALLOW_DEV=1
 * to exercise it against `vite dev` (used by the Playwright suite).
 */
export const ANALYTICS_ALLOWED_IN_DEV = ["1", "true", "yes"].includes(
  str(env.VITE_GA_ALLOW_DEV).toLowerCase(),
);

export const IS_PRODUCTION_BUILD =
  env.PROD === true || env.PROD === "true" || str(env.MODE) === "production";

/** Master switch: both IDs present and (production build or explicitly enabled in dev). */
export const ANALYTICS_ENABLED =
  ANALYTICS_HAS_MEASUREMENT_ID &&
  ANALYTICS_HAS_GTM_CONTAINER_ID &&
  (IS_PRODUCTION_BUILD || ANALYTICS_ALLOWED_IN_DEV);

export const ANALYTICS_DISABLE_FLAG = `ga-disable-${GA_MEASUREMENT_ID}`;
