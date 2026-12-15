import { useEffect } from "react";
import { useLocation } from "wouter";
import { initAnalytics, trackPageView } from "@/lib/analytics/client";

/**
 * Boots the consent-gated GA4 client and sends SPA `page_view` events on every
 * route change (the GA4 config is created with `send_page_view: false`).
 */
export function AnalyticsProvider({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();

  useEffect(() => {
    initAnalytics();
  }, []);

  useEffect(() => {
    trackPageView(location, document.title);
  }, [location]);

  return <>{children}</>;
}
