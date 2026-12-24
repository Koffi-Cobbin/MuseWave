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
        MuseWave stores the data needed to run the service and give artists and creators
        statistics about how their music is discovered. Optional Google Analytics 4 is strictly
        opt-in: nothing is loaded or sent to Google until you allow it.
      </p>

      <h2 className="mt-8 text-base font-semibold">Optional analytics</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Google Analytics 4 helps us understand how the app is discovered and used. It stays off
        unless you explicitly turn it on.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/4 p-4">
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

      <h2 className="mt-8 text-base font-semibold">Service data &amp; creator stats (always on)</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        To run MuseWave and show artists and creators how their music is being discovered, we
        process the following service data. This is separate from optional Google Analytics and
        continues if you decline it.
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          Account details and the content you create: uploads, albums, playlists, likes, follows,
          comments and shares.
        </li>
        <li>
          Listening and download records: qualified plays (verified after 30 seconds of listening),
          completion and replay data, and downloads. These power creator statistics such as what
          connects with listeners and where interest drops off. Anonymous listeners are counted
          without an account; when you are signed in, these records are linked to your account.
        </li>
        <li>
          Daily aggregate operation counts, such as how often features and API routes are used.
          These counters contain no user IDs, IP addresses, device identifiers, content IDs,
          request bodies or query strings.
        </li>
      </ul>
      <p className="mt-2 text-sm text-muted-foreground">
        Depending on the data, this processing is necessary to provide the service you request or
        based on our legitimate interest in operating, securing and improving MuseWave. It is not
        used for advertising or cross-site tracking. New play and download records do not store raw
        IP addresses or user agents by default.
      </p>

      <h2 className="mt-8 text-base font-semibold">What optional analytics collects</h2>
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
      <p className="mt-2 text-sm text-muted-foreground">
        If you decline or withdraw consent, no Google requests, cookies or analytics hits are made.
      </p>

      <h2 className="mt-6 text-base font-semibold">What is never sent to Google Analytics</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Your name, e-mail address, username, password, tokens or any account identifier.</li>
        <li>Age, gender, interests, or advertising/remarketing data. Google signals is off.</li>
        <li>Precise location, contacts, microphone audio or uploaded file contents.</li>
      </ul>

      <h2 className="mt-6 text-base font-semibold">How long it is kept</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Service data is kept while needed to operate MuseWave and provide creator statistics, or as
        required by law. Daily aggregate operation counts contain no personal identifiers. Optional
        analytics data is retained in Google Analytics for 14 months; if a BigQuery export is
        enabled for reconciliation, it uses the same 14-month retention. Consent can be withdrawn
        at any time on this page; withdrawing also removes the analytics cookies from this browser.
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
