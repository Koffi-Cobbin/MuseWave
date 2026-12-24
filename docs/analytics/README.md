# MuseWave — GA4 readiness audit & verification

**Last reviewed:** 2026-12-24 (first-party aggregate measurement added; GA4 live evidence remains through 2026-12-17)
**Initial audit date:** 2026-12-13  
**Scope:** web app (React SPA + PWA), free MVP (no payments/subscriptions), global audience, strict opt-in consent everywhere.  
**Backend:** separate Django API (`https://kofficobbin.pythonanywhere.com`; source in `Backend/`), not hosted by this frontend.  
**Hosting:** Firebase Hosting project `muse-wave` (`muse-wave.web.app`), SPA rewrite to `/index.html`.

> **Current status summary (2026-12-24):** Production GA4 is **live and verified** through 2026-12-17: consent gate, GTM container `GTM-T3DZB93N` Version 2, GA4 stream `G-M68ZW4NXEG`, Admin API settings, Realtime receipt, and 1:1 GA qualified-stream ↔ backend `Play` parity all pass. **Complementary first-party measurement was implemented 2026-12-24:** anonymous daily API route counters cover all visitors (including decliners), new `Play`/`Download` rows omit raw IP/UA by default, legacy IP/UA can be scrubbed with `manage.py scrub_client_metadata`, and `/privacy` separates always-on service data from optional GA4. GA4 remains strictly opt-in and is treated as **partial** (consented acquisition/geo/device/page/search/funnel only); see [`FIRST_PARTY_MEASUREMENT.md`](./FIRST_PARTY_MEASUREMENT.md). The overall GA4 verdict is still **NO-GO for strict GA4 readiness** only because owner-dependent items remain open: BigQuery export/billing, a ≥50-stream production cohort for ±2% parity, visits vs CDN/server logs, mobile device verification, legal/LIA sign-off, and rate limiting on the public play endpoint. Details and evidence are below and in [`OWNER_ACTIONS_2026-12-15.md`](./OWNER_ACTIONS_2026-12-15.md).

> **2026-12-13 update (local execution):** The GA4 property was audited through the Admin API after enabling it: Google Signals **disabled**, retention **14 months**, enhanced measurement reported **off** (later contradicted by the 2026-12-16 live automatic `page_view`), **11 custom dimensions + 4 custom metrics** registered, and the **8 required key events** created. Two UI-created accounts were reconciled against a local Django DB; both produced `sign_up` and `track_qualified_stream`, but only the account that switched tracks after the 30s threshold produced a backend `Play` row. BigQuery export, sessions-vs-CDN, mobile, and legal decisions remain blocked. Full evidence: [`LOCAL_RECONCILIATION_2026-12-13.md`](./LOCAL_RECONCILIATION_2026-12-13.md).
>
> **2026-12-15 update (verified play measurement v2):** The backend writes a `Play` when **verified listening** crosses the threshold (30s, or half the duration for tracks ≤60s), then upserts it by `clientPlayId` on switch/end/pagehide. Seeking to the threshold does not count; genuine repeat listening mints a new instance and a new row. A tab closed after the threshold produced 1 GA qualified stream and **1** backend row (`listened=36.51s`); a switch produced 1 row (`201` create + `200` update, `listened=35.48s`). BigQuery export, sessions-vs-CDN, mobile, and legal decisions are still open — see [`OWNER_ACTIONS_2026-12-15.md`](./OWNER_ACTIONS_2026-12-15.md) for the exact steps and evidence to return.
>
> **2026-12-16 live update:** the deployed site (`index-DROSpRlc.js`) passes the consent gate, emits `mw_traffic` and the qualified-stream params on the wire, and now persists anonymous plays: `201` then `200`, one `Play` row, `user_id=null`, `Track.plays +1`. The remaining P0s are GA4 API access (`403` for the service account; both Firebase CLI OAuth accounts lack Analytics scopes), enhanced measurement still producing an automatic `page_view`, and the unregistered `mw_traffic` dimension. See [`reconciliation-live-2026-12-16.json`](../../reconciliation-live-2026-12-16.json).
>
> **2026-12-17 update — GTM live, GA4 receipt verified (EXECUTED):** the new GTM container **`GTM-T3DZB93N`** was imported and **Version 2 published** (2026-12-17 09:22 UTC; 2 Google tags, 1 custom-event trigger, 2 settings, 21 Data Layer variables). The GA4 config tag (`G-M68ZW4NXEG`) has `send_page_view=false`, the event tag forwards `{{Event}}` + 21 event parameters, both tags require `analytics_storage`, and GTM's automatic event detection + user-provided-data collection are disabled. The frontend now loads `gtm.js?id=GTM-T3DZB93N` only after Accept and pushes plain `dataLayer` events; deployed bundle `index-CfCijrXT.js`. Live run **`f750f01d-04a8-4620-b065-03f5c13c24ad`** (evidence [`reconciliation-live-2026-12-17.json`](../../reconciliation-live-2026-12-17.json)): pre-consent **0** Google requests / **0** `_ga` cookies; after Accept the wire carried 1 each of `page_view`, `search`, `track_play`, `track_qualified_stream` (30s) and `listen_time`, with all expected `ep.*`/`epn.*` params; GA4 Realtime delta was **1** `track_play` and **1** `track_qualified_stream`; backend had **1** `Play` row for the same `clientPlayId`, `Track.plays` **+1** (9), `201` then `200`, `listened_seconds=33.06`. Fresh Admin API audit (`ga4-audit-output.json`, `errors=[]`) confirms Signals off, 14-month retention, enhanced measurement off, **11 custom dimensions + 4 custom metrics** active (`mw_traffic` present; `traffic_type` archived). `purchase` is a non-deletable GA4 default key event; no app/GTM payment or ecommerce tracking is enabled. **Remaining unverified:** ±2% over ≥50 production streams (1:1 live run is N=1), visits vs CDN/server logs, mobile devices, BigQuery export, legal/privacy decisions, rate limiting. Standard reports show populated custom params for earlier external events; latest test-tagged events are verified on the wire + Realtime (standard report processing is delayed).

## TL;DR — go / no-go

| Question | Status today | Why | What flips it to GO |
|---|---|---|---|
| 1. Audience (visitors, new vs returning, DAU/WAU/MAU) | **PARTIAL — GA4 receipt verified live** | `G-M68ZW4NXEG` receives events through GTM (`page_view` / `session_start` / `first_visit` confirmed in Realtime; Admin + Data API work with the service account). Report-level 24h confirmation and CDN visit comparison remain pending. | Let a full reporting day settle and confirm standard reports; add a visit log source. |
| 2. Location & tech (country, city, device, browser, language) | **PARTIAL — derived by GA4** | Realtime showed country `Ghana` for the test probe; wider spot-check of 5 VPN exits not run. | Spot-check 5 VPN exits (see manual script in `VERIFICATION_REPORT.md`). |
| 3. Acquisition (source/medium/campaign, UTM) | **PARTIAL** | Client sends normalized URL/referrer; no UTM-tagged production link tested yet. | Launch one UTM-tagged link and verify in Traffic acquisition. |
| 4. Engagement (sign-up, login, search, play, skip, qualified stream, like, playlist, share, listening time, retention) | **PASS for live 1:1 receipt; cohort ±2% pending** | Live run: `page_view`, `search`, `track_play`, `track_qualified_stream` (30s) and `listen_time` all reached GA4 Realtime with params; 1 qualified stream = 1 backend `Play`, `Track.plays +1`; wire and GA4 delta match 1:1. | Repeat for a ≥50-stream cohort and compare against backend/BigQuery; sign-up/login/like/playlist flows still need staging accounts. |
| Privacy check | **CONDITIONAL PASS (client + property) / legal open** | Verified live: 0 Google requests/`_ga` cookies before consent, after decline (Playwright) and after withdrawal; Signals off, 14-month retention, enhanced measurement off, 11 custom dimensions + 4 metrics active (`mw_traffic`), GTM auto-events + user-provided data off. | Add consent receipts + deletion runbook; lawyer review; no BigQuery link yet. |

**Do not treat GA4 reports as proof.** The only acceptable evidence chain for GA4 is: captured network/SDK payload → BigQuery export → backend records/logs. GA4 UI is a reporting layer.

**Primary measurement split (2026-12-24):** backend service/creator records and anonymous daily aggregate counters are the primary engagement source for **all** visitors; GA4 is optional and partial (acquisition, geography, device, page paths, search terms, funnels where consented). Details, data map and draft LIA: [`FIRST_PARTY_MEASUREMENT.md`](./FIRST_PARTY_MEASUREMENT.md) and [`PRIVACY.md`](./PRIVACY.md).

## What already exists vs what must be created

### Exists in this repository
- React/Vite SPA, PWA manifest/service worker registration, Firebase Hosting config (`firebase.json`, `.firebaserc` → `muse-wave`).
- Django API endpoints and play recording (`POST /api/tracks/:id/play` with `duration`, `completed`) documented in `docs/BACKEND_API_DOCUMENTATION.md`.
- Sign-up/login inside `LoginModal`, client-side search on home/discover, HTMLAudioElement playback, likes, playlists, sharing, downloads/offline library, upload/publish.
- **New** consent-gated analytics layer (`client/src/lib/analytics/*`), banner, `/privacy` page, Playwright suite, unit tests (details below).
- **New (2026-12-24)** first-party privacy-preserving measurement in the backend: anonymous `DailyUsageMetric` daily API route/method counters, staff-only `/api/usage/summary`, default IP/UA omission on new Play/Download rows (legacy scrub command), and `/privacy` copy separating service data from optional GA4.
- **New** GA4 web stream **“MuseWave Web - Production”** (`G-M68ZW4NXEG`, stream ID `16534214891`) for `https://muse-wave.web.app`.

### Must be created / completed (blocking)
1. **Deploy** a build with `VITE_GA_MEASUREMENT_ID=G-M68ZW4NXEG` and `VITE_GTM_CONTAINER_ID=GTM-T3DZB93N` and confirm the live site sends hits — **DONE 2026-12-17** (`index-CfCijrXT.js`; 6 collect hits in the live run, 0 before consent).
2. **Property settings:** Google signals **off**, data retention **14 months**, enhanced measurement **off**, 11 custom dimensions + 4 metrics active (`mw_traffic` registered, `traffic_type` archived), 8 required key events — **verified via Admin API on 2026-12-13 and re-verified 2026-12-17** (`ga4-audit-output.json`, `errors=[]`). GTM container `GTM-T3DZB93N` Version 2 is published with `send_page_view=false`, auto-event detection off and user-provided data off; the legacy `purchase` key event is GA4's non-deletable default and no app/GTM ecommerce tracking is enabled.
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

As of 2026-12-17 the service account has `predefinedRoles/admin` on property `569410779` and both Admin API and Data API return `200` (audit `errors=[]`; live reconciliation Realtime report returned rows). The 2026-12-16 `403` is resolved. Never commit or print the key; it lives outside the repo.

## Running the read-only GA4 audit

The script is `script/ga4-audit.mjs`. Keep the service-account key **outside the repository**.

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\ga4-key.json"
node script/ga4-audit.mjs 569410779
```

It prints JSON for: property details, web streams, enhanced-measurement toggles, Google signals, data retention, custom dimensions/metrics, key events, BigQuery links, and the service account's own access binding. Endpoint failures are returned in `errors` instead of aborting the run.

## What was implemented (client contract)

- `gtm.js?id=GTM-T3DZB93N` is **not injected until consent is granted** (stronger than Consent Mode denied). No Google request, no cookie, no hit before Accept. Both `VITE_GA_MEASUREMENT_ID` (kill switch) and `VITE_GTM_CONTAINER_ID` (script) are required, otherwise analytics is a no-op.
- After Accept, app events are plain `dataLayer.push({ event: name, ...params })` objects; the GTM Custom Event trigger `CE - MuseWave analytics events` forwards them through the GA4 Event tag. `gtag()` is used only for consent mode and setup, never for `gtag("event", ...)`.
- GTM config tag `GA4 - MuseWave config` uses `G-M68ZW4NXEG`, `send_page_view=false`, and consent requirement `analytics_storage`; the Event tag maps 21 Data Layer Variables. Container settings disable auto-event detection and user-provided data.
- Decline/withdraw: `ga-disable-<ID>` kill switch, consent update denied, `_ga*` cookie deletion, queue cleared; no further hits.
- SPA `page_view` on every route change (GA4 `send_page_view: false`); landing view re-sent when consent is granted late.
- PII scrubbing: forbidden keys (email, username, user_id, password, token, phone, age, gender, interests, geo…), email/phone redaction in free text, 100-char cap, nested values dropped, URLs stripped to UTM-only, dynamic path segments normalised (`/artist/:slug`, `/playlists/:id`, `/playlists/link/:token`, `/verify-email/:uid/:token`, `/reset-password/:uid/:token`).
- `mw_traffic` (`external|internal|test`) on every event via `?internal=1`, `?test=1`, `localStorage.mw_internal=1`. Renamed from `traffic_type` on 2026-12-16 because gtag silently drops the GA4-managed `traffic_type`; `mw_traffic` is now registered as an event-scoped custom dimension.
- Offline queue (max 50 events, 24h TTL) flushed on reconnect.
- Debug API `window.__mwAnalytics` (state, events, consent controls) and `?ga_debug=1` → DebugView (passed to GTM via `debug_mode`).
- Analytics disabled in dev/build unless `VITE_GA_ALLOW_DEV=1`; requires valid-looking `G-…` and `GTM-…` IDs.

See `GA4_MEASUREMENT_SPEC.md` for events/params/settings, `FIRST_PARTY_MEASUREMENT.md` for the backend counters/IP-UA minimization model and draft LIA, `PRIVACY.md` for the data map and lawyer flags, `VERIFICATION_REPORT.md` for evidence/unverified items, `DASHBOARD.md` for the reporting spec.

## Defects ranked by impact

| # | Severity | Defect | Impact / fix |
|---|---|---|---|
| 1 | **FIXED 2026-12-17** | GTM container `GTM-T3DZB93N` Version 2 is live and the frontend bundle `index-CfCijrXT.js` loads it after consent. GA4 Admin/Data API access works with the service account (`errors=[]`); live Realtime receipt confirmed `page_view`, `search`, `track_play`, `track_qualified_stream` and `listen_time`. | Remaining: standard report settling, ≥50-stream cohort, and CDN visit logs. |
| 2 | **FIXED 2026-12-16** | Anonymous listeners are now recorded. The production harness received `201` then `200`, one row, `user_id=null`, and `Track.plays +1`; the old `401` is gone. | Rate limiting / IP throttling is still missing, so the public endpoint can inflate `plays`. |
| 3 | **FIXED 2026-12-15 (v2); live parity PASS 2026-12-17** | Backend records a `Play` at verified-listening threshold and upserts by `clientPlayId`; repeats mint new instances. Live run `f750f01d…`: 1 qualified stream in GA4 Realtime = 1 `Play` row = `Track.plays +1` (`listened_seconds=33.06`). | ±2% over a ≥50-stream cohort against backend/BigQuery is still pending. |
| 4 | **P1** | Firebase Hosting exposes no per-request/CDN access logs. | “GA sessions vs CDN logs ±10%” is impossible today. Add Cloudflare/proxy or a backend request log; otherwise use API request counts as a lower bound only. |
| 5 | **FIXED 2026-12-17** | Admin API re-audit: Signals **off**, retention **14 months**, enhanced measurement **off**, 11 custom dimensions + 4 metrics active (`mw_traffic` present, `traffic_type` archived). GTM config tag sets `send_page_view=false`; auto-event detection and user-provided data are off; live run had one tagged `page_view` and zero untagged page-views. | Legacy `purchase` key event is a non-deletable GA4 default; no app/GTM ecommerce/payment tracking exists. |
| 6 | **P1** | Consent decision lives only in `localStorage`; no server-side consent receipt. | Weak proof of consent; cannot demonstrate who consented when. Add an append-only consent log. |
| 7 | **MITIGATED 2026-12-24** | Backend now records anonymous daily aggregate API route/method counts for all visitors (including decliners) in `DailyUsageMetric`; no user IDs, IP, UA, content IDs, bodies or query strings are stored. Staff read via `GET /api/usage/summary`; admin is read-only. | Server-side API/operational usage and play/download creator stats are now measurable without analytics consent. Still not a CDN visit log (defect 4) and does not capture client-only interactions; rate limiting and legal/LIA sign-off remain open. |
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
- **Anyone who declined.** Invisible in GA4 by design; backend aggregate counters and service/creator records now measure API usage and plays for all visitors, but GA4 cannot report on decliners' geography, pages, search or funnels.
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
| Unit tests (`vitest`) — re-run 2026-12-17 | **92 passed** (9 files; playback tracker + PII scrub, URL/path normalisation, consent store, client gating) |
| Playwright (`e2e/analytics.spec.ts`) — re-run 2026-12-17 | **11 passed, 2 skipped** (real-property smoke needs `E2E_GA_ID`+`E2E_GTM_ID`; playback needs `E2E_TRACK_URL`). Covers no pre-consent requests, decline+reload, Accept→GTM, withdraw+cookie clear, SPA views, search/PII, offline queue, ad-blocker resilience. |
| GA4 Admin API audit — 2026-12-17 | **PASS** — `errors=[]`; Signals disabled; 14-month retention; enhanced measurement off; 11 event-scoped custom dimensions + 4 metrics active (`mw_traffic` included); 8 required key events. `ga4-audit-output.json`. |
| GTM publish — 2026-12-17 | **PASS** — `GTM-T3DZB93N` Version 2 published 09:22 UTC; 2 tags (`GA4 - MuseWave config`, `GA4 - MuseWave events`), trigger `CE - MuseWave analytics events`, 21 Data Layer variables, 2 settings (`ogt_auto_events=false`, `ogt_1p_data_v2=false`); live `gtm.js` contains `G-M68ZW4NXEG`. |
| Production bundle — 2026-12-17 | **PASS** — `index-CfCijrXT.js` contains `GTM-T3DZB93N`, `G-M68ZW4NXEG`, and `googletagmanager.com/gtm.js`; `npm run build` passed (3155 client modules); `npm run check` only 7 pre-existing errors. |
| Deployed live reconciliation (`f750f01d…`) | **PASS** — 0 Google requests/`_ga` cookies pre-consent; 6 `/g/collect` hits after Accept (`page_view`, `search`, `track_play`, `track_qualified_stream`, `user_engagement`, `listen_time`); 1 qualified stream and 1 `track_play` delta in GA4 Realtime; `mw_traffic=test`, `track_id`, `played_seconds=30`, `threshold_seconds=30`, `seconds=34`, `reason=pagehide` on the wire. |
| Live anonymous Play | **PASS** — `201` then `200`; 1 row for `clientPlayId` (`user_id=null`, `listened_seconds=33.06`, `play_instance=1`); `Track.plays` 9 (`+1`). |
| Repeat plays (unit + live cumulative) | **Unit PASS**; repeated live runs each incremented `Track.plays` by 1 and created one new `Play` row per instance. |
| Intentional break | **Caught** — renaming `page_view` made the SPA test fail (`Received: 0`); revert returned it to PASS |
| No Google request/cookie pre-consent | **Pass** (live 2s observation) |
| Decline + reload | **Pass** — still zero requests/cookies |
| Accept | **Pass** — `gtm.js` requested, landing `page_view` sent via event tag, state granted |
| Withdrawal | **Pass** — cookies removed, `dispatched` unchanged after navigation |
| SPA page views | **Pass** — `/` then `/discover` without reload |
| Search debounce + PII | **Pass** — one event, term redacted |
| Internal/test tagging | **Pass (wire + custom dimension)** — `ep.mw_traffic=test` on all app events; page-view tag coverage pass (no untagged page_view in live run) |
| Standard report params | **Pass for registered defs** — Data API standard report showed populated `mw_traffic`, `track_id`, `reason`, `played_seconds`, `threshold_seconds`, `seconds` for earlier external events; latest test-tagged run is verified on wire + Realtime (standard processing delayed). |
| First-party aggregate measurement — 2026-12-24 | **PASS locally** — backend `manage.py check` clean; migration `0013_dailyusagemetric` applied locally; 9 Django tests pass (metadata default-off, serializers omit IP/UA, aggregate increments, middleware route counting, ignored polling endpoints, staff-only summary/date validation); legacy scrub run locally (8 Play rows cleared, 0 Download rows; dry-run now 0). Production still needs deploy + scrub command + monitoring. |
| Remaining UNVERIFIED | ±2% over ≥50 streams; visits vs CDN/server logs; mobile script; BigQuery export (billing off); legal/LIA/consent receipts/deletion; rate limiting on public play endpoint; live location spot-check; production first-party deploy/scrub. |

Full detail and the manual mobile script: `VERIFICATION_REPORT.md`.
