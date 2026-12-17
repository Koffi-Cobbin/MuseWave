# GA4 measurement spec — MuseWave (web MVP)

Implementation: **GTM web container `GTM-T3DZB93N`** (account `6438516584`, container `328216882`, Version 2 published 2026-12-17 09:22 UTC) configured in Google Tag Manager, driven by `client/src/lib/analytics/`.
Config: `VITE_GA_MEASUREMENT_ID` (`G-M68ZW4NXEG`, kill switch) **and** `VITE_GTM_CONTAINER_ID` (`GTM-T3DZB93N`, script) are both required to enable; optional `VITE_GA_DEBUG`, `VITE_GA_ALLOW_DEV`.
All events pass through `sanitizeEventParams()` and the consent gate before reaching `dataLayer`. App events are plain `dataLayer.push({ event: name, ...params })`; `gtag()` is used only for consent mode/setup, never for `gtag("event", ...)`.

## 1. Collection model

- One GA4 **web stream** for the SPA (`https://muse-wave.web.app` + custom domain if used): **“MuseWave Web - Production”**, stream `16534214891`, measurement ID `G-M68ZW4NXEG`.
- GTM config tag `GA4 - MuseWave config` targets `G-M68ZW4NXEG` with `send_page_view=false`; the app sends `page_view` itself on every SPA route change through the event tag (`GA4 - MuseWave events`, trigger `CE - MuseWave analytics events`, 21 Data Layer variable mappings). Both GA4 tags require `analytics_storage`; container settings `ogt_auto_events` and `ogt_1p_data_v2` are disabled.
- **Enhanced measurement is verified OFF** (Admin API re-audit 2026-12-17: all toggles off). The 2026-12-16 automatic `page_view` came from the old container/direct gtag setup; the GTM-based live run on 2026-12-17 showed one tagged `page_view` per route and zero untagged page views.
- No `user_id`, no user properties, no ads/remarketing, no Google signals (Admin API: `GOOGLE_SIGNALS_DISABLED`).
- `mw_traffic` is attached to **every** event (`external` default; `internal`/`test` via `?internal=1`, `?test=1`, `localStorage.mw_internal=1`). **Renamed from `traffic_type` on 2026-12-16:** gtag silently drops the GA4-managed `traffic_type` parameter, so it never reached the wire; `mw_traffic` is registered as an event-scoped custom dimension and `traffic_type` is archived.
- DebugView: add `?ga_debug=1` (adds `debug_mode: true`, forwarded via the GTM Data Layer variable).
- Offline: events are queued in `localStorage` (max 50, 24h TTL) and flushed on `online`.
- Consent: `gtm.js?id=GTM-T3DZB93N` is not injected until `granted`; decline/withdraw sets `ga-disable-<ID>`, consent update denied, and clears cookies.

## 2. Events

Status legend: **Implemented** = code shipped + covered by unit/Playwright checks where possible. **Spec-only** = not sent today.

| Event | Trigger | Parameters (beyond automatic) | Status | What it can be checked against |
|---|---|---|---|---|
| `page_view` | SPA route change; re-sent when consent is granted after landing | `page_path` (normalised), `page_title`, `page_location` (origin+path+UTM only), `page_referrer` (origin+path+UTM), `mw_traffic` | Implemented | BigQuery `page_view` vs CDN/proxy request log; path patterns must not contain raw usernames/tokens |
| `sign_up` | Successful `POST /api/users/create` **and** auto-login in `LoginModal` | `method: "password"`, `mw_traffic` | Implemented | Backend `User` creations (test cohort), within timezone-adjusted window |
| `login` | Successful `POST /api/users/login` | `method: "password"` | Implemented | Backend login audit/log if available; otherwise session start correlation |
| `logout` | `logout()` finally block (clears tokens even if API fails) | `mw_traffic` | Implemented | None server-side today; use as funnel exit signal |
| `search` | Home / Discover search input, ≥2 chars, 900 ms debounce, one per distinct term | `search_term` (email/phone redacted, 100 chars), `surface: home\|discover` | Implemented | None server-side (search is client-side filtering); compare to query logs only if backend search is added later |
| `track_play` | First `playing` event per **playback instance** (actual audio start, not restored state) | `track_id`, `autoplay` (true only when started by auto-advance/gapless/repeat-one), `offline`, `queue_position` | Implemented | Not 1:1 with backend `Play` — `track_play` fires at 0s, the Play row at the qualification threshold. Reconcile `track_qualified_stream` instead. |
| `track_skip` | Next/Previous button while a track is active | `track_id`, `direction: next\|previous`, `played_seconds`, `offline` | Implemented | None server-side; define “skip” in reports as `played_seconds < threshold_seconds` |
| `track_qualified_stream` | Once per **playback instance** when **verified listening** ≥ threshold (30s, or half the duration for tracks ≤60s) | `track_id`, `played_seconds` (verified listening), `threshold_seconds`, `offline` | Implemented | 1:1 with backend `Play` rows — the Play is written at qualification and upserted via `clientPlayId` on switch/end/pagehide (since 2026-12-15) |
| `track_complete` | `ended` event | `track_id`, `played_seconds`, `offline` | Implemented | Backend `Play.completed = true` / `completed_at` |
| `listen_time` | Pause, track change, tab hidden, `pagehide`, `ended` | `track_id`, `seconds`, `reason: pause\|track_change\|background\|pagehide\|ended`, `offline` | Implemented | Sum per track vs backend `duration`; expected to undercount in background |
| `track_like` / `track_unlike` | After successful like/unlike API call | `track_id` | Implemented | Backend likes table (if accessible) |
| `playlist_create` | After create API success | `playlist_id` | Implemented | Backend playlists |
| `playlist_add_track` | After add-track success | `playlist_id`, `track_id` | Implemented | Backend playlist items |
| `playlist_remove_track` | After remove-track success | `playlist_id`, `track_id` | Implemented | Backend playlist items |
| `playlist_delete` | After delete success | `playlist_id` | Implemented | Backend playlists |
| `playlist_share` | Share with a user, or generate link | `playlist_id`, `method: user\|link` | Implemented | Backend share rows |
| `share` | Native share success or copy-link | `content_type: track\|playlist`, `method: native\|copy`, `track_id`/`playlist_id` | Implemented | None server-side; copy is client-only |
| `file_download` | Player download completes | `track_id`, `surface: player` | Implemented | Backend download counter if it exists; otherwise none |
| `save_offline` | Save-for-offline completes | `track_id` | Implemented | None server-side (device-local) |
| `track_upload` | Successful publish (`POST /api/tracks`) | `track_id`, `visibility: public\|private` | Implemented | Backend tracks created by the test artist |
| `playback_error` | Audio error handler | `track_id`, `reason: network\|decode\|unknown` | **Spec-only** (helper exists, not wired) | Device/browser logs |
| `follow_artist` / `unfollow_artist` | Follow/unfollow success | `artist_id` (opaque) | **Spec-only** | Backend follows table |
| `email_verified` | Verify-email success page | — | **Spec-only** | Backend `is_verified` |
| `pwa_install` | `beforeinstallprompt` accepted / `appinstalled` | `method: browser_prompt\|ios_manual` | **Spec-only** | None |

### Verified play measurement (v2, 2026-12-15)

A play is an **instance of playback whose verified listening time crossed the
threshold**, not a media position and not wall time since the track started.
`client/src/playback/playSession.ts` compares the media-clock delta (`dp`) with
the wall-clock delta (`dt`) between `timeupdate` ticks:

- normal playback: `dp ≈ dt` → credit `dp`
- buffering/stall: `dp < dt` → credit `dp` (less than wall time, correct)
- forward seek: `dp ≫ dt` → credit nothing
- pause: `dp ≈ 0` → credit nothing
- backward/loop seek: `dp < 0` → credit nothing (a loop mints a new instance)

Rules that keep GA4 and backend `Play` 1:1:

1. One instance per continuous run of a track, armed by the media `playing`
   event (stale ticks from the previous source cannot be credited).
2. Threshold = 30s, or `duration / 2` for tracks ≤60s (so a 10s track can
   qualify on the first loop instead of never).
3. On qualification: one `track_qualified_stream` event and one backend `Play`
   create (`201`), carrying the same `clientPlayId`.
4. On track change / `ended` / `pagehide`: the same `clientPlayId` is upserted
   (`200`) with final `listened_seconds`, `position_seconds`, `completed`.
5. `repeat-one` and manual replay mint a new instance + new `clientPlayId`, so
   genuine repeat listening produces an additional qualified stream and Play
   row. Scrubbing back mid-track does **not** (no wrap, no negative credit).

Backend `Play` now stores `listened_seconds`, `position_seconds`,
`play_instance`, `source` (`manual|autoplay|repeat`), `completed_at`, and keeps
`duration` as the rounded listened value for older reports. `Track.plays` is
incremented atomically with `F('plays') + 1`.

## 3. Parameters → GA4 custom definitions

Register under **Admin → Custom definitions**. GA4 standard properties allow 50 custom dimensions and 50 custom metrics; this spec uses **11 event-scoped custom dimensions + 4 custom metrics**, all active as of the 2026-12-17 Admin API re-audit (`errors=[]`). `debug_mode` is a built-in parameter and is not registered. The legacy `traffic_type` custom dimension was archived (gtag never populated it); `mw_traffic` is registered. Standard page fields (`page_location`, `page_path`, `page_title`, `page_referrer`) and `search_term` are GA4 built-in dimensions.

### Event-scoped dimensions
| Parameter | Type | Used by | Notes |
|---|---|---|---|
| `mw_traffic` | string | all events | `external`/`internal`/`test`; primary data-quality filter |
| `track_id` | string | playback, like, share, download, playlist | Opaque backend ID; high cardinality |
| `playlist_id` | string | playlist events, share | Opaque ID |
| `surface` | string | `search`, `file_download` | e.g. `home`, `discover`, `player` |
| `method` | string | `sign_up`, `login`, `share`, `playlist_share` | `password`, `native`, `copy`, `user`, `link` |
| `direction` | string | `track_skip` | `next`/`previous` |
| `content_type` | string | `share` | `track`/`playlist` |
| `reason` | string | `listen_time` | `pause`, `track_change`, `background`, `pagehide`, `ended` |
| `visibility` | string | `track_upload` | `public`/`private` |
| `offline` | boolean | playback/download | Whether the action happened offline |
| `autoplay` | boolean | `track_play` | True only for auto-advance/gapless/repeat-one |
| `debug_mode` | — | all | Built-in; no registration needed |

### Event-scoped metrics
| Parameter | Unit | Used by |
|---|---|---|
| `played_seconds` | seconds | `track_skip`, `track_qualified_stream`, `track_complete` |
| `seconds` | seconds | `listen_time` |
| `threshold_seconds` | seconds | `track_qualified_stream` |
| `queue_position` | integer | `track_play` |

### Key events (mark as conversions)
`sign_up`, `login`, `track_play`, `track_qualified_stream`, `track_upload`, `search`, `share`, `file_download`.

> `sign_up`/`login`/`search`/`share`/`file_download` are GA4 recommended names; `track_*` and `playlist_*` are custom but accepted.

## 4. Property configuration checklist

| Setting | Required value | Why |
|---|---|---|
| Property name / timezone / currency | MuseWave Web; artist-relevant timezone; NGN or USD | Reporting boundaries |
| Web stream URL | `https://muse-wave.web.app` (+ custom domain stream if separate) | Attribution |
| **Google signals** | **OFF** | Explicit requirement; also disables demographics/interests and cross-device |
| **Ads personalization** | **OFF** | No ads/remarketing |
| Google Ads / Search Console links | Not linked (unless deliberately) | Avoid ads data |
| **Enhanced measurement** | **OFF (all toggles)** | Prevents duplicate `page_view` and `file_download` |
| Data retention | **14 months** | Agreed maximum; event data older than this is deleted |
| Data filters | Internal traffic = office/VPN IPs (exclude); developer traffic = debug_mode exclude | Keep staff/test traffic out of reports |
| BigQuery export | Daily only (streaming off), region chosen deliberately; table expiry = 14 months in a billing-enabled project | Reconciliation source of truth; Sandbox projects cap expiry at 60 days |
| Custom definitions | 11 registrable dimensions + 4 metrics (above; `debug_mode` is built-in) | Make params visible; parameters are collected even before registration but **not reportable** |
| Key events | 8 listed above | Funnel/conversion reporting |
| UTM governance | `utm_source` (platform), `utm_medium` (organic/paid/social/email), `utm_campaign` (launch/artist/track), `utm_content` (variant) | Avoid free-text PII in campaign values |
| Access | Least privilege: admin for setup, viewer for reports, service account for BigQuery | Security |

### BigQuery link — recommended configuration

| Setting | Value | Notes |
|---|---|---|
| GCP project | `musewave-517603` | Or the Firebase-linked project if GA4 ↔ Firebase is already linked |
| Dataset | auto-created `analytics_569410779` | Named from the GA4 property ID |
| Location | **EU** or **US** | Decide before linking; changing later requires deleting/recreating the link and dataset |
| Data streams | Web stream `16534214891` only | “MuseWave Web - Production” |
| Events excluded | none | Filter test/internal in queries with `mw_traffic` |
| Advertising identifiers | off | Web-only, no ads |
| Daily export | **on** | Complete previous-day data; up to 1M events/day on standard |
| Streaming export | **off** | Near-real-time is not needed; costs $0.05/GB |
| Retention | dataset default table expiration **14 months** | Requires billing enabled; Sandbox caps at 60 days |
| Audit service account | `roles/bigquery.jobUser` (project) + `roles/bigquery.dataViewer` (dataset) | Needed to query the export |

The **human account creating the link must have BigQuery Owner** on the GCP project. GA4 Administrator alone does not put the project in the picker. The link’s built-in resource identity is granted `roles/bigquery.user` automatically.

If GA4 is already linked to Firebase, the GA4 property and Firebase project **cannot be linked to separate BigQuery projects**; use the Firebase project’s GCP project. The audit script reports `firebaseLinks` and `firebaseProjects` so this can be checked first.

### BigQuery retention and the 60-day Sandbox cap

If the console caps **Default table expiration** at **60 days**, the project is in **BigQuery Sandbox** (no billing account). This is a sandbox limit, not a normal BigQuery limit. Sandbox also has a 10 GiB lifetime storage cap and no streaming.

For the agreed 14-month retention, the BigQuery project must be **billing-enabled**. Enabling billing removes the 60-day cap, but it does **not** extend tables that already exist — their 60-day expiration remains until changed. Update them before they expire; expired GA4 export days cannot be recovered.

After enabling billing:

```sql
-- 1. Default for new GA4 daily tables (425 days ≈ 14 months).
ALTER SCHEMA `musewave-517603.analytics_569410779`
SET OPTIONS (default_table_expiration_days = 425);

-- 2. Existing tables: expire each 425 days after its own creation.
DECLARE ddl STRING;
FOR t IN (
  SELECT table_name, UNIX_MILLIS(creation_time) AS creation_ms
  FROM `musewave-517603.analytics_569410779.INFORMATION_SCHEMA.TABLES`
  WHERE table_type = 'BASE TABLE'
    AND table_name LIKE 'events_%'
)
DO
  SET ddl = FORMAT(
    'ALTER TABLE `musewave-517603.analytics_569410779.%s` SET OPTIONS (expiration_timestamp = TIMESTAMP_ADD(TIMESTAMP_MILLIS(%d), INTERVAL 425 DAY))',
    t.table_name, t.creation_ms
  );
  EXECUTE IMMEDIATE ddl;
END FOR;
```

Equivalent CLI for the dataset default:

```bash
bq update --default_table_expiration 36720000 \
  musewave-517603:analytics_569410779
```

`36720000` seconds = 425 days. BigQuery accepts `default_table_expiration_days = 425` because expiration is day-granular; 425 days is the practical 14-month value.

If billing cannot be enabled, BigQuery raw-event retention is limited to **60 days** and the 14-month requirement is not met. The fallback is to change the retention policy to 60 days for BigQuery while GA4 itself keeps 14 months, and document that historical raw events are unavailable — this must be an explicit privacy/product decision, not an unstated assumption.

### Test / internal traffic separation
- `?test=1` (session) and `?internal=1` mark events via `mw_traffic`.
- GA4 **data filters only support IP-based internal traffic** — they cannot filter a custom parameter.
- Use `mw_traffic` in Explorations/BigQuery, and/or a **separate test stream/property** if test data must never mix. Budget for this decision.

## 5. Agreed pass thresholds

| Check | Threshold | Status |
|---|---|---|
| Consent violations (hits before consent, after decline, after withdrawal) | **0** | **VERIFIED** — live pre-consent 0 Google requests / 0 `_ga` cookies (`f750f01d…`); Playwright covers decline+reload and withdrawal+cookie clear (11 passed, 2 skipped) |
| Event loss (Playwright-generated test events vs BigQuery rows) | **≤ 1%** | **UNVERIFIED at volume** — live 1:1 parity PASS on 2026-12-17; BigQuery export not configured and ≥50-event cohort not run. GA4 Admin/Data API access now works (`200`) |
| Custom parameter visibility | **100%** of spec params in DebugView + BigQuery | **CONFIG PASS / WIRE PASS / STANDARD PENDING** — 11 custom dimensions + 4 metrics active (`mw_traffic` included); live wire hits carried `ep.mw_traffic`, `track_id`, `search_term`, `surface`, `played_seconds=30`, `threshold_seconds=30`, `seconds=34`, `reason`; standard Data API report showed populated `mw_traffic`, `track_id`, `reason`, `played_seconds`, `threshold_seconds`, `seconds` for earlier external events; latest `mw_traffic=test` events are in Realtime and await standard processing. DebugView/BigQuery not run |
| Test-account sign-ups | GA `sign_up` = backend creations **exactly** (same window) | **CONDITIONAL** — 2/2 UI signups produced `sign_up` client/network dispatches and `201`/`200` backend calls in local run; live GA4 receipt for sign_up not re-run |
| Test-account streams | GA `track_qualified_stream` vs backend `Play` rows **±2%** | **PASS for live 1:1** — local close-tab: 1 qualified / 1 Play (`listened_seconds=36.51`); local switch: 1 qualified / 1 Play (`201` + `200`, `listened_seconds=35.48`); live production 2026-12-17 (`f750f01d…`): 1 qualified stream in GA4 Realtime / 1 Play (`clientPlayId=5e4a6f55-ef91-4778-a2cb-1820fc492d1d`, `user_id=null`, `listened_seconds=33.06`, `Track.plays=9`, `+1`). The **±2% over ≥50 plays** cohort remains unverified |
| Visits | GA sessions vs server/CDN requests **±10%**, every gap explained (consent refusals, bots, blockers, caching, prefetch) | **UNVERIFIED** — Firebase Hosting exposes no per-request/CDN logs; backend logs `/api` only |
| Location | ≥4 of 5 known VPN exits resolve to the expected country/city metro | **NOT RUN** — Realtime showed `Ghana` for the live test probe; 5-exit spot check pending |
| Retention | 14 months set and confirmed | **VERIFIED** via Admin API (`FOURTEEN_MONTHS`, 2026-12-17) |
| Google signals | Off, confirmed in Admin | **VERIFIED** via Admin API (`GOOGLE_SIGNALS_DISABLED`, 2026-12-17) |
| Enhanced measurement | Off, all toggles | **VERIFIED** via Admin API 2026-12-17 (all toggles off); live GTM run had one tagged `page_view` and zero untagged page views |
| Key events | 8 specified | **VERIFIED** — 8 required present; `purchase` remains GA4's non-deletable default and is not emitted; no app/GTM ecommerce tracking is enabled |
| BigQuery export | Daily, web-only, streaming off, 14-month expiry | **BLOCKED** — no BigQuery link; `musewave-517603` has billing disabled; location not chosen |

**No test result may be promoted to PASS without the raw source (network/BigQuery/backend), not a GA4 report screenshot.**

## 6. Implementation notes / pitfalls

- `allow_google_signals: false` and `allow_ad_personalization_signals: false` are sent in the consent/setup commands, and the property toggle is **OFF** (Admin API verified 2026-12-17).
- `anonymize_ip` is a Universal Analytics setting; GA4 does not log IPs but uses them for geo. Keep it for intent, do not cite it as an IP guarantee.
- `page_location` strips all query params except `utm_*`; `page_path` normalises `/artist/:slug`, `/playlists/:id`, `/playlists/link/:token`, `/verify-email/:uid/:token`, `/reset-password/:uid/:token`, `/library/playlists/:id`.
- Do not add `user_id` later without a privacy review: it turns pseudonymous analytics into account-linked processing.
- GTM is now live (`GTM-T3DZB93N`). Keep the same event/param contract and the consent gate; adding an event to `events.ts` requires updating the GTM Custom Event trigger regex and the 21 Data Layer Variable mappings (or publishing a new container version). GTM automatic event detection and user-provided data collection stay disabled.
