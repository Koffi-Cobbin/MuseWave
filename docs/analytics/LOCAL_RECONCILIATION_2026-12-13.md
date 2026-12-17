# Local GA4 ↔ Django reconciliation — 2026-12-13

**Status:** executed locally and live; **NO-GO for strict GA4 readiness** until GA4 receipt/access, BigQuery, sessions-vs-CDN, mobile, and legal review are resolved. The 30s backend-recording gap was **fixed on 2026-12-15**, the play measurement was upgraded to verified listening time (v2) the same day, and the anonymous-play fix was **deployed and verified live on 2026-12-16** — see the addenda below.

> **2026-12-17 supersession note:** the GA4 `403`, unregistered `mw_traffic`, automatic `page_view`, and GA4 receipt blockers recorded in this historical file are **resolved**. New GTM container `GTM-T3DZB93N` Version 2 is live, the service account has `predefinedRoles/admin`, Admin/Data API return `200`, and live run `f750f01d-04a8-4620-b065-03f5c13c24ad` proved 1:1 GA4 Realtime ↔ backend parity (`reconciliation-live-2026-12-17.json`). See [`VERIFICATION_REPORT.md`](./VERIFICATION_REPORT.md), [`README.md`](./README.md), and [`GA4_MEASUREMENT_SPEC.md`](./GA4_MEASUREMENT_SPEC.md) for the current state. Remaining unverified: ≥50-stream cohort, visits vs CDN/server logs, mobile, BigQuery, legal.

This report records only what was actually run. Anything not evidenced by a raw source (network request, backend DB row, Admin API response) is labelled **UNVERIFIED**.

---

## 0. Addendum — 2026-12-15: verified play measurement (v2, EXECUTED)

**Decision taken:** record at the qualification threshold with an idempotent upsert, and measure *verified listening time* rather than media position (option 1 from §4, upgraded after the first fix).

**Why v2:** the first fix recorded `Math.floor(currentTime)` at 30s. Seeking to 30s therefore produced a legitimate-looking Play without 30s of listening, and a repeat could not increase the play count because the per-track guard suppressed the second run. v2 credits only media-clock advance that is consistent with wall time and treats every continuous run as its own instance.

**Implementation**

- `Frontend/client/src/playback/playSession.ts` + 11 unit tests (`playSession.test.ts`): `PlaySessionTracker` credits `dp` only when `0 ≤ dp ≤ dt + 1`, ignores paused/seeking ticks, rejects forward seeks, detects loop wraps (`position ≤ 3` after `position ≥ duration − 3`) and mints a new instance on repeat/`ended`. Threshold = 30s, or `duration / 2` for tracks ≤60s.
- `Frontend/client/src/components/PlayerBar.tsx`: instances are armed by the media `playing` event (so stale ticks from the previous source cannot be credited), ticked by `timeupdate`, finalized on track change/`ended`/`pagehide`/unmount. `track_qualified_stream` and the backend Play are emitted per instance; the same `clientPlayId` is re-sent on finalize.
- `Backend/musewave/models.py` + migration `0012_add_verified_play_fields.py`: `Play.listened_seconds`, `position_seconds`, `play_instance`, `source`, `completed_at`. `duration` remains as the rounded listened value.
- `Backend/musewave/views.py` `create_play`: accepts the v2 fields, clamps listened to the track length + 5s, caps updates by wall time since creation (anti-forgery), keeps `completed` sticky, and increments `Track.plays` with `F('plays') + 1` (no read-modify-write race).

**Verification runs (EXECUTED against the local Django server on the v2 code)**

| Scenario | GA `track_qualified_stream` | `POST /play` calls | Backend rows for the instance | Backend final state | Evidence |
|---|---|---|---|---|---|
| Close tab at ~34s, no track change | yes | 1 captured (201); pagehide update also landed | **1** | `listened=36.51s`, `position=36.51s`, `instance=1`, `source=manual` | `Frontend/reconciliation-close-tab.json` |
| Switch track after 30s | yes | 2 (201 then 200) | **1** | `listened=35.48s`, `position=35.49s`, `instance=1`, `source=manual`, `completed=false` | `Frontend/reconciliation-switch.json` |
| Direct API upsert | n/a | 201 then 200 | **1** | `listened=35.7s`, `position=35.9s`, `completed=true`, `completed_at` set | backend shell + `/api/tracks/{id}/plays` |

Additional checks:

- `npx vitest run`: **92 passed** (9 files, including the 11 tracker tests). `npx tsc --noEmit`: only the 7 pre-existing errors in `artist.tsx`, `dashboard.tsx`, `verify-email.tsx`; no `PlayerBar` errors.
- `python manage.py check`: no issues. `python manage.py makemigrations --check`: no drift. Migration `0012` applied.
- Repeat counting is **unit-verified only** (loop and `ended`→replay mint instance 2 and qualify again). No browser E2E replay was run because it needs a second full threshold wait per repeat; label it accordingly in reports.

**Effect on the ±2% threshold:** GA qualified streams and backend Play rows are now 1:1 per instance in the local runs, including repeats. The threshold can be measured on production once GA4/BigQuery receipt exists; it is not yet claimed as passed.

> Owner-side blockers and their exact steps: [`OWNER_ACTIONS_2026-12-15.md`](./OWNER_ACTIONS_2026-12-15.md).
>
> Note: the 2026-12-15 runs added legitimate test `Play` rows. At the time of writing, `Analytics Test Track` has **8** rows (`plays` counter = 8) and the DB has **131** total `Play` rows. The three v2 runs are `04:27:33` (direct API, `user_id = NULL`), `04:28:57` (close-tab), and `04:29:59` (switch); the 5 older rows carry `listened_seconds = 0` because they predate migration `0012`.

---

## 0b. Live production follow-up — 2026-12-16 (EXECUTED)

Run against `https://muse-wave.web.app` (bundle `index-DROSpRlc.js`) and the production API. Raw evidence: [`reconciliation-live-2026-12-16.json`](../../reconciliation-live-2026-12-16.json), final run `44dbf425-3da7-4187-a900-b45e0e062edb`.

| Check | Result | Evidence |
|---|---|---|
| Consent gate before Accept | **PASS** | 0 Google requests, 0 `_ga` cookies, `gtagLoaded=false`, consent `unset` |
| Events after Accept | **PASS** | 6 `/g/collect` hits; 1 `track_play`, 1 `track_qualified_stream` at 31.3s; `tid=G-M68ZW4NXEG`; `ep.track_id`, `epn.played_seconds=30`, `epn.threshold_seconds=30` on the wire; no email/PII |
| Test/internal tag | **PARTIAL** | `traffic_type` was dropped by gtag; renamed to `mw_traffic`, redeployed, and app events now send `ep.mw_traffic=test`. The automatic enhanced-measurement `page_view` still has no app params, and the GA4 custom dimension still needs registration |
| Duplicate / unattributed `page_view` | **FAIL (property setting)** | Two `page_view` hits: one automatic (raw `?test=1` URL, empty title, no `mw_traffic`) and one app event (normalized URL/title + `mw_traffic`). Reproduced with the real measurement ID on a local page; not reproduced with a fake ID — enhanced measurement appears to be on |
| Anonymous Play row | **PASS** | Play POSTs `201` then `200`; exactly **1** row for the `clientPlayId` (`e5109913-5a11-41ea-9110-765315b6ea02`); `user_id=null`; `listened_seconds=33.18`; `Track.plays` 2 (`+1`) |
| GA4 Data API receipt | **BLOCKED (403)** | `runRealtimeReport` and property `GET` both `403 PERMISSION_DENIED` for the rotated service-account principal. Both Firebase CLI OAuth accounts were also probed and lack Analytics scopes (`ACCESS_TOKEN_SCOPE_INSUFFICIENT`) |
| ±2% streams / ≤1% event loss | **UNVERIFIED** | One live GA qualified stream / one backend row is proven; the ≥50-play count and event-loss check still need GA4 Data API/BigQuery receipt. BigQuery billing is still disabled |

**Backend fix deployed and verified live (`f7bf920`):** `create_play` uses `@permission_classes([AllowAny])` and attributes only from `request.user` (a body `userId` is ignored). The production run above confirms anonymous POST `201`, same-`clientPlayId` update `200`, one row, `user_id=null`, and `Track.plays +1`.

**Remaining follow-up:** verify/turn off enhanced measurement on stream `16534214891`, restore GA4 API access (re-add the service account or grant an owner OAuth account Analytics scope), register `mw_traffic`, then rerun the live harness for GA4 receipt and ±2% parity. The Frontend rename and Backend fix are already deployed. Until then the production ±2% claim remains unverified.

---

## 1. Environment and access

| Item | Value |
|---|---|
| Backend | `http://127.0.0.1:8000` (Django 5.1.15, SQLite) |
| Frontend | `http://127.0.0.1:5000` (Vite dev server, real GA4 measurement ID) |
| GA4 property | `569410779` — “MuseWave - Production” |
| GA4 web stream | `16534214891` — “MuseWave Web - Production” |
| Measurement ID | `G-M68ZW4NXEG` |
| Public test track | `3133fcb6-06aa-460e-843d-199b640ec308` — “Analytics Test Track” |
| Track audio | `https://res.cloudinary.com/dzavrzknt/video/upload/v1777734368/track_249b2173-55fe-4926-afea-9c1f5f2de028_audio.mp3` |
| Actual audio duration | 192.76s (stored track duration is 240s) |
| Backend DB | `Backend/db.sqlite3` |
| Backend request log | `Backend/server.out.log` |
| Backend error log | `Backend/server.err.log` |

### Local test accounts

| Account | Email | Password | Notes |
|---|---|---|---|
| `ga-test-a` | `ga.test.a@musewave.local` | `MuseWaveTest!2026` | Created through the real signup UI; owns the test track |
| `ga-test-b` | `ga.test.b@musewave.local` | `MuseWaveTest!2026` | Created through the real signup UI |

### Django admin

- URL: `http://127.0.0.1:8000/admin/`
- User: `mw_admin`
- Email: `admin@musewave.local`
- Password: `MuseWaveDev!2026`

> These are local development credentials only. The test accounts and seeded data are not production data.

---

## 2. GA4 property audit (EXECUTED via Admin API)

The Analytics Admin API was disabled in the GA4 property’s GCP project `816418646356`. It was enabled, and the audit was re-run successfully.

Raw output: `Frontend/ga4-audit-output.json`.

| Setting | Result | Verdict |
|---|---|---|
| Property name | MuseWave - Production | — |
| Time zone / currency | Africa/Accra / GHS | — |
| Google Signals | `GOOGLE_SIGNALS_DISABLED` | **PASS** |
| Data retention | `FOURTEEN_MONTHS` | **PASS** |
| Enhanced measurement | all toggles off | **CONTRADICTED 2026-12-16** — a live automatic `page_view` (raw URL, empty title, no app params) was reproduced with the real measurement ID; verify the toggle |
| Web stream | `G-M68ZW4NXEG`, default URI `https://muse-wave.web.app` | **PASS** |
| Custom dimensions | 11 registered | **PASS** (11 registrable + built-in `debug_mode`) |
| Custom metrics | 4 registered | **PASS** |
| Required key events | 8 present | **PASS** |
| Extra key events | `purchase` remains | **NOT DELETABLE** via API; app emits no purchase events |
| Firebase links | none | **PASS** (GA4 is not Firebase-linked) |
| BigQuery links | none | **BLOCKED** |
| Service-account admin binding | removed after setup | **BLOCKED** — the current key returns 403; re-add the service account (or grant an owner OAuth account Analytics scope) before re-auditing |

### Registered custom dimensions

`traffic_type`, `track_id`, `playlist_id`, `surface`, `method`, `direction`, `content_type`, `reason`, `visibility`, `offline`, `autoplay`.

> **2026-12-16 correction:** the `traffic_type` dimension was never populated — gtag silently drops that GA4-managed parameter. Register `mw_traffic` instead and archive the old dimension. The list above records what existed at audit time.

### Registered custom metrics

`played_seconds` (seconds), `seconds` (seconds), `threshold_seconds` (seconds), `queue_position` (standard/integer).

### Required key events

`sign_up`, `login`, `track_play`, `track_qualified_stream`, `track_upload`, `search`, `share`, `file_download`.

### GA4 receipt / Data API result

- On 2026-12-13, `runReport` and `runRealtimeReport` for property `569410779` returned HTTP 200 but **zero rows** for the local test window.
- The browser did send `POST https://www.google-analytics.com/g/collect` with `tid=G-M68ZW4NXEG`; the observed response was **204 No Content**.
- On 2026-12-16 the live harness received `403 PERMISSION_DENIED` from both `runRealtimeReport` and `runReport`, and the Admin API property `GET` also returned `403` for the rotated service-account principal.
- The Firebase CLI OAuth tokens for `yaphetofori@gmail.com` and `nkwaseasemstudio@gmail.com` were probed without exposing tokens. Both scopes are limited to `cloud-platform`/`firebase`/`userinfo`; GA4 returns `ACCESS_TOKEN_SCOPE_INSUFFICIENT`, so they cannot replace the service account.
- Therefore: **client dispatch is verified; GA4 server receipt/reporting is UNVERIFIED.** Do not use this run to claim event-loss ≤1% or 100% parameter visibility in GA4/BigQuery.

### Other setup notes

- The property has **not** acknowledged user data collection. Creating Measurement Protocol secrets is blocked until the legal owner accepts the exact acknowledgement in GA4 or through the Admin API. This was not accepted on the owner’s behalf.
- Internal-traffic data filters and ads-personalization toggles are not exposed by the Admin API. They still need a GA4 UI screenshot/check.
- The service-account key was pasted into chat. It was moved out of the repository to `%USERPROFILE%\.config\musewave\ga4-service-account.json`, and its GA4 Administrator binding was removed. **Rotate the key**; moving it does not undo the exposure.

---

## 3. Sign-up reconciliation (EXECUTED)

Both accounts were created through the real signup UI with `?test=1` and `?ga_debug=1`.

| Account | Backend `POST /api/users/create` | Backend `POST /api/users/login` | Client `sign_up` | Google request | Console/page errors |
|---|---|---|---|---|---|
| `ga-test-a` | `201` | `200` | yes | `/g/collect` observed | none |
| `ga-test-b` | `201` | `200` | yes | `/g/collect` observed | none |

Direct network evidence for a temporary diagnostic signup (deleted afterwards) showed:

- `en=sign_up`
- `ep.method=password`
- `tt=test`
- `ep.debug_mode=true`
- `POST https://www.google-analytics.com/g/collect?...tid=G-M68ZW4NXEG...`

Raw evidence:

- `Frontend/reconciliation-local.json` — both accounts, debug events, Google requests, API calls.
- `Frontend/reconciliation-signup-network.json` — direct `sign_up` and `login` collect requests from a temporary account.
- `Backend/server.out.pre-2026-12-15.log` — archived log with `POST /api/users/create 201` and `POST /api/users/login 200` for both accounts (the live `server.out.log` was rotated on 2026-12-15).

**Verdict:** client dispatch and backend creation match exactly for the two-account cohort. **GA4 server receipt remains unverified**, so this is not a full `sign_up` reconciliation pass.

---

## 4. Stream reconciliation and the 30s gap (EXECUTED)

### Test design

- Play “Analytics Test Track” through the real UI.
- Wait until `currentTime >= 30s`; the client fires `track_qualified_stream` once.
- Account A: close the browser at ~35s **without switching tracks**.
- Account B: after the threshold, switch to “Street Dreams” so `PlayerBar` flushes the previous session.

### Results

| Run | GA `track_play` | GA `track_qualified_stream` | Audio at qualification | Backend `Play` row | Backend duration |
|---|---|---|---|---|---|
| A — close at ~35s | yes | yes | 33.55s | **none** | — |
| B — main run, then switch | yes | yes | 33.54s | **1 row** | 32.0s |
| B — repeat switch run | yes | yes | ≥32s | **1 row** | 33.0s |

Backend DB totals after the runs:

- `ga-test-a`: **0** `Play` rows.
- `ga-test-b`: **2** `Play` rows (32.0s, 33.0s).
- `Analytics Test Track.plays`: **2**.
- Total `Play` rows in DB: **125** (123 seeded + 2 test rows).

Raw evidence:

- `Frontend/reconciliation-local.json`
- `Frontend/reconciliation-switch.json`
- `Backend/server.out.pre-2026-12-15.log` — `POST /api/tracks/3133…/play 201` for the pre-fix switch runs.
- `Backend/server.out.log` — post-fix `POST /play` `201` (threshold) then `200` (switch update).
- `Backend/db.sqlite3` — queried through `python manage.py shell`.

### Why GA qualified streams can exceed backend `Play` rows

`PlayerBar.recordPlay` writes the backend `Play` row only when:

1. the active track changes or ends; and
2. the previous session lasted at least 30 seconds.

A user who closes the tab at 35s has satisfied GA’s 30s qualified-stream definition, but has **not** triggered the track-change/end path that writes the backend row. Therefore GA can legitimately show **more** qualified streams than backend `Play` rows. This is a metric-definition/product defect, not a GA4 event-loss issue.

### Decision — RESOLVED 2026-12-15

Option 1 was implemented and verified; see §0. The table below is kept for history.

| Option | What changes | Effect on ±2% reconciliation |
|---|---|---|
| **1. Record at threshold - IMPLEMENTED, upgraded to v2** | Call the play endpoint when the qualification threshold is reached (idempotent per instance); update listened/position/completed on end/switch. v2 credits verified listening and mints a new instance on repeats. | Aligns GA qualified streams and backend `Play` rows, including legitimate repeats. Requires dedup and session IDs. |
| **2. Accept and document — not chosen** | Keep recording only on track change/end. Compare only sessions that ended/switched; treat GA qualified as “engaged ≥30s” and backend `Play` as “recorded session”. | Strict ±2% cannot pass for tab-close sessions. Must be documented in reporting. |

---

## 5. Visits vs CDN/server logs (UNVERIFIED)

- The local Django middleware logs **`/api` requests only**; it does not log frontend document requests.
- The frontend was served by Vite locally, so local logs cannot represent production visits.
- Firebase Hosting does not expose per-request access logs in the console.
- A production CDN/proxy access log (Cloudflare, Fastly, nginx, etc.) or a first-party page-hit counter is required.

**Verdict:** the ±10% sessions check was **not run**. No pass is claimed.

---

## 6. BigQuery export (BLOCKED)

Current state:

- GA4 BigQuery links: **none**.
- GCP project `musewave-517603`: BigQuery API **enabled**.
- Billing: **disabled** (`billingEnabled: false`); no billing accounts are visible to the service account.
- Existing BigQuery dataset: `musewave_dataset` in `southamerica-east1` (not the GA4 export dataset).
- Expected GA4 dataset `analytics_569410779`: **does not exist**.

The 14-month requirement cannot be met in BigQuery Sandbox. Sandbox caps table expiration at **60 days** (and has a 10 GiB lifetime storage cap).

To finish:

1. Enable billing on the chosen GCP project.
2. Choose the BigQuery location **before** creating the link (changing it later requires deleting/recreating the link and dataset). EU or US are the documented options; the owner must decide.
3. Create the GA4 BigQuery link with:
   - web stream `16534214891` only;
   - daily export on;
   - streaming off;
   - no event exclusions;
   - advertising identifiers off;
   - dataset default table expiration **425 days** (14 months).
4. Update every existing `events_*` table expiration individually; enabling billing does not retroactively change existing tables.
5. Grant the audit service account `roles/bigquery.jobUser` (project) and `roles/bigquery.dataViewer` (dataset).

The link was **not** created because billing and location are owner decisions, and the location choice is effectively one-way.

---

## 7. Privacy / legal decisions (OPEN)

These are product/legal decisions, not code defects. The current code applies a strict global opt-in model, but the following need an owner/lawyer decision:

1. **Children/minors.** No age gate. Decide age assurance, exclusion, or parental consent; analytics consent alone is not enough.
2. **Consent receipts.** The decision is only in `localStorage`; no server-side proof of who/when/policy version.
3. **Deletion/access rights.** Without `user_id`, an individual cannot be found from an email. Define a `user_pseudo_id`-based deletion process.
4. **International transfers.** Confirm Google DPF/SCC reliance and whether a DPIA/transfer impact assessment is needed.
5. **Search terms.** Free text can contain names, addresses, or special-category words. Decide drop/hash/keep with notice.
6. **GPC/DNT.** The app does not read Global Privacy Control / Do Not Track.
7. **Banner UX.** “Allow analytics” is primary and “No thanks” secondary; consider equal prominence.
8. **Authenticated pages.** `/library`, `/playlists`, `/upload` reveal behaviour; mention in the notice.
9. **Retention.** GA4 is 14 months (verified); BigQuery is blocked and currently would be 60 days in Sandbox.
10. **Processor terms & DPIA.** Accept Google’s data-processing terms and document the assessment.

Also note:

- `mw_traffic=test` is a query-time tag, not a GA4 data filter. Test events remain in standard reports unless filtered in Explorations/BigQuery or a separate stream/property is used. (The original `traffic_type` name was replaced on 2026-12-16 because gtag dropped it.)
- Internal-traffic filtering is IP-based and requires UI configuration; it is not verifiable through the Admin API used here.
- Google Signals is off (verified), so demographics/interests and cross-device are unavailable by design.

---

## 8. Go / no-go summary

| Requirement | Status | Evidence / blocker |
|---|---|---|
| Strict opt-in before any Google request | **PASS (client)** | Existing Playwright suite; zero Google requests before Accept |
| Google Signals off | **PASS** | Admin API `GOOGLE_SIGNALS_DISABLED` |
| 14-month GA4 retention | **PASS** | Admin API `FOURTEEN_MONTHS` |
| Enhanced measurement off | **CONTRADICTED 2026-12-16** — the live wire shows an automatic `page_view`; the Admin API re-check is blocked by 403 |
| 8 key events | **PASS** | Admin API; `purchase` default remains non-deletable |
| 11 dimensions + 4 metrics | **PARTIAL** | Admin API shows the old set, which still includes the obsolete `traffic_type`; register `mw_traffic` and archive it |
| Sign-ups: GA = backend | **CONDITIONAL** | 2/2 client/network + backend `201/200`; GA4 receipt unverified |
| Qualified streams vs backend `Play` ±2% | **PASS (live 1:1) / ±2% BLOCKED** | Local close-tab 1/1 and switch 1/1. Live production: 1 GA qualified stream / **1** backend row (`listened_seconds=33.18`, `Track.plays +1`). The ≥50-play ±2% check still needs GA4 receipt (403) or BigQuery |
| Event loss ≤1% | **UNVERIFIED** | No BigQuery export; live Data API returned 403 |
| 100% parameter visibility in GA4/BQ | **PARTIAL/FAIL** | App events carry `mw_traffic`; the automatic enhanced-measurement `page_view` has no app params, and `mw_traffic` is not registered yet |
| Anonymous Play writes | **PASS (live)** | Deployed `f7bf920`: production POST `201` then `200`, 1 row, `user_id=null`, `Track.plays +1` |
| GA4 Data/Admin API access | **BLOCKED** | Rotated service-account principal returns 403 on both APIs; both Firebase CLI OAuth accounts lack Analytics scopes (`ACCESS_TOKEN_SCOPE_INSUFFICIENT`) |
| Sessions vs CDN ±10% | **UNVERIFIED** | No production/CDN access logs |
| BigQuery 14-month retention | **BLOCKED** | Billing disabled; no link; location undecided |
| Mobile script | **UNVERIFIED** | No staging URL or iOS/Android devices |
| Legal/privacy sign-off | **NO-GO** | Consent receipts, deletion, children, transfers, DPIA open |

**Overall: NO-GO for strict GA4 readiness.** The live smoke test passed consent gating, GA4 wire emission (including `mw_traffic` on app events), and anonymous Play persistence (`201`/one row/`Track.plays +1`). Production proof is still blocked by GA4 Data/Admin API 403 (service account and both Firebase CLI OAuth accounts), an automatic enhanced-measurement `page_view`, and the missing `mw_traffic` dimension registration. BigQuery receipt, sessions-vs-CDN, mobile, and legal sign-off remain open.

---

## 9. Reproduce locally

### Start services

```powershell
# Backend
cd Backend
python manage.py runserver 127.0.0.1:8000

# Frontend (local-only env override)
cd Frontend
# .env.development.local should contain:
# VITE_API_URL=http://127.0.0.1:8000
# VITE_GA_ALLOW_DEV=1
npm run dev:client -- --host 127.0.0.1
```

### Run evidence scripts

```powershell
cd Frontend
node script/reconcile-local.mjs           # two UI signups + two streams
node script/reconcile-close-tab.mjs       # close after the threshold -> exactly one backend Play (v2 listened seconds)
node script/reconcile-switch.mjs          # switch after the threshold -> one row, 201 + 200 update
node script/reconcile-signup-network.mjs  # direct sign_up collect request
```

The scripts create temporary accounts. Delete them and reassign any owned tracks before relying on a clean two-account DB.

### Audit (after re-granting read access)

The service account’s GA4 admin binding was removed after setup; the current key therefore returns `403`. To re-run the audit, add it as a viewer or admin (or grant a GA4-capable owner OAuth account Analytics scope), then:

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS="$env:USERPROFILE\.config\musewave\ga4-service-account.json"
node script/ga4-audit.mjs 569410779
```

Remove the binding again after the audit.

---

## 10. Evidence file index

| File | Contents |
|---|---|
| `Frontend/reconciliation-local.json` | Account A/B signup and 30s playback evidence |
| `Frontend/reconciliation-close-tab.json` | Close-tab run: GA qualified stream + one backend Play with verified `listened_seconds` (v2) |
| `Frontend/reconciliation-switch.json` | Track-switch run: 201 create + 200 update, one row, `listen_time` flush |
| `Frontend/reconciliation-signup-network.json` | Direct `sign_up` / `login` collect requests |
| `Frontend/ga4-audit-output.json` | Admin API property audit |
| `Backend/server.out.log` | Backend requests after the 2026-12-15 restart (30s create `201`, switch update `200`) |
| `Backend/server.out.pre-2026-12-15.log` | Archived 2026-12-13 log with the original create/login/play rows |
| `Backend/server.err.log` | Backend errors/middleware output |
| `Backend/db.sqlite3` | Users, tracks, plays |
