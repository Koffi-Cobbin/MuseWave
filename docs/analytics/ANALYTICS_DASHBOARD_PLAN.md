# Analytics Dashboard — Implementation Plan

**Status:** Draft — not started
**Date:** 2026-12-31
**Scope:** Staff-only, first-party analytics page inside the MuseWave app (`/analytics`)
**Companion docs:** `FIRST_PARTY_MEASUREMENT.md` (data contract), `DASHBOARD.md` (GA4-only spec — separate, not replaced by this)

---

## 1. Goal

One page that tells the founder/team how MuseWave is doing using **data the backend already owns** — no Google login, no BigQuery, no consent caveats.

- Works for **all visitors**, including those who decline GA4.
- Shows **totals + trends + top tracks + top features** for a selected date range.
- Ships as one small backend endpoint + one React page, using existing Recharts and glass-card UI.

---

## 2. What the page shows

Default range: **last 28 days** (UTC), with **7 / 28 / 90** selector and a Refresh button.

### 2.1 KPI cards (compared with previous equal-length period)

| Card | Definition | Source |
|---|---|---|
| Qualified plays | Count of `Play` rows (verified listening ≥ threshold) | `Play` |
| Completed plays | `Play` rows with `completed=True` | `Play` |
| Completion rate | completed ÷ qualified plays | `Play` |
| Listening time | Sum of `listened_seconds` ÷ 3600 (hours) | `Play` |
| Signed-in listeners | Distinct non-null `Play.user` in range | `Play` |
| Downloads | Count of `Download` rows | `Download` |
| New sign-ups | Users created in range | `User.date_joined` |
| Uploads | Tracks created in range | `Track.created_at` |
| API requests | Sum of tracked daily route counters | `DailyUsageMetric` |

Each card shows the value and a small up/down delta vs the previous period.

### 2.2 Plays trend (one chart)

- Bars: daily qualified plays.
- Line (secondary axis): daily API requests.
- Zero-filled for days with no data. UTC days.

### 2.3 Breakdowns

| Panel | Content |
|---|---|
| Audience split | Anonymous vs signed-in plays (simple bar or donut) |
| Top tracks (top 10) | Title, artist, qualified plays, completion %, avg listened seconds, downloads — sorted by plays in range |
| Top features (top 10 routes) | Friendly label + call count, e.g. `Tracks: create`, `Search`, `Playlists: add track`, `Shares: create` (mapped from `api.<method>.<url_name>`) |

### 2.4 Footer strip (honesty notes)

- Counts come from the Django DB; UTC days; backend counts **verified listening instances**, not impressions.
- Anonymous plays cannot be deduplicated — "Signed-in listeners" is not total unique people.
- No geography, device, acquisition, or search terms (GA4-only, consent-limited; see `DASHBOARD.md`).
- Test traffic is **not** excluded.
- Public play endpoint has no rate limiting yet.

---

## 3. Deliberately out of scope (v1)

- GA4 / BigQuery / Looker Studio data, realtime, funnels, retention cohorts, location/device.
- Per-user drilldown, CSV export, alerting, scheduled emails.
- New database tables or migrations — everything needed is already stored.
- Redesigning `/dashboard` (artist dashboard stays as-is).

---

## 4. Data sources (existing)

| Data | Where | Notes |
|---|---|---|
| Plays | `Play` (`created_at`, `track`, `user`, `listened_seconds`, `completed`, `source`, `play_instance`) | `user` is null for anonymous listeners |
| Downloads | `Download` (`created_at`, `track`, `user`) | |
| Users | `User.date_joined`, `is_staff` | |
| Tracks | `Track` (`title`, `artist`, `user`, `visibility`, `created_at`) | |
| Likes | `Like` | optional for v1 totals |
| Aggregate API usage | `DailyUsageMetric` + `GET /api/usage/summary` (`IsAdminUser`) | `api.<method>.<url_name>` daily counts; polling/session routes already excluded |

Existing stats endpoints (`/api/tracks/:id/stats`, `/api/users/:id/stats`) are not used for this page — they would require fan-out calls and are not aggregate-across-tracks.

---

## 5. Backend: one new endpoint

`GET /api/analytics/overview?days=28` — `IsAdminUser` (staff only)

- `days`: `7 | 28 | 90` (also accept `1..366`; invalid → `400`). `to` defaults to today UTC, `from = to - days + 1`.
- Single request returns everything; previous period is the equal-length window immediately before `from`.
- New view in `Backend/musewave/views.py` (e.g. `analytics_overview`) + route in `Backend/musewave/urls.py`; no model changes.

Response shape:

```json
{
  "range": { "from": "2026-12-04", "to": "2026-12-31", "days": 28, "timezone": "UTC" },
  "totals": {
    "qualified_plays": 0,
    "completed_plays": 0,
    "completion_rate": 0.0,
    "listened_hours": 0.0,
    "anonymous_plays": 0,
    "signed_in_plays": 0,
    "signed_in_listeners": 0,
    "downloads": 0,
    "new_users": 0,
    "new_tracks": 0,
    "api_requests": 0
  },
  "previous": { "qualified_plays": 0, "downloads": 0, "new_users": 0, "new_tracks": 0, "api_requests": 0 },
  "daily": [
    { "day": "2026-12-04", "plays": 0, "completed": 0, "downloads": 0, "new_users": 0, "api_requests": 0 }
  ],
  "top_tracks": [
    {
      "track_id": "…",
      "title": "…",
      "artist": "…",
      "plays": 0,
      "completion_rate": 0.0,
      "avg_listened_seconds": 0.0,
      "downloads": 0
    }
  ],
  "top_routes": [{ "metric": "api.post.tracks-create", "label": "Tracks: create", "count": 0 }]
}
```

Implementation notes:
- Aggregate in SQL (`annotate`/`aggregate`, `TruncDate` or fill days in Python) — avoid Python-side iteration over plays.
- `avg_listened_seconds`: prefer `listened_seconds`; rows that predate migration 0012 carry 0 — acceptable for v1.
- `completion_rate` in percent (0–100), rounded to 1 decimal.
- `top_tracks` sorted by plays desc, limit 10; public/private both included because response is staff-only.
- `top_routes`: sum `DailyUsageMetric` over range, group by metric, top 10; friendly labels map in the view, raw key kept.
- Add DB indexes on `Play.created_at`, `Download.created_at` only if the queries are slow on production data.

---

## 6. Access control

- **Backend:** `IsAdminUser` — anonymous gets `401`, signed-in non-staff gets `403` (same pattern as `/api/usage/summary`).
- **Frontend:** the auth payload does not expose staff status today.
  - Add read-only `is_staff` to the user payload returned by login/refresh/me (`UserSerializer` / `UserDetailSerializer`).
  - Add `isStaff` to the client auth user type; render the nav link and `/analytics` route only when true. Non-staff visitors who open `/analytics` directly see a simple "Staff only" message (no redirect loop).

---

## 7. Frontend page

New file `Frontend/client/src/pages/analytics.tsx`; route `/analytics` in `App.tsx`; nav entry in `SidebarNav` (desktop) and AccountSheet in `BottomNav` (mobile), staff only.

Layout (top → bottom, responsive, stacks on mobile):

```
Analytics                         [7d] [28d] [90d]  [Refresh]
Last updated 12:40 UTC · Source: MuseWave backend

[Qualified plays] [Completion] [Listening hours] [Downloads] [New sign-ups] [API requests]

┌──────────────── Daily plays ────────────────┐
│  bars = plays   line = API requests         │
└─────────────────────────────────────────────┘

[Anonymous vs signed-in plays]  [Top tracks table]  [Top features table]

Caveats: UTC days · verified listening instances · anonymous plays not deduplicated · no test exclusion
```

- Uses existing `apiRequestJson`, `recharts`, `lucide-react`, and the same glass cards/skeletons as `/dashboard`.
- States: loading skeleton, error card with Retry, empty state ("No plays in this range yet" with zeros still shown).
- Add small pure formatters in a helper (e.g. `client/src/lib/analyticsOverview.ts`) with unit tests: routes → friendly labels, percentages, compact numbers, delta sign/percentage.

---

## 8. Steps & order

1. **Backend endpoint + tests** — add `analytics_overview`, route, friendly label map; tests: staff 200, non-staff 403, anonymous 401, invalid `days` 400, totals/daily/top_tracks/top_routes match a seeded fixture. `python manage.py check`.
2. **Expose `is_staff`** in auth user serializer + client user type; verify login/me responses.
3. **Frontend page** — `analytics.tsx`, route, staff-only nav entries, `apiConfig` entry for `/api/analytics/overview`.
4. **Verification** — run backend locally against seeded DB; compare dashboard numbers with a Django shell query for the same UTC range; `npm test`, `npm run build`, `npx tsc --noEmit` (fix any new errors).
5. **Deploy** — backend first (endpoint + `is_staff`), then frontend build to Firebase Hosting.

---

## 9. Acceptance criteria

- [ ] Staff user sees correct totals/trend/top tables for 7/28/90 days; numbers reconcile with direct ORM queries on the same range.
- [ ] Non-staff signed-in user gets `403`; anonymous gets `401`; nav link hidden for non-staff.
- [ ] Empty range renders zeros and an empty state without errors.
- [ ] No IP, user-agent, email, or per-user rows in the response.
- [ ] Page works on mobile and desktop; existing tests still pass; build passes.
- [ ] Caveat strip visible on the page.

---

## 10. Later (not now)

CSV export · GA4 consent-side panel (sessions/geo/acquisition) · date range picker · test-traffic flag on backend writes · rate limiting on the public play endpoint · automated data-retention job for `DailyUsageMetric`.
