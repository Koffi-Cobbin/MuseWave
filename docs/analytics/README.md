# MuseWave — GA4 readiness audit & verification

**Date:** 2026-12-13  
**Scope:** web app (React SPA + PWA), free MVP (no payments/subscriptions), global audience, strict opt-in consent everywhere.  
**Backend:** external Django API (`https://kofficobbin.pythonanywhere.com`), not in this repository.  
**Hosting:** Firebase Hosting project `muse-wave` (`muse-wave.web.app`), SPA rewrite to `/index.html`.

> **2026-12-13 update (local execution):** The GA4 property was audited through the Admin API after enabling it: Google Signals **disabled**, retention **14 months**, enhanced measurement reported **off** (later contradicted by the 2026-12-16 live automatic `page_view`), **11 custom dimensions + 4 custom metrics** registered, and the **8 required key events** created. Two UI-created accounts were reconciled against a local Django DB; both produced `sign_up` and `track_qualified_stream`, but only the account that switched tracks after the 30s threshold produced a backend `Play` row. BigQuery export, sessions-vs-CDN, mobile, and legal decisions remain blocked. Full evidence: [`LOCAL_RECONCILIATION_2026-12-13.md`](./LOCAL_RECONCILIATION_2026-12-13.md).
>
> **2026-12-15 update (verified play measurement v2):** The backend writes a `Play` when **verified listening** crosses the threshold (30s, or half the duration for tracks ≤60s), then upserts it by `clientPlayId` on switch/end/pagehide. Seeking to the threshold does not count; genuine repeat listening mints a new instance and a new row. A tab closed after the threshold produced 1 GA qualified stream and **1** backend row (`listened=36.51s`); a switch produced 1 row (`201` create + `200` update, `listened=35.48s`). BigQuery export, sessions-vs-CDN, mobile, and legal decisions are still open — see [`OWNER_ACTIONS_2026-12-15.md`](./OWNER_ACTIONS_2026-12-15.md) for the exact steps and evidence to return.
>
> **2026-12-16 live update:** the deployed site (`index-DROSpRlc.js`) passes the consent gate, emits `mw_traffic` and the qualified-stream params on the wire, and now persists anonymous plays: `201` then `200`, one `Play` row, `user_id=null`, `Track.plays +1`. The remaining P0s are GA4 API access (`403` for the service account; both Firebase CLI OAuth accounts lack Analytics scopes), enhanced measurement still producing an automatic `page_view`, and the unregistered `mw_traffic` dimension. See [`reconciliation-live-2026-12-16.json`](../../reconciliation-live-2026-12-16.json).

## TL;DR — go / no-go

| Question | Status today | Why | What flips it to GO |
|---|---|---|---|
| 1. Audience (visitors, new vs returning, DAU/WAU/MAU) | **CONDITIONAL / receipt blocked** | The deployed stream `G-M68ZW4NXEG` emits hits, but GA4 Data/Admin API returns `403`, so report rows cannot be confirmed. | Restore GA4 API access and confirm DebugView/report rows for 24h. |
| 2. Location & tech (country, city, device, browser, language) | **CONDITIONAL / receipt blocked** | Same collection dependency. GA4 derives these automatically; no custom work needed. | Same as above; spot-check 5 VPN exits. |
| 3. Acquisition (source/medium/campaign, UTM) | **CONDITIONAL / receipt blocked** | Same. Client keeps only campaign parameters in `page_location`; referrer host is sent. | Same + launch at least one UTM-tagged link and verify in Traffic acquisition. |
| 4. Engagement (sign-up, login, search, play, skip, qualified stream, like, playlist, share, listening time, retention) | **CONDITIONAL (live 1:1, no receipt)** | Core events are instrumented and verified in the browser; the live run produced 1 GA qualified stream / 1 backend `Play` with `Track.plays +1`. GA4/BigQuery receipt is still blocked, so ±2% over ≥50 plays is unverified. | Restore GA4 access/export, then repeat the ±2% reconciliation for ≥50 sessions. |
| Privacy check | **CONDITIONAL PASS (client) / NO-GO (property + legal)** | Verified: zero Google requests and zero `_ga` cookies before consent, after refusal and after withdrawal. Earlier Admin API checks verified Signals off, 14-month retention, 11 dimensions + 4 metrics, and 8 key events. **Enhanced measurement is contradicted** by the live automatic `page_view`; `mw_traffic` is not registered. Not verified: BigQuery deletion, consent receipts, DPA, lawyer sign-off. | Turn off enhanced measurement, register `mw_traffic`, add consent receipts + deletion runbook, legal review. |

**Do not treat GA4 reports as proof.** The only acceptable evidence chain is: captured network/SDK payload → BigQuery export → backend records/logs. GA4 UI is a reporting layer.

## What already exists vs what must be created

### Exists in this repository
- React/Vite SPA, PWA manifest/service worker registration, Firebase Hosting config (`firebase.json`, `.firebaserc` → `muse-wave`).
- Django API endpoints and play recording (`POST /api/tracks/:id/play` with `duration`, `completed`) documented in `docs/BACKEND_API_DOCUMENTATION.md`.
- Sign-up/login inside `LoginModal`, client-side search on home/discover, HTMLAudioElement playback, likes, playlists, sharing, downloads/offline library, upload/publish.
- **New** consent-gated analytics layer (`client/src/lib/analytics/*`), banner, `/privacy` page, Playwright suite, unit tests (details below).
- **New** GA4 web stream **“MuseWave Web - Production”** (`G-M68ZW4NXEG`, stream ID `16534214891`) for `https://muse-wave.web.app`.

### Must be created / completed (blocking)
1. **Deploy** a build with `VITE_GA_MEASUREMENT_ID=G-M68ZW4NXEG` and confirm the live site sends hits — **DONE 2026-12-16** (`index-DROSpRlc.js`; 6 collect hits in the live run, 0 before consent).
2. **Property settings:** Google signals **off**, data retention **14 months**, key events — **verified via Admin API on 2026-12-13**. **Enhanced measurement is contradicted** by the 2026-12-16 automatic `page_view`; the Admin API re-check is blocked by 403. `mw_traffic` must be registered and `traffic_type` archived. Ads personalization and internal-traffic filters still need a UI check.
3. **BigQuery export** + GCP project + service account (BigQuery Data Viewer) for verification/reconciliation. **Blocker:** billing disabled, no link, location undecided.
4. **Firebase build/preview env** so production builds never depend on a developer `.env` (the Vite `envDir` fix now reads the root `.env` locally).
5. **Staging/preview URL** for the break-an-event test and mobile verification.
6. **Backend read access** (Django admin or DB/CSV export) for `User` and `Play` records; server logs — **DONE locally**; production access still needed.
7. **A visit log source** (Cloudflare/proxy or a backend `/collect` endpoint) — Firebase Hosting does not expose per-request access logs; without this, “GA sessions vs CDN logs” cannot be measured.
8. **Consent receipts** (server-side append-only log) and a deletion runbook; legal review of privacy text, transfers, children/minors.

### GA4 service-account access note

The GA4 **Add users** form rejects service-account emails with “This email doesn't match a Google Account.” This is a UI validation bug. Add the service account through the Admin API instead:

```json
POST /v1beta/properties/PROPERTY_ID/accessBindings
{
  "user": "SERVICE_ACCOUNT_EMAIL",
  "roles": ["predefinedRoles/admin"]
}
```

The binding is active even though the UI does not list it. Use `predefinedRoles/viewer` for reporting-only access; the settings audit needs `predefinedRoles/admin` (remove it after the audit).

As of 2026-12-16 the current service-account key returns `403`. The two Firebase CLI OAuth accounts were also probed and cannot substitute: their scopes are limited to `cloud-platform`/`firebase`/`userinfo`, and GA4 returns `ACCESS_TOKEN_SCOPE_INSUFFICIENT`. Restore access by re-adding the service account or granting a GA4-capable owner account the `analytics.edit` scope.

## Running the read-only GA4 audit

The script is `script/ga4-audit.mjs`. Keep the service-account key **outside the repository**.

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\ga4-key.json"
node script/ga4-audit.mjs 569410779
```

It prints JSON for: property details, web streams, enhanced-measurement toggles, Google signals, data retention, custom dimensions/metrics, key events, BigQuery links, and the service account's own access binding. Endpoint failures are returned in `errors` instead of aborting the run.

## What was implemented (client contract)

- `gtag.js` is **not injected until consent is granted** (stronger than Consent Mode denied). No Google request, no cookie, no hit before Accept.
- Decline/withdraw: `ga-disable-<ID>` kill switch, consent update denied, `_ga*` cookie deletion, queue cleared; no further hits.
- SPA `page_view` on every route change (GA4 `send_page_view: false`); landing view re-sent when consent is granted late.
- PII scrubbing: forbidden keys (email, username, user_id, password, token, phone, age, gender, interests, geo…), email/phone redaction in free text, 100-char cap, nested values dropped, URLs stripped to UTM-only, dynamic path segments normalised (`/artist/:slug`, `/playlists/:id`, `/playlists/link/:token`, `/verify-email/:uid/:token`, `/reset-password/:uid/:token`).
- `mw_traffic` (`external|internal|test`) on every event via `?internal=1`, `?test=1`, `localStorage.mw_internal=1`. Renamed from `traffic_type` on 2026-12-16: gtag silently drops the GA4-managed `traffic_type` parameter, so it never reached the wire.
- Offline queue (max 50 events, 24h TTL) flushed on reconnect.
- Debug API `window.__mwAnalytics` (state, events, consent controls) and `?ga_debug=1` → DebugView.
- Analytics disabled in dev/build unless `VITE_GA_ALLOW_DEV=1`; requires a valid-looking `G-…` ID.

See `GA4_MEASUREMENT_SPEC.md` for events/params/settings, `PRIVACY.md` for the data map and lawyer flags, `VERIFICATION_REPORT.md` for evidence/unverified items, `DASHBOARD.md` for the reporting spec.

## Defects ranked by impact

| # | Severity | Defect | Impact / fix |
|---|---|---|---|
| 1 | **P0** | GA4 stream exists (`G-M68ZW4NXEG`) and the live bundle was confirmed on 2026-12-16, but GA4 receipt is still blocked by a `403` for the rotated service-account principal. Both Firebase CLI OAuth accounts lack Analytics scopes, so they cannot substitute. A build without the env var is a silent no-op. | No reports until API access is restored; re-add the service account or grant an owner OAuth account Analytics scope, then confirm DebugView/BigQuery. |
| 2 | **FIXED 2026-12-16** | Anonymous listeners are now recorded. The production harness received `201` then `200`, one row, `user_id=null`, and `Track.plays +1`; the old `401` is gone. | Rate limiting / IP throttling is still missing, so the public endpoint can inflate `plays`. |
| 3 | **FIXED 2026-12-15 (v2)** | Backend recorded a play only on track change/end, so a tab closed at 35s produced a GA qualified stream with no backend row. The first fix recorded at 30s but used media position; v2 credits verified listening and treats repeats as new instances. | Close-tab and switch runs each produced exactly one row with `listened_seconds`; repeats are unit-verified. Production ±2% still needs BigQuery receipt. |
| 4 | **P1** | Firebase Hosting exposes no per-request/CDN access logs. | “GA sessions vs CDN logs ±10%” is impossible today. Add Cloudflare/proxy or a backend request log; otherwise use API request counts as a lower bound only. |
| 5 | **P1** | Property-level settings were verified on 2026-12-13: Signals **off**, retention **14 months**, 11 dimensions + 4 metrics, 8 key events. **Enhanced measurement is contradicted:** the 2026-12-16 live run shows an automatic `page_view` with raw URL/empty title and no app params (reproduced with the real ID, not a fake ID). Ads personalization and internal-traffic filters still need a UI check. | Verify and turn off enhanced measurement (page views/history changes); otherwise page views are double-counted. |
| 6 | **P1** | Consent decision lives only in `localStorage`; no server-side consent receipt. | Weak proof of consent; cannot demonstrate who consented when. Add an append-only consent log. |
| 7 | **P1** | Decliners/withdrawers produce no data at all and no server-side counter. | Total visits and opt-in rate cannot be measured; GA underestimates traffic. Needs server-side counter (privacy-preserving). |
| 8 | **P2** | `track_skip` fires on every next/previous, including after >30s or completion. | Skip rate inflated unless filtered by `played_seconds < 30`; define in dashboard. |
| 9 | **P2** | Offline/background: queue is bounded (50/24h); iOS/Android may suspend JS while audio plays in background. | Under-counted `listen_time`/qualified streams and lost events after long offline sessions. |
| 10 | **P2** | Not instrumented: `playback_error`, follow/unfollow, email verification, PWA install. | Engagement gaps; listed in spec for a follow-up. |
| 11 | **P2** | Search terms are free text; only email/phone are redacted. Names/addresses/special-category words can still be sent. | Privacy residual risk; consider hashing terms or dropping them (lawyer decision). |
| 12 | **P2** | Test traffic separation is query-time only (`mw_traffic`); GA4 data filters support internal **IP** filters, not custom parameters. | Test events remain in standard reports unless a filter/audience is applied; use BigQuery or a separate test stream. |
| 13 | **P3** | Multiple devices/browsers count as different users; no `user_id` (by design). | Cross-device journeys and true unique humans are unknowable. |
| 14 | **P3** | Ad blockers, ITP/ETP, Safari cookie expiry, in-app browsers stripping referrers. | Under-counting and inflated “direct”; unavoidable, must be stated in reports. |
| 15 | **P3** | Repo has pre-existing TypeScript errors in `artist.tsx`, `dashboard.tsx`, `verify-email.tsx`; `npm run check` exits 1. | Build still passes (esbuild); not caused by analytics. |

## What GA4 cannot tell you

- **Unique people.** It counts browser/client IDs, not humans. Same person on phone + laptop = 2 users; clearing cookies or Safari ITP = new user.
- **Anyone who declined.** By design they are invisible; with Google signals off there is no modeling to fill the gap.
- **Identity.** No names, emails, usernames or account IDs are sent. No cross-device or logged-in vs anonymous stitching.
- **Precise location.** City-level IP geolocation; VPNs/proxies distort it.
- **Offline behaviour.** No hits while offline; only queued events (≤24h) survive. Background listening time is approximate.
- **Why.** No qualitative reason for skips, searches or exits.
- **Bots/fraud.** GA4 filters some, not all; internal/test separation depends on configuration.
- **Server truth.** GA4 can be sampled/thresholded in some reports; BigQuery export is the reliable event log, but it still only contains events the client sent.
- **Referrers from in-app browsers.** WhatsApp/Instagram/TikTok often strip referrers → “direct/none”, not the real source; UTM links are the fix.
- **PWA installs / email verification / follows.** Not sent today (see defect 10).

## Evidence summary (executed)

| Check | Result |
|---|---|
| Repo audit before change | No gtag/GTM/Firebase Analytics/dataLayer, no consent UI, no privacy page |
| Unit tests (`vitest`) | **92 passed** (9 files; includes playback tracker + PII scrub, URL/path normalisation, consent store, client gating) |
| Playwright (`e2e/analytics.spec.ts`) | **11 passed, 2 skipped** by default (real-property smoke needs `E2E_GA_ID`; playback needs `E2E_TRACK_URL`) |
| Real-property smoke (`E2E_GA_ID=G-M68ZW4NXEG`) | **1 passed** — gtag loaded, `google-analytics.com/g/collect` received (`en=page_view`, `tid=G-M68ZW4NXEG`), `_ga` cookies set, state `traffic=test` |
| Production bundle | **Pass** — built with the real ID, `enabled=true`, `debug=false`; **zero** Google requests/`_ga` cookies before Accept, collect hit after Accept |
| Deployed live smoke (`44dbf425…`) | **Pass** — 0 Google requests pre-consent; 6 collect hits after Accept; 1 `track_play`, 1 `track_qualified_stream` at 31.3s; `mw_traffic=test` on app events |
| Live anonymous Play | **Pass** — `201` then `200`; 1 row (`user_id=null`, `listened_seconds=33.18`); `Track.plays +1` |
| Intentional break | **Caught** — renaming `page_view` made the SPA test fail (`Received: 0`); revert returned it to PASS |
| No Google request/cookie pre-consent | **Pass** (1.5s observation window) |
| Decline + reload | **Pass** — still zero requests/cookies |
| Accept | **Pass** — gtag script requested, landing `page_view` sent, state granted |
| Withdrawal | **Pass** — cookies removed, `dispatched` unchanged after navigation |
| SPA page views | **Pass** — `/` then `/discover` without reload |
| Search debounce + PII | **Pass** — one event, term redacted |
| Internal/test tagging | **Pass (wire)** — app events send `ep.mw_traffic=test`; the automatic enhanced-measurement `page_view` does not, and GA4 dimension registration is pending |
| Production build command | **Pass** (`npm run build`, 3154 modules) |
| DebugView / reports / BigQuery / ±2% receipt / location / mobile | **UNVERIFIED** — GA4 Data/Admin API 403; BigQuery billing disabled; no CDN logs; no mobile devices |

Full detail and the manual mobile script: `VERIFICATION_REPORT.md`.
