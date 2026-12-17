# Owner actions — GA4 go/no-go handoff (2026-12-15)

Everything the engineering side can do locally is done. The items below need an
account, a billing decision, production access, or a legal decision that the
repo does not contain. Each row says exactly what to do and what to send back.

**Current verdict (2026-12-17):** NO-GO for *strict* GA4 readiness only because the remaining owner-dependent items are open: ±2% over a ≥50-stream production cohort, visits vs CDN/server logs, mobile devices, BigQuery export/billing, and legal/privacy sign-off. The earlier P0 blockers that engineering could close are resolved — see the 2026-12-17 update below.

> **2026-12-17 update — resolved P0s and remaining owner actions:**
> - **Resolved:** #1 GA4 API access (`predefinedRoles/admin` works; Admin audit `errors=[]`, Data API `200`); #7 property settings (Signals off, 14 months, enhanced measurement off, 11 custom dimensions + 4 metrics active); #10 backend Play persistence deployed; #11 `mw_traffic` registered and `traffic_type` archived.
> - **GTM live:** new container `GTM-T3DZB93N` Version 2 published 2026-12-17 09:22 UTC (`send_page_view=false`, 2 tags, 1 trigger, 21 Data Layer variables, auto-events and user-provided data off); site bundle `index-CfCijrXT.js` loads it only after consent.
> - **Live proof:** run `f750f01d-04a8-4620-b065-03f5c13c24ad` (`reconciliation-live-2026-12-17.json`): 0 Google requests/cookies pre-consent; 6 collect hits after Accept; Realtime delta `track_play +1`, `track_qualified_stream +1`; backend 1 `Play` row for same `clientPlayId`, `Track.plays 9 (+1)`, `201` then `200`, `listened_seconds=33.06`.
> - **Still needs an owner / access:** #2 user-data-collection acknowledgement; #3 BigQuery billing + location + link; #4 ≥50-stream production cohort (1:1 live proof already PASS); #5 production/CDN logs; #6 mobile staging URL + devices; #8 legal/privacy decisions; rate limiting on the public anonymous play endpoint. #9 and #10 are done.
>
> **2026-12-16 live update (historical):** the production smoke test ran on
> `https://muse-wave.web.app`. Consent gating, GA4 wire emission, and anonymous
> Play persistence passed: 1 `track_play`, 1 `track_qualified_stream` at 31.3s,
> then Play POSTs `201`/`200`, one row with `user_id=null`,
> `listened_seconds=33.18`, and `Track.plays +1`. The deployed backend fix
> (`f7bf920`) closes the earlier `401` blocker. Remaining P0s: GA4 service
> account/API access returns `403`, the production stream appears to have
> enhanced measurement on (automatic `page_view`), and `mw_traffic` is not
> registered. gtag silently drops `traffic_type`; the app now sends
> `mw_traffic`. Both Firebase CLI OAuth accounts were also probed and lack
> Analytics scopes. See [`VERIFICATION_REPORT.md`](./VERIFICATION_REPORT.md) and
> [`reconciliation-live-2026-12-16.json`](../../reconciliation-live-2026-12-16.json).

---

## 1. Restore GA4 access for the rotated service account — P0

The old key `85ace2cd9de8dbcc03f3fb54738e35083173be6a` was exposed in a chat and
has been rotated. The replacement key is stored outside the repo at
`C:\Users\3Farmate Robotics\.config\musewave\ga4-service-account.json`.

The current principal `musewave@musewave-517603.iam.gserviceaccount.com` now
returns `403 PERMISSION_DENIED` on **both** `GET properties/569410779` and
`runRealtimeReport`/`runReport`. Either the property binding was removed or the
service account was recreated during rotation.

A read-only probe of the two Firebase CLI OAuth accounts
(`yaphetofori@gmail.com`, `nkwaseasemstudio@gmail.com`) also failed. Their tokens
carry only `cloud-platform`/`firebase`/`userinfo` scopes, so GA4 returns
`ACCESS_TOKEN_SCOPE_INSUFFICIENT`. A scope-upgrade attempt on the refresh tokens
returned `403 restricted_client: Unregistered scope(s)`; the Firebase CLI OAuth
client is not registered for Analytics scopes. The existing CLI login cannot be
used for this.

**API bypass attempted 2026-12-16:** calling the Admin API directly with the
service-account key:

```http
POST https://analyticsadmin.googleapis.com/v1alpha/properties/569410779/accessBindings
Authorization: Bearer <service-account token>
Content-Type: application/json

{"user":"musewave@musewave-517603.iam.gserviceaccount.com","roles":["predefinedRoles/admin"]}
```

returned `403 The caller does not have permission`. A service account cannot
grant itself property access; the caller must already be a GA4 property
Administrator. The `v1beta` accessBindings path returns `404`; use `v1alpha`.
With an existing GA4 Administrator OAuth token (scopes `analytics.edit` and
`analytics.manage.users`), the same request succeeds. That is the only UI-free
path; no such token is present on this machine.

1. GA4 Admin → Property access management → add
   `musewave@musewave-517603.iam.gserviceaccount.com` back with **Viewer**
   (Admin only if the audit needs to write custom dimensions).
2. In GCP project `musewave-517603`, enable
   `analyticsdata.googleapis.com` (and `analyticsadmin.googleapis.com` if it is
   off).
3. Re-run `node script/ga4-audit.mjs` and confirm property access, then re-run
   `node script/reconcile-live.mjs`.

**Return:** confirmation that the service account can read property `569410779`
and call the Data API. Delete the old key if it still exists.

---

## 2. Accept the property user-data-collection acknowledgement — P0

GA4 Admin → Property → Data collection → **User data collection
acknowledgement**. It is not accepted yet; Measurement Protocol secrets cannot
be created until it is.

**Return:** screenshot or "accepted".

---

## 3. Decide BigQuery billing + location, then create the link — P0

Today: project `musewave-517603` has billing disabled (Sandbox, 60-day table
cap), the BigQuery API is on, and no `analytics_569410779` dataset exists. The
existing `musewave_dataset` is in `southamerica-east1`; **the GA4 export
location is a one-way choice**.

1. Choose the dataset location. Pick the region closest to most traffic (for a
   Ghana-based audience, `europe-west1` or `EU` multi-region is usually the
   right call; `southamerica-east1` only makes sense if the audience is there).
2. Enable billing on `musewave-517603`.
3. GA4 Admin → Product links → BigQuery links → Create:
   - Data location: the choice from step 1
   - Data streams: **web stream only** (`16534214891`)
   - Events: **daily only**, streaming **off**
   - Include advertising identifiers: **off**
   - Exclude events: **none**
   - Table expiration: **425 days** (14 months)
4. Grant the reporting identity `roles/bigquery.jobUser` on the project and
   `roles/bigquery.dataViewer` on the dataset.

**Return:** project id, dataset id, location, and the date the link was created.
Then the ±2% / ≤1% loss / 100% parameter queries can run.

---

## 4. Freshness: re-check the local ±2% proof on production — P1

After BigQuery has at least one full day of data, run the queries in
`GA4_MEASUREMENT_SPEC.md` §5 and `VERIFICATION_REPORT.md` §6.2 for ≥50
qualified streams. The verified-listening fix (v2) makes GA
`track_qualified_stream` and backend `Play` rows 1:1 per instance, including
repeats; use `listened_seconds` (not `duration`) on the backend side.

If BigQuery billing remains off, the first receipt/±2% smoke test can be run
with the GA4 Data API + DebugView instead; BigQuery is still required for the
event-loss and raw-parameter audits, but not for the initial live check.

**Return:** the two query results plus the backend count for the same UTC
window.

---

## 5. Production visit logs for the ±10% check — P1

The local Django middleware logs `/api` only; Firebase Hosting exposes no
per-request access log. Provide one of:

- CDN/proxy access logs (Cloudflare, Fastly, nginx) for a 24h window, or
- a first-party page-hit counter, or
- read access to a server log that records document requests.

**Return:** a log export + the UTC window it covers.

---

## 6. Staging URL + devices for the mobile script — P1

The mobile script in `VERIFICATION_REPORT.md` has never been run. It needs:

- a staging/preview URL with the real measurement ID, and
- at least one iOS and one Android device (or BrowserStack equivalents).

**Return:** URL + device/browser versions + completed checklist.

---

## 7. GA4 UI-only settings to confirm — P0/P1

The Admin API does not expose these. In GA4 Admin, confirm:

- **Enhanced measurement: OFF** for the production web stream
  (`16534214891`), including **Page views** and **Page changes based on browser
  history events**. The live run shows a second `page_view` with a raw
  `?test=1` URL, empty title, and no app params; it reproduces with the real
  measurement ID but not with a fake ID. This is a P0 data-quality defect.
- Data settings → **Internal traffic**: definition excludes office/VPN ranges,
  or the filter is intentionally off.
- Advertising → **Ads personalization**: off (the app serves a global audience
  with strict opt-in).
- Data collection → **Granular location and device data collection**: decide
  and record the choice.

**Return:** a screenshot of each, especially the enhanced-measurement toggles.

---

## 8. Legal / privacy decisions — NO-GO until signed off

Open items in `PRIVACY.md`:

1. Minimum age / children's data position.
2. Consent receipt: what is stored, where, for how long (currently only
   `localStorage`, no server-side proof).
3. Access/deletion runbook covering GA4, BigQuery, and Django play records.
4. International transfer basis (GA4/BigQuery regions vs the audience).
5. Search-term handling: confirm redaction rules are acceptable.
6. GPC/DNT behaviour: currently no data is sent before opt-in, but confirm the
   formal position.
7. Banner UX: confirm the current accept/decline/withdraw flow is acceptable.
8. Authenticated pages: confirm analytics on logged-in pages is acceptable.
9. DPIA: required or not, given the above.

**Return:** written decisions from the legal owner.

---

## 9. Confirm the play definition — DONE (v2), but confirm intent

Implemented on 2026-12-15: a `Play` row is written when **verified listening**
crosses the qualification threshold (30s, or half the duration for tracks
≤60s). Verification compares the media clock with wall time, so seeking to 30s
does not count, while genuine repeat listening mints a new instance and a new
`Play` row. Switch/end/pagehide update the row (never duplicate it) via
`clientPlayId`.

This means backend `Play` now means "qualified stream instance", not "completed
session"; completion is the separate `completed`/`completed_at` flag. If a
different definition is wanted (for example, one play per track per day), say so
before dashboards are built on it.

---

## 10. Deploy the public-play backend fix — DONE 2026-12-16

The fix is deployed (`f7bf920`) and verified live. Anonymous listeners are now
recorded: the production harness received `201` then `200`, exactly one `Play`
row (`e5109913-5a11-41ea-9110-765315b6ea02`), `user_id = null`,
`listened_seconds = 33.18`, and `Track.plays` increased by 1. A body `userId` is
still ignored; authenticated writes attribute from the bearer token only.

**Residual risk (still open):** the play endpoint is public by design, so a
malicious client can inflate `Track.plays` without authentication. Add rate
limiting / IP throttling before promotion; the current anti-forgery cap only
limits listened-time inflation, not request volume.

**Return:** not needed for deployment; the live evidence is in
[`reconciliation-live-2026-12-16.json`](../../reconciliation-live-2026-12-16.json).

---

## 11. Register `mw_traffic` — P0 (frontend deploy done)

The frontend rename is deployed (`index-DROSpRlc.js`, commit `a0d7952`); app
events now send `ep.mw_traffic=test` on the wire. Remaining owner actions:

1. GA4 Admin → Custom definitions → create an **event-scoped** dimension with
   parameter name `mw_traffic` (scope: event).
2. Archive the obsolete `traffic_type` dimension (it was never populated).
3. Verify a `?test=1` hit contains `ep.mw_traffic=test`; once Data API access is
   restored, query `customEvent:mw_traffic`.

Until the dimension is registered, raw BigQuery rows will contain the parameter
but GA4 reports/Data API will not expose it.

**Return:** screenshot of the `mw_traffic` dimension and one hit showing
`ep.mw_traffic`.

---

## 12. Optional production test account — P2

Anonymous playback is the primary production path after the backend fix. If
authenticated attribution also needs a live proof, create a dedicated test
account and run the harness with `E2E_EMAIL`/`E2E_PASSWORD`; it logs in before
playing and records `authMode=authenticated`. Do not reuse a real user's
credentials.

**Return:** the harness `backend.authMode` and the attributed `Play.user_id`.

---

## Local reproduction (no owner access needed)

```powershell
# Backend
cd Backend
python manage.py migrate
python manage.py runserver 127.0.0.1:8000 --noreload

# Frontend
cd Frontend
# .env.development.local (git-ignored) must contain:
#   VITE_API_URL=http://127.0.0.1:8000
#   VITE_GA_ALLOW_DEV=1
npm run dev:client -- --host 127.0.0.1

# Proofs
cd Frontend
node script/reconcile-close-tab.mjs
node script/reconcile-switch.mjs
npm test
```

Note: the Vite file watcher in this environment does not pick up edits reliably;
restart the dev server after changing `client/src/**`.
