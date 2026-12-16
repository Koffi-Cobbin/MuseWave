# Dashboard spec — MuseWave GA4 (MVP)

Audience: founder/artist ops. One page, five rows, plus a data-quality strip. Build in GA4 Explorations or Looker Studio on the **BigQuery export** (preferred for reconciliation). All figures are consenting visitors only.

## Global filters

- `mw_traffic = external` (exclude `internal` and `test` everywhere). Renamed from `traffic_type` on 2026-12-16 because gtag drops the GA4-managed `traffic_type` parameter.
- Exclude `debug_mode = true` from production cards (keep a DebugView tab for QA).
- Date range default: last 28 days vs previous 28; toggle 7/90 days.
- Report only aggregated data; no user-level rows, no PII.

## 1. Audience (answers Q1)

| Card | Metric | Dimension / comparison | Visual |
|---|---|---|---|
| Active users | DAU / WAU / MAU (standard active users) | Date | Line |
| New vs returning | Users by `newVsReturning` | Date | Stacked area |
| Sessions & engagement | Sessions, engaged sessions, engagement rate, avg engagement time | Date | Combo |
| Stickiness | DAU/MAU | Date | Single KPI |

Definitions: GA4 session = 30 min inactivity window; “active user” = any engaged session; new/returning is first-session based. **Does not equal unique humans.**

## 2. Location & tech (answers Q2)

| Card | Dimension | Metric | Visual |
|---|---|---|---|
| Geography | Country → Region → City | Active users | Map + table |
| Device | Device category | Active users, sessions | Donut |
| Browser / OS | Browser, OS | Active users | Table |
| Language | Language | Active users | Bar |

Notes: city is IP-derived (VPN/datacenter errors); language is browser setting, not nationality.

## 3. Acquisition (answers Q3)

| Card | Dimension | Metric | Visual |
|---|---|---|---|
| Channels | Session default channel group | Sessions, engaged sessions, sign-ups | Bar |
| Source/medium | Session source / medium | Sessions, sign-ups | Table |
| Campaigns | Session campaign | Sessions, qualified streams, sign-ups | Table |
| Landing pages | Landing page + source/medium | Sessions, engagement rate | Table |

UTM convention: `utm_source` = platform (instagram, whatsapp, newsletter), `utm_medium` = organic/paid/social/email, `utm_campaign` = launch/artist/track, `utm_content` = variant. Untagged in-app traffic shows as direct/none — expected for WhatsApp/Instagram referrer stripping.

## 4. Engagement funnel (answers Q4)

Funnel (same session, consenting users):

```
page_view (home/discover)
  → search OR track_play
  → track_qualified_stream (verified listening ≥ threshold)
  → sign_up
  → track_upload (artist)
```

| Card | Metric | Dimension | Visual |
|---|---|---|---|
| Playback volume | `track_play`, `track_qualified_stream`, `track_complete` counts | Date | Line |
| Play → qualified rate | qualified / play | Date | Line |
| Qualified → complete rate | complete / qualified | Date | Line |
| Skip rate | `track_skip` with `played_seconds < 30` / `track_play` | Date, device | Bar |
| Search demand | `search` count; top `search_term` | Term | Table (redacted terms only) |
| Social actions | `track_like`, `share`, `playlist_create`, `playlist_add_track` | Date | Bar |
| Uploads | `track_upload` by `visibility` | Date | Bar |
| Retention | User retention (N-day/weekly cohort) | Cohort | Heatmap |

Guardrails:
- `track_skip` currently fires on every next/previous, so **filter `played_seconds < 30`** for “skip”; call the unfiltered metric “advance”.
- Qualified streams vs backend plays: since the 2026-12-15 v2 fix the backend records **verified listening** at the threshold and upserts by `clientPlayId`, so the two are 1:1 per instance (local proof). Repeats deliberately mint a new instance and row. Keep reconciling before using either as stream truth; GA4/BigQuery receipt is still pending.
- Listening time (`listen_time.seconds`) is client-observed and undercounts background playback; show as directional.

## 5. Content & features

| Card | Metric | Dimension | Visual |
|---|---|---|---|
| Top tracks | Qualified streams | `track_id` (join a backend track lookup for titles) | Table |
| Top playlists | Adds, shares | `playlist_id` | Table |
| Track quality | Plays, qualified rate, completion, skips | `track_id` | Table |
| Feature adoption | Users with search / like / playlist / share / download | Feature flag (derived) | Bar |
| Offline usage | `offline = true` share of plays/downloads | Date | Line |

`track_id`/`playlist_id` are opaque; join to the Django DB in BigQuery (scheduled export or CSV) to display titles. Do not expose private track IDs publicly.

## 6. Data-quality strip (always visible)

| Tile | Definition | Alert |
|---|---|---|
| Events by `mw_traffic` | external/internal/test counts | test > 0 in production reports → filter bug |
| Events missing `mw_traffic` | count | > 0 → client regression **or** GA4's automatic enhanced-measurement `page_view` (turn it off) |
| Duplicate `track_play` | same user+track within 5s | > 0.5% → double-fire regression |
| Parameter coverage | share of events with expected params | < 100% → registration/release regression |
| Consent pre-hits | from Playwright/CI, not GA | any failure blocks release |
| GA sessions vs proxy/CDN | ratio (once available) | outside ±10% → investigate |
| BigQuery row count vs GA UI | daily | divergence → sampling/thresholding/export issue |

## 7. Delivery

- **Build:** GA4 Explorations for ad-hoc; Looker Studio (BigQuery connector) for the shared dashboard.
- **Refresh:** BigQuery daily export; streaming for live QA only.
- **Access:** founder + one analyst; no shared logins.
- **Cadence:** weekly review of audience/acquisition/engagement + data-quality strip; monthly reconciliation against backend for test accounts.
- **Caveats panel** (put it on the page): consenting users only; no unique humans; no cross-device; no minors policy yet; ad blockers/ITP undercount; referrer stripping; offline/background gaps.
