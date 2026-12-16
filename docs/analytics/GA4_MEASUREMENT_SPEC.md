# GA4 measurement spec — MuseWave (web MVP)

Implementation: hard-coded `gtag.js` (no GTM) in `client/src/lib/analytics/`.  
Config: `VITE_GA_MEASUREMENT_ID` (required to enable), `VITE_GA_DEBUG`, `VITE_GA_ALLOW_DEV`.  
All events pass through `sanitizeEventParams()` and the consent gate before reaching `dataLayer`.

## 1. Collection model

- One GA4 **web stream** for the SPA (`https://muse-wave.web.app` + custom domain if used): **“MuseWave Web - Production”**, stream `16534214891`, measurement ID `G-M68ZW4NXEG`.
- `send_page_view: false` in `gtag('config')`; the app sends `page_view` itself on every SPA route change.
- **Enhanced measurement must be OFF** (otherwise GA4 adds its own `page_view` on history changes and a duplicate `file_download`). **Live contradiction (2026-12-16):** an automatic `page_view` with raw URL/empty title and no app params was observed; it reproduces with the real measurement ID but not with a fake ID. Confirm the toggle is off for stream `16534214891`.
- No `user_id`, no user properties, no ads/remarketing, no Google signals.
- `mw_traffic` is attached to **every** event (`external` default; `internal`/`test` via `?internal=1`, `?test=1`, `localStorage.mw_internal=1`). **Renamed from `traffic_type` on 2026-12-16:** gtag silently drops the GA4-managed `traffic_type` parameter, so it never reached the wire; a live probe confirmed `mw_traffic` is serialized while `traffic_type` is not.
- DebugView: add `?ga_debug=1` (adds `debug_mode: true`).
- Offline: events are queued in `localStorage` (max 50, 24h TTL) and flushed on `online`.
- Consent: gtag.js is not injected until `granted`; decline/withdraw sets `ga-disable-<ID>` and clears cookies.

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

Register under **Admin → Custom definitions**. GA4 standard properties allow 50 custom dimensions and 50 custom metrics; this spec uses **11 registrable custom dimensions + 4 custom metrics**. `debug_mode` is a built-in parameter and is not registered. The legacy `traffic_type` custom dimension is obsolete (gtag never populated it); archive it and register `mw_traffic`.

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
| Consent violations (hits before consent, after decline, after withdrawal) | **0** | Verified client-side (Playwright) |
| Event loss (Playwright-generated test events vs BigQuery rows) | **≤ 1%** | **UNVERIFIED** — BigQuery export not configured; live GA4 Data API returned `403` for the service account. The Firebase CLI OAuth accounts also lack Analytics scopes (`ACCESS_TOKEN_SCOPE_INSUFFICIENT`) |
| Custom parameter visibility | **100%** of spec params in DebugView + BigQuery | **PARTIAL** — client payloads verified; the live wire dropped `traffic_type` (renamed `mw_traffic` on 2026-12-16); 11 custom dimensions + 4 metrics are registered, but `mw_traffic` still needs registration and the obsolete `traffic_type` should be archived; DebugView/BigQuery not run |
| Test-account sign-ups | GA `sign_up` = backend creations **exactly** (same window) | **CONDITIONAL** — 2/2 UI signups produced `sign_up` client/network dispatches and `201`/`200` backend calls; GA4 receipt unverified |
| Test-account streams | GA `track_qualified_stream` vs backend `Play` rows **±2%** | **PASS locally (v2) and live 1:1** — local close-tab: 1 qualified / 1 Play (`listened_seconds=36.51`); local switch: 1 qualified / 1 Play (`201` + `200`, `listened_seconds=35.48`). Live production (`44dbf425…`): 1 qualified stream / 1 Play (`user_id=null`, `listened_seconds=33.18`, `Track.plays +1`). The **±2% over ≥50 plays** check still needs GA4 receipt/BigQuery (Data API 403). |
| Visits | GA sessions vs server/CDN requests **±10%**, every gap explained (consent refusals, bots, blockers, caching, prefetch) | **UNVERIFIED** — local middleware logs only `/api`; production/CDN logs not supplied |
| Location | ≥4 of 5 known VPN exits resolve to the expected country/city metro | Not run |
| Retention | 14 months set and confirmed | **VERIFIED** via Admin API (`FOURTEEN_MONTHS`) |
| Google signals | Off, confirmed in Admin | **VERIFIED** via Admin API (`GOOGLE_SIGNALS_DISABLED`) |
| Enhanced measurement | Off, all toggles | **CONTRADICTED 2026-12-16** — the live wire shows an automatic `page_view` with raw URL/empty title and no app params; reproduced locally with the real measurement ID but not with a fake ID. Verify and turn off enhanced measurement (especially page views/history changes) for stream `16534214891`; the Admin API is currently 403. |
| Key events | 8 specified | **VERIFIED** — 8 required present; `purchase` remains a non-deletable default and is not emitted |
| BigQuery export | Daily, web-only, streaming off, 14-month expiry | **BLOCKED** — no BigQuery link; `musewave-517603` has billing disabled; location not chosen |

**No test result may be promoted to PASS without the raw source (network/BigQuery/backend), not a GA4 report screenshot.**

## 6. Implementation notes / pitfalls

- `allow_google_signals: false` and `allow_ad_personalization_signals: false` are sent in `gtag('config')`, but **Google signals is a property-level toggle** — it must be turned off in Admin.
- `anonymize_ip` is a Universal Analytics setting; GA4 does not log IPs but uses them for geo. Keep it for intent, do not cite it as an IP guarantee.
- `page_location` strips all query params except `utm_*`; `page_path` normalises `/artist/:slug`, `/playlists/:id`, `/playlists/link/:token`, `/verify-email/:uid/:token`, `/reset-password/:uid/:token`, `/library/playlists/:id`.
- Do not add `user_id` later without a privacy review: it turns pseudonymous analytics into account-linked processing.
- If GTM is adopted later, keep the same event/param contract and move the consent gate to the container (Consent Mode + tag triggers). The current build does not load GTM.
