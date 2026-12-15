import { useSyncExternalStore } from "react";
import {
  readAnalyticsConsent,
  subscribeAnalyticsConsent,
  type AnalyticsConsent,
} from "./consent";

/** Reactive consent state for banners, settings and tests. */
export function useAnalyticsConsent(): AnalyticsConsent {
  return useSyncExternalStore(
    subscribeAnalyticsConsent,
    readAnalyticsConsent,
    () => "unset" as const,
  );
}
