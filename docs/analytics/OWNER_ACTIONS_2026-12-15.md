# Owner actions — GA4 go/no-go handoff (2026-12-15)

Everything the engineering side can do locally is done. The items below need an
account, a billing decision, production access, or a legal decision that the
repo does not contain. Each row says exactly what to do and what to send back.

**Current verdict:** NO-GO for strict GA4 readiness. Client instrumentation,
property settings, and the verified-listening stream fix (v2) are verified
locally; GA4 receipt, visits-vs-CDN, mobile, BigQuery, and legal are not.

---

## 1. Rotate the exposed service-account key — P0

The key `musewave@musewave-517603.iam.gserviceaccount.com` (key id
`85ace2cd9de8dbcc03f3fb54738e35083173be6a`) was pasted into a chat, so treat it
as compromised. It is currently stored outside the repo at
`C:\Users\3Farmate Robotics\.config\musewave\ga4-service-account.json` and has
no GA4 property role (the admin binding was removed after setup).

1. GCP console → IAM & Admin → Service Accounts → `musewave@musewave-517603` →
   Keys → delete key `85ace2cd…`.
2. Create a new JSON key only if an audit re-run is needed, download it to
   `%USERPROFILE%\.config\musewave\`, and never paste its contents anywhere.
3. Delete the old local file.

**Return:** confirmation that the old key id is gone.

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

## 7. GA4 UI-only settings to confirm — P1

The Admin API does not expose these. In GA4 Admin, confirm:

- Data settings → **Internal traffic**: definition excludes office/VPN ranges,
  or the filter is intentionally off.
- Advertising → **Ads personalization**: off (the app serves a global audience
  with strict opt-in).
- Data collection → **Granular location and device data collection**: decide
  and record the choice.

**Return:** a screenshot of each.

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
