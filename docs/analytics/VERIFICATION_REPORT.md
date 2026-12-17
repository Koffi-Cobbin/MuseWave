# Verification report — GA4 on MuseWave

Run date: **2026-12-13**, updated **2026-12-17** · Environment: Windows, Node, Chromium (Playwright full build). The default suite uses **fake** IDs `G-TEST000001` / `GTM-TEST0001`; the real-property smoke test runs only when `E2E_GA_ID` and `E2E_GTM_ID` are set. A local **production build** and the deployed Firebase build were both verified with the real stream `G-M68ZW4NXEG` and container `GTM-T3DZB93N`.

Everything below is labelled **EXECUTED** or **UNVERIFIED**. If it was not run, it is not a pass.

> **2026-12-13 follow-up (local execution):** Property settings are now verified via the GA4 Admin API (Google Signals off, 14-month retention, enhanced measurement reported off — later contradicted by the 2026-12-16 automatic `page_view`, 11 custom dimensions + 4 metrics, 8 required key events). Two UI-created accounts were reconciled against the local Django DB. Sign-up dispatch matched backend creation for both; stream reconciliation exposed the 30s backend-recording gap. BigQuery, CDN-log sessions, mobile, and legal items remain unverified. See [`LOCAL_RECONCILIATION_2026-12-13.md`](./LOCAL_RECONCILIATION_2026-12-13.md).
>
> **2026-12-15 follow-up (verified play measurement v2):** `Play.client_play_id` + migration `0011`, then `Play.listened_seconds/position_seconds/play_instance/source/completed_at` + migration `0012`; `create_play` upserts by `clientPlayId`, validates listened time, and increments `plays` atomically. `PlayerBar` now arms an instance on `playing`, credits media-clock deltas that agree with wall time, ignores seeks/pauses, and mints a new instance on loop/repeat. Verified locally: close-tab → 1 qualified stream / 1 Play (`listened=36.51`); switch → 2 POSTs (201 then 200) / 1 row (`listened=35.48`); direct API upsert → 1 row (`completed=true`). `npm test` **92 passed** (9 files), `npx tsc --noEmit` only the 7 pre-existing errors, `manage.py check` clean, migrations `0012` applied. Repeats are unit-verified. GA4/BigQuery receipt is still unverified.
>
> **2026-12-16 live production smoke (EXECUTED on `https://muse-wave.web.app`, bundle `index-DROSpRlc.js`):** raw evidence in [`reconciliation-live-2026-12-16.json`](../../reconciliation-live-2026-12-16.json), final run `44dbf425-3da7-4187-a900-b45e0e062edb`.
>
> | Check | Live result | Evidence |
> |---|---|---|
> | Consent gate | **PASS** | Before Accept: 0 Google requests, 0 `_ga` cookies, `gtagLoaded=false`, consent `unset`. After Accept: 6 `/g/collect` hits. |
> | Play events on the wire | **PASS** | 1 `track_play`, 1 `track_qualified_stream` at 31.3s; `tid=G-M68ZW4NXEG`; `ep.track_id`, `epn.played_seconds=30`, `epn.threshold_seconds=30` present; no email/PII in the hits. |
> | Test/internal tag on the wire | **PARTIAL** | App events carry `ep.mw_traffic=test`. GA4's automatic enhanced-measurement `page_view` has no app params, so the tag is absent there. The custom dimension still needs registration. |
> | Duplicate / unattributed `page_view` | **FAIL (property setting)** | Two `page_view` hits: one automatic hit with raw `?test=1` URL, empty title, no `mw_traffic`; one app hit with normalized URL/title + `mw_traffic`. Reproduced on a local page using the real measurement ID but **not** with a fake ID, so the production stream's enhanced measurement is on despite the earlier audit. |
> | Backend Play row for an anonymous listener | **PASS** | Play POSTs `201` then `200`; exactly **1** row for the instance (`e5109913-5a11-41ea-9110-765315b6ea02`); `user_id=null`; `listened_seconds=33.18`; `Track.plays` 2 (`+1`). The deployed fix is commit `f7bf920` (`AllowAny` + token-only attribution). |
> | GA4 receipt (±2% / event loss) | **UNVERIFIED** | GA4 Data API returned `403 PERMISSION_DENIED` for the service account; Admin API also 403. Both Firebase CLI OAuth accounts were also probed: their tokens lack Analytics scopes and return `ACCESS_TOKEN_SCOPE_INSUFFICIENT`. BigQuery not used (billing disabled). |
>
> The earlier "PASS" labels for `traffic_type` in this report were based on the **client debug state**, not the wire. They are superseded by the 2026-12-16 finding. The app-side fix (`mw_traffic`) is deployed; GA4 dimension registration and the enhanced-measurement setting still need owner access. The earlier backend `401`/not-deployed verdict is superseded by the live `201`/one-row PASS above.
>
> **2026-12-17 live follow-up (GTM container published + GA4 receipt verified):** the new GTM container **`GTM-T3DZB93N`** (account `6438516584`, container `328216882`) was imported into Default Workspace and **Version 2 published** at 2026-12-17 09:22 UTC: 2 Google tags (`GA4 - MuseWave config`, `GA4 - MuseWave events`), 1 custom-event trigger (`CE - MuseWave analytics events`), 21 Data Layer variables, 2 settings (`Manage automatic event detection` and `Allow user-provided data capabilities`, both disabled). The config tag uses `G-M68ZW4NXEG` with `send_page_view=false`; both tags require `analytics_storage`; the event tag sends `{{Event}}` with 21 mapped parameters. The frontend bundle **`index-CfCijrXT.js`** loads `gtm.js?id=GTM-T3DZB93N` only after Accept and pushes plain `dataLayer` events. Raw evidence: [`reconciliation-live-2026-12-17.json`](../../reconciliation-live-2026-12-17.json), run **`f750f01d-04a8-4620-b065-03f5c13c24ad`**.
>
> | Check | 2026-12-17 live result | Evidence |
> |---|---|---|
> | Consent gate | **PASS** | 0 Google requests, 0 `_ga` cookies, `gtagLoaded=false`, consent `unset` before Accept; after Accept 6 `/g/collect` hits. |
> | Events on the wire | **PASS** | `page_view`, `search` (`search_term=Loliwe`, `surface=home`), `track_play` (`track_id`, `autoplay=false`, `offline=false`, `queue_position=0`), `track_qualified_stream` (`played_seconds=30`, `threshold_seconds=30`), `listen_time` (`seconds=34`, `reason=pagehide`), all with `mw_traffic=test` and `tid=G-M68ZW4NXEG`. |
> | Single tagged `page_view` | **PASS** | One `page_view` hit with `ep.mw_traffic=test`; no automatic untagged page_view (config tag `send_page_view=false`, GTM auto-events off). |
> | GA4 Realtime receipt | **PASS** | Before/after delta: `track_play` +1, `track_qualified_stream` +1; Realtime also listed `page_view`, `search`, `listen_time`, `user_engagement` from the run. |
> | Backend parity | **PASS (1:1)** | One `Play` row for `clientPlayId=5e4a6f55-ef91-4778-a2cb-1820fc492d1d`; POSTs `201` then `200`; `user_id=null`; `listened_seconds=33.06`; `play_instance=1`; `Track.plays` 9 (`+1`). Earlier live runs also incremented `Track.plays` by 1 each. |
> | Property settings (fresh Admin API audit) | **PASS** | `errors=[]`; Signals off; 14-month retention; enhanced measurement off; 11 custom dimensions + 4 custom metrics active (`mw_traffic` included, `traffic_type` archived); `purchase` is a non-deletable GA4 default key event but no payment/ecommerce tracking is sent. |
> | Automated checks re-run | **PASS** | `npm test`: 92 passed (9 files); `npm run e2e:analytics`: 11 passed, 2 skipped; `npm run build`: passed (3155 client modules); `npm run check`: only the 7 pre-existing errors in `artist.tsx`/`dashboard.tsx`/`verify-email.tsx`. |
>
> **Bot-filter note:** GA4 drops the default Playwright `HeadlessChrome/...` user agent from Realtime/reports. The live harness now uses a normal desktop Chrome user agent in the browser context; the application code and consent behavior are unchanged. Standard Data API reports were also checked: populated `mw_traffic`, `track_id`, `reason`, `played_seconds`, `threshold_seconds` and `seconds` are visible for earlier external events; the latest `mw_traffic=test` events are verified on the wire + Realtime, while standard report processing for them is still delayed (normal GA4 latency).

## 1. Baseline audit (EXECUTED)

Searched the whole repo for `gtag|GA_MEASUREMENT|measurementId|G-…|googletagmanager|firebase/analytics|logEvent|dataLayer|consent|gdpr|cookie|privacy`.

**Result:** no analytics implementation of any kind, no consent UI, no privacy page. The only matches were unrelated (`dashboard.tsx` copy, `shared/schema.ts` aggregate comment, Express `cookie` dependency). Backend is a separate Django app; this repo only serves the SPA.

## 2. Automated tests (EXECUTED)

### Unit (`vitest`) — 92 passed (9 files)
```bash
npx vitest run
```
The full suite includes the analytics tests below plus the 11 playback-tracker tests. Analytics-specific coverage:
- forbidden identity/credential/special-category keys dropped (`email`, `username`, `user_id`, `password`, `token`, `gender`, `age`, `interests`, `phone`);
- email + phone redaction inside free text;
- strings capped at 100, nested/array/NaN values dropped;
- `page_location` keeps only UTM parameters;
- dynamic paths normalised (`/artist/:slug`, `/playlists/:id`, `/playlists/link/:token`, `/verify-email/:uid/:token`, UTM query preserved);
- consent defaults to `unset`, persists `granted`/`denied`, clears on `unset`, notifies subscribers;
- client refuses to send with no measurement ID / no consent.

### Browser (`Playwright`) — 11 passed, 2 skipped (13 tests)
```bash
npx playwright test e2e/analytics.spec.ts --reporter=list
```
| # | Test | Result |
|---|---|---|
| 1 | Sends nothing before consent (zero Google requests, zero `_ga` cookies, state `unset`, GTM not loaded) | PASS |
| 2 | Declining keeps everything blocked, even after reload | PASS |
| 3 | Accepting loads GTM, re-sends landing `page_view`, `mw_traffic=external` | PASS |
| 4 | Withdrawing removes cookies and stops collection (`dispatched` unchanged on SPA navigation) | PASS |
| 5 | SPA navigation emits one `page_view` per route without reload (`/` → `/discover`) | PASS |
| 6 | Search fires once, debounced, `surface=home`, term intact | PASS |
| 7 | E-mail pasted into search is redacted (`[redacted-email]`) | PASS |
| 8 | Internal/test traffic tagged on every event (`mw_traffic=test`) | PASS |
| 9 | No name/email/token/gender/age/interest keys in sent payloads | PASS |
| 10 | Offline events queued and flushed on reconnect | PASS |
| 11 | Ad blocker killing GTM requests does not crash the app (accepted data loss) | PASS |
| 12 | Real GA4 property receives a test-tagged hit | SKIPPED by default; **PASS** with `E2E_GA_ID=G-M68ZW4NXEG` + `E2E_GTM_ID=GTM-T3DZB93N` (live run 2026-12-17 is the authoritative receipt) |
| 13 | Playback play/skip/qualified events | **SKIPPED** — requires `E2E_TRACK_URL` (covered live by `script/reconcile-live.mjs`) |

**Important:** the default suite uses a fake GA ID, so it proves the **client contract** (script injection, payload shape, consent gating), **not** receipt by a GA4 property. That receipt is covered by test 12 (real ID) and by the production-build check below.

Real-property run:
```powershell
$env:E2E_GA_ID='G-M68ZW4NXEG'; npx playwright test e2e/analytics.spec.ts -g "real property" --reporter=list
```
Observed: `1 passed`; `google-analytics.com/g/collect` hit with `en=page_view` and `tid=G-M68ZW4NXEG`; `_ga` and `_ga_M68ZW4NXEG` cookies set; client state `traffic=test`. The live run (2026-12-16) confirmed custom parameters are serialized on the collect URL as `ep.*`/`epn.*`; an earlier note that they were only in `sendBeacon` bodies was wrong.

### Build / types (EXECUTED — re-run 2026-12-17)
- `npm run build` → PASS (3155 client modules; server bundle produced; deployed hash `index-CfCijrXT.js`).
- `npm run check` / `npx tsc --noEmit` → fails only on **pre-existing** errors: `artist.tsx` (2), `dashboard.tsx` (3, missing `SortKey`), `verify-email.tsx` (2). No errors in analytics files.
- **Fix found during final verification:** the Vite root is `client/`, so Vite was ignoring the repository-root `.env`. `vite.config.ts` now sets `envDir` to the repository root; without it a production build contained **no** measurement ID and analytics was a silent no-op.

### Production bundle (EXECUTED — updated 2026-12-17)
Built with `.env` containing `VITE_GA_MEASUREMENT_ID=G-M68ZW4NXEG` and `VITE_GTM_CONTAINER_ID=GTM-T3DZB93N` (debug/dev flags removed), deployed to Firebase Hosting, and driven live on `/?test=1`:
- bundle `index-CfCijrXT.js` contains both IDs and `googletagmanager.com/gtm.js`; runtime state `enabled=true`, `debug=false`;
- before consent: `gtagLoaded=false`, zero Google requests, zero cookies;
- after Accept: `gtm.js?id=GTM-T3DZB93N` requested, `/g/collect` hits observed with `tid=G-M68ZW4NXEG`, `_ga` + `_ga_M68ZW4NXEG` cookies set, and all five required app events reached GA4 Realtime.

Unit tests use `.env.test` (fake ID + `VITE_GA_ALLOW_DEV=1`) so they no longer depend on the developer's real `.env`.

## 3. Consent network evidence (EXECUTED, Chromium)

| Moment | Google requests | `_ga*` cookies | Client state |
|---|---|---|---|
| First load, no decision (1.5s wait) | 0 | 0 | `unset`, `gtagLoaded=false` |
| After “No thanks” + reload | 0 | 0 | `denied`, `gtagLoaded=false` |
| After “Allow analytics” | `googletagmanager.com/gtm.js?id=GTM-T3DZB93N` requested; `/g/collect` hits observed | `_ga`, `_ga_M68ZW4NXEG` set (real ID) | `granted`, landing `page_view` sent through GA4 Event tag |
| After withdrawal (`/privacy`) | no new hits | 0 | `denied`, kill switch set, `dispatched` unchanged; script remains loaded but disabled |

This is stronger than Consent Mode “denied”: before opt-in the script is not injected at all.

## 4. Scenario matrix (from the brief)

| Scenario | How it is covered | Status |
|---|---|---|
| Skip | `track_skip` on next/previous with `played_seconds`, `direction` | Implemented; **runtime unverified** (needs `E2E_TRACK_URL`) |
| Replay | `track_play` once per track session; `track_complete` on `ended`; repeat-one counts as a new play via `playing` after reset | Implemented; **unverified** |
| Autoplay | `autoplay=true` only when the app starts the next track after `ended` (gapless/repeat-one/auto-advance) | Implemented; **unverified** |
| Background playback | `listen_time` flush on `visibilitychange→hidden` and `pagehide` | Implemented; **unverified on iOS/Android** (JS suspension) |
| SPA navigation without reload | Verified: `/` → `/discover` emits two `page_view`s | **PASS (desktop Chromium)** |
| Offline and reconnect | Playwright: offline search queued, flushed on `online`; app works | **PASS (simulated offline)**; real device/PWA unverified |
| Multiple devices | Not run | **UNVERIFIED** (needs 2+ devices; expect separate users) |
| Login / logout | Events instrumented in `auth-context` | **UNVERIFIED** (no test accounts) |
| Sign-up | `sign_up` after create+auto-login | **UNVERIFIED** (no test account) |
| Ad blockers | Playwright: abort gtag requests; app still works, events stay in dataLayer, GA loses them | **PASS (graceful degradation)**; data loss expected |
| Consent states (unset/granted/denied/withdrawn) | Tests 1–4 | **PASS (desktop Chromium)** |
| Test/internal separation | `mw_traffic` on every app event; query-time filter | **PASS (wire + GA4 custom dimension)**; `mw_traffic` registered, `traffic_type` archived; live run had no untagged page_view |
| PII exclusion | Unit + Playwright payload assertions | **PASS for tested paths**; residual free-text risk flagged |

## 5. UNVERIFIED items and exactly what is needed

| Item | Why it is unverified | Access/action needed |
|---|---|---|
| Real GA4 receipt, DebugView, reports | **PASS (live receipt, 2026-12-17)** — `/g/collect` hits for `page_view`, `search`, `track_play`, `track_qualified_stream`, `listen_time`; GA4 Realtime delta 1 `track_play` + 1 `track_qualified_stream`. Standard report parameter query shows populated custom fields for earlier external events; latest test-tagged events await standard processing. | No action for receipt; wait for standard reporting day and re-check cohort |
| Google signals OFF, retention 14 months, enhanced measurement OFF | **PASS (2026-12-17 Admin API re-audit)** — Signals disabled, retention 14 months, enhanced measurement all toggles off; GTM config tag `send_page_view=false` and live run had one tagged page_view, zero untagged. | No action |
| Custom definitions visible | **PASS (2026-12-17 Admin API + Data API)** — 11 event-scoped dimensions (`mw_traffic` included) + 4 custom metrics active; `traffic_type` archived. Standard Data API report showed `mw_traffic`, `track_id`, `reason`, `played_seconds`, `threshold_seconds`, `seconds` populated. | No action; standard report processing delay for latest test events is expected |
| Production anonymous Play writes | **PASS (live)**: `201` then `200`, one row for the instance, `user_id=null`, `listened_seconds=33.06`, `play_instance=1`, `Track.plays 9 (+1)` | No action; commit `f7bf920` is deployed. Rate limiting remains a residual risk |
| GA4 Data/Admin API access | **PASS (2026-12-17)** — service account has `predefinedRoles/admin`; Admin audit `errors=[]` and Data API Realtime/standard reports return `200`. Earlier `403` superseded. | No action; keep key outside repo |
| BigQuery export and rows | No BigQuery/GCP access; billing disabled; no link | Enable export, service account (BigQuery Data Viewer) if raw-event retention/reporting is still required |
| BigQuery 14-month retention | A 60-day maximum means the project is in **BigQuery Sandbox** (no billing); Sandbox forces all tables to expire at 60 days | Enable billing, set dataset default table expiration to 425 days, then update every existing `events_*` table (see `GA4_MEASUREMENT_SPEC.md`) |
| Sign-up reconciliation | No test accounts, no backend DB access from this machine | 2 test accounts + Django admin/DB export |
| Stream reconciliation (±2% over ≥50) | Live 1:1 PASS on 2026-12-17 (`f750f01d…`), plus local close-tab/switch runs; ≥50-stream production cohort and GA4→backend bulk comparison are still missing | Run ≥50 test-tagged streams and compare backend `Play` rows against GA4 Realtime/standard/BigQuery |
| Visits vs CDN/server logs | Firebase Hosting has no per-request access logs exposed | Cloudflare/proxy or backend request log; then export |
| Location spot-check | No VPN exits / property access | 5 VPN exits + DebugView/BQ geo |
| Mobile script (below) | No iOS/Android devices or staging | Run manually, record results |
| Break-an-event in staging | Local run **EXECUTED and passed** (suite caught the break); deployed staging not run | Firebase preview channel or local run (procedure below) |
| PWA/background/offline on device | Needs real devices | Manual script |
| Consent receipts/deletion | Not implemented | Backend design + legal decision |

## 6. Reconciliation procedure

### 6.1 Sign-ups (test accounts)

1. Deploy with the real GA ID; create 2 fresh accounts through the UI with `?test=1` (so `mw_traffic=test`).
2. Record the creation timestamps from Django admin (`User.date_joined`).
3. In BigQuery:
```sql
-- Replace PROJECT / property id / suffix
SELECT
  DATE(TIMESTAMP_MICROS(event_timestamp), 'UTC') AS day,
  COUNT(*) AS ga_sign_ups
FROM `PROJECT.analytics_XXXXXXX.events_*`
WHERE _TABLE_SUFFIX BETWEEN '20261212' AND '20261213'
  AND event_name = 'sign_up'
  AND (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'mw_traffic') = 'test'
GROUP BY day
ORDER BY day;
```
4. Compare with Django shell:
```python
from django.contrib.auth import get_user_model
from datetime import datetime, timezone
User = get_user_model()
User.objects.filter(date_joined__gte=datetime(2026,12,12,tzinfo=timezone.utc)).count()
```
**Pass:** exact match for the test cohort (same UTC window). Note: a failed auto-login still creates the account server-side but `sign_up` is only sent after auto-login succeeds — check the response.

### 6.2 Streams / qualified plays

1. With a test account, play ≥50 tracks past the qualification threshold (30s, or half the duration for tracks ≤60s). Since the 2026-12-15 v2 fix the backend records verified listening at the threshold, so leaving or closing the tab is fine; switching/ending simply updates the row. Repeats create additional rows by design.
2. GA side:
```sql
SELECT
  (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'track_id') AS track_id,
  COUNT(*) AS qualified_streams
FROM `PROJECT.analytics_XXXXXXX.events_*`
WHERE _TABLE_SUFFIX BETWEEN '20261212' AND '20261213'
  AND event_name = 'track_qualified_stream'
  AND (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'mw_traffic') = 'test'
GROUP BY track_id
ORDER BY qualified_streams DESC;
```
3. Backend side (field names confirmed in `docs/BACKEND_API_DOCUMENTATION.md`):
```python
from datetime import datetime, timezone
from <app>.models import Play
Play.objects.filter(created_at__gte=datetime(2026,12,12,tzinfo=timezone.utc), listened_seconds__gte=30).count()
```
**Pass:** ±2% (≥50 plays needed for the percentage to be meaningful). The old close-at-threshold gap is fixed, and v2 records verified listening (not media position) per instance; the local close-tab and switch runs both produced exactly one row. The live production run now also produced one GA qualified stream and one backend Play row, but the ±2% claim still requires GA4 receipt/BigQuery for a ≥50-play cohort.

### 6.3 Visits vs server/CDN logs

1. Pick a 24h UTC window with normal traffic.
2. GA sessions:
```sql
SELECT COUNT(DISTINCT CONCAT(user_pseudo_id, CAST((SELECT value.int_value FROM UNNEST(event_params) WHERE key = 'ga_session_id') AS STRING))) AS sessions
FROM `PROJECT.analytics_XXXXXXX.events_*`
WHERE _TABLE_SUFFIX = '20261212';
```
3. Server/CDN: count **HTML document requests only** to the SPA routes (`/`, `/discover`, `/library`, `/upload`, `/artist/*`, …) with status 200, excluding API calls, assets, bot user-agents, prefetch/preload.
4. Compare. **Pass:** ±10% with every gap explained:
   - refusals/withdrawals (invisible by design);
   - ad blockers / ITP / Safari 7-day cookie cap;
   - bots and previews;
   - service-worker cached navigations (no network request but a `page_view` may fire);
   - in-app browsers (no referrer, but still a session);
   - multiple tabs/sessions vs unique document loads.
5. Without a CDN log source this check **cannot be run** — Firebase Hosting does not expose per-request logs in the console. Add Cloudflare (if the domain is moved) or a small first-party request logger.

### 6.4 Location spot-check

1. Connect a laptop via 5 VPN exits (e.g. US, UK, DE, NG, IN), each in a different city.
2. Open the staging URL with `?ga_debug=1&test=1`, accept analytics, wait for the hit.
3. Compare GA4 DebugView/BigQuery `geo.country`, `geo.region`, `geo.city` with the **exit** location (not your real location).
4. **Pass:** country 5/5; city matches the exit metro in ≥4/5. Datacenter geolocation is often the exit city or a nearby hub — record the actual values, do not “fix” them.

### 6.5 BigQuery data-quality queries

Events missing the traffic tag (should be zero):
```sql
SELECT COUNT(*) AS missing_mw_traffic
FROM `PROJECT.analytics_XXXXXXX.events_*`
WHERE _TABLE_SUFFIX BETWEEN '20261212' AND '20261213'
  AND NOT EXISTS (SELECT 1 FROM UNNEST(event_params) p WHERE p.key = 'mw_traffic');
```
Duplicate `track_play` for the same user/track within 5s:
```sql
WITH plays AS (
  SELECT user_pseudo_id,
         (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'track_id') AS track_id,
         TIMESTAMP_MICROS(event_timestamp) AS ts
  FROM `PROJECT.analytics_XXXXXXX.events_*`
  WHERE _TABLE_SUFFIX BETWEEN '20261212' AND '20261213'
    AND event_name = 'track_play'
)
SELECT a.user_pseudo_id, a.track_id, a.ts, b.ts AS duplicate_ts
FROM plays a JOIN plays b
  ON a.user_pseudo_id = b.user_pseudo_id
 AND a.track_id = b.track_id
 AND a.ts < b.ts
 AND TIMESTAMP_DIFF(b.ts, a.ts, SECOND) <= 5
LIMIT 50;
```
PII canary (should return zero rows):
```sql
SELECT event_name, key, value.string_value
FROM `PROJECT.analytics_XXXXXXX.events_*`, UNNEST(event_params) AS p
WHERE _TABLE_SUFFIX BETWEEN '20261212' AND '20261213'
  AND REGEXP_CONTAINS(value.string_value, r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}')
LIMIT 20;
```

## 7. Manual mobile script (UNVERIFIED — run and record)

Use a **staging** URL and a real GA property. Mark ✅/❌ per row. Test both an iPhone (Safari) and an Android (Chrome), plus installed PWA where possible.

### Consent
1. Fresh install/private tab → open `/`: banner visible; **no** analytics until Accept.
2. Open DevTools/remote debugging (Android) or a proxy (iOS) → confirm no `googletagmanager.com` request pre-consent.
3. Decline → banner gone; reload → no banner, no request.
4. Clear site data → reopen → Accept; reload → no banner; check `_ga` cookie exists.
5. `/privacy` → Turn off → cookies gone; navigate → no new hits (DebugView).
6. Toggle airplane mode → Accept while offline → no crash; on reconnect the landing view is sent once (queue).

### Flows
7. Home → Discover → Artist → Back: one `page_view` per screen, no reload.
8. Search “afrobeats” → one `search` after ~1s; no duplicate while typing.
9. Play a track: `track_play` (autoplay=false). Pause/resume: no duplicate `track_play`; `listen_time` on pause.
10. Let it pass 30s: `track_qualified_stream` once. Let it end: `track_complete`.
11. Press Next before 30s: `track_skip` with `played_seconds`. Press Next after 30s: still `track_skip` (note semantics).
12. Enable repeat-one, let it end: new `track_play` with `autoplay=true`.
13. Lock the screen / switch apps for 60s with audio playing: audio continues (platform-dependent); on return, `listen_time` with `reason=background` exists (or note if lost).
14. Like a track (login required): `track_like`; unlike: `track_unlike`.
15. Create playlist, add track, remove, delete; share link and copy: matching `playlist_*`, `share` events.
16. Download a track and save offline: `file_download` / `save_offline`.
17. Login, logout: `login`, `logout` (`sign_up` only for a new account).
18. PWA: install, launch standalone, repeat steps 7–10; note any missing hits.
19. Ad blocker (e.g. NextDNS/private DNS): app must not break; hits are expected to be lost.
20. Multiple devices: same account on two devices → note two distinct users (no `user_id`).

Record: device, OS/browser version, network, property, UTC time, pass/fail, and screenshots of DebugView (events + params).

## 8. Break-an-event procedure (EXECUTED locally)

Goal: prove the suite fails when an event breaks.

1. On the local build, edit `client/src/lib/analytics/client.ts`:
```ts
// inside trackPageView
return track("page_view_BROKEN", { ... });
```
2. Run:
```bash
npx playwright test e2e/analytics.spec.ts -g "SPA navigation"
```
3. **Observed:** FAIL — `Expected: >= 2, Received: 0` while waiting for `page_view` events; full output/screenshot/trace saved under `test-results/`.
4. Revert the edit and re-run: **PASS** (`1 passed`).
5. Repeat for `track_qualified_stream` when `E2E_TRACK_URL` is available: rename the event, run the playback spec, expect FAIL; revert.

This only works when the tests target the broken build (`E2E_BASE_URL` for staging, or the local dev server).

## 9. Evidence to attach when access exists

- GA4 Admin screenshots: data streams, Google signals OFF, retention 14 months, enhanced measurement OFF, custom definitions, key events, internal traffic filter.
- BigQuery: export config + row counts for the test window.
- Network capture (HAR) before consent / after decline / after withdrawal.
- Backend: test account `date_joined`, `Play` rows, and the comparison sheet.
- CDN/proxy log export + the sessions comparison.
- 5 VPN screenshots with DebugView geo.
- Mobile screen recordings/DebugView screenshots.
