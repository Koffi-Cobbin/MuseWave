import { Link } from "wouter";
import { ArrowLeft, BarChart3, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  acceptAnalytics,
  declineAnalytics,
  withdrawAnalyticsConsent,
} from "@/lib/analytics/client";
import { useAnalyticsConsent } from "@/lib/analytics/useAnalyticsConsent";

export default function Privacy() {
  const consent = useAnalyticsConsent();
  const status =
    consent === "granted"
      ? "Analytics is on"
      : consent === "denied"
        ? "Analytics is off (you declined)"
        : "Analytics is off (you have not chosen yet)";

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:py-12" data-testid="privacy-page">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-1.5 text-xs text-muted-foreground transition hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to MuseWave
      </Link>

      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-emerald-400" />
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Privacy &amp; analytics</h1>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        MuseWave uses Google Analytics 4 to understand how the app is used. It is optional and
        strictly opt-in: nothing is loaded or sent until you allow it.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/4 p-4">
        <BarChart3 className="h-4 w-4 text-emerald-400" />
        <span className="text-sm" data-testid="consent-status">{status}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {consent !== "granted" ? (
            <Button size="sm" onClick={acceptAnalytics} data-testid="button-privacy-allow">
              Allow analytics
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              className="border-white/10 bg-white/5"
              onClick={withdrawAnalyticsConsent}
              data-testid="button-privacy-withdraw"
            >
              Turn off analytics
            </Button>
          )}
          {consent === "unset" && (
            <Button
              size="sm"
              variant="secondary"
              className="border-white/10 bg-white/5"
              onClick={declineAnalytics}
              data-testid="button-privacy-decline"
            >
              No thanks
            </Button>
          )}
        </div>
      </div>

      <h2 className="mt-8 text-base font-semibold">What is collected</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Pages viewed and how you arrived (referrer host, campaign parameters such as utm_source).</li>
        <li>Approximate location (country/city derived from your IP), device, browser, operating system and language.</li>
        <li>
          Product actions: sign-up and login (success only), search terms, playback (play, skip,
          qualified stream at 30 seconds, completion, listening time), likes, playlist actions,
          shares, downloads and uploads.
        </li>
        <li>Opaque content IDs (track/playlist identifiers) so we can join usage with our own backend records.</li>
      </ul>

      <h2 className="mt-6 text-base font-semibold">What is never sent</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Your name, e-mail address, username, password, tokens or any account identifier.</li>
        <li>Age, gender, interests, or advertising/remarketing data. Google signals is off.</li>
        <li>Precise location, contacts, microphone audio or uploaded file contents.</li>
      </ul>

      <h2 className="mt-6 text-base font-semibold">How long it is kept</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Analytics data is retained in Google Analytics for 14 months and, for reconciliation, in our
        BigQuery export subject to the same retention policy. Consent can be withdrawn at any time
        on this page; withdrawing also removes the analytics cookies from this browser.
      </p>

      <p className="mt-6 text-xs text-muted-foreground">
        Google Analytics privacy information:{" "}
        <a
          className="underline underline-offset-2 hover:text-foreground"
          href="https://policies.google.com/privacy"
          target="_blank"
          rel="noreferrer"
        >
          policies.google.com/privacy
        </a>
      </p>
    </div>
  );
}
