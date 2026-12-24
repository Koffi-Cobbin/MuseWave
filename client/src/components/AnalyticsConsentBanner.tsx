import { Link } from "wouter";
import {
  acceptAnalytics,
  declineAnalytics,
} from "@/lib/analytics/client";
import { useAnalyticsConsent } from "@/lib/analytics/useAnalyticsConsent";

/**
 * Opt-in banner. Analytics is completely off (no script, no cookies, no hits)
 * until the visitor chooses "Allow analytics".
 */
export function AnalyticsConsentBanner() {
  const consent = useAnalyticsConsent();
  if (consent !== "unset") return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[70] p-3 sm:p-4"
      style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
      role="dialog"
      aria-label="Analytics consent"
      data-testid="consent-banner"
    >
      <div className="pointer-events-auto mx-auto max-w-xl rounded-2xl border border-white/12 bg-background/95 p-4 shadow-2xl backdrop-blur-2xl">
        <p className="text-sm font-semibold text-primary">Help new music find the right ears</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Analytics is <span className="font-medium text-foreground">off until you allow it</span>.
          No ads, no age/gender/interests, and no Google signals.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          If you allow it, Google Analytics helps us see which features work — so artists can learn
          what&rsquo;s connecting and how to reach more listeners. You can change your mind any
          time.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={acceptAnalytics}
            data-testid="button-consent-accept"
            className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90"
          >
            Allow analytics
          </button>
          <button
            type="button"
            onClick={declineAnalytics}
            data-testid="button-consent-decline"
            className="rounded-lg border border-white/15 px-3 py-2 text-sm font-medium text-foreground transition hover:bg-white/5"
          >
            No thanks
          </button>
          <Link
            href="/privacy"
            className="ml-auto text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
            data-testid="link-consent-privacy"
          >
            What we collect
          </Link>
        </div>
      </div>
    </div>
  );
}
