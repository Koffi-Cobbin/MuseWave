# Privacy & data map — MuseWave analytics

> Not legal advice. This maps what the code actually does and flags decisions that need a lawyer/DPO. Global audience, so optional GA4 analytics is off until explicit opt-in. Backend service records and anonymous aggregate counters are separate from optional analytics — see [`FIRST_PARTY_MEASUREMENT.md`](./FIRST_PARTY_MEASUREMENT.md) for the 2026-12-24 implementation and draft LIA.

## 1. Consent behaviour (implemented)

| State | What happens |
|---|---|
| Unset (first visit) | Banner shown. **No** GTM (`gtm.js`) script, **no** Google request, **no** analytics cookie, **no** hit. |
| Granted ("Allow analytics") | `gtm.js?id=GTM-T3DZB93N` injected, consent mode `analytics_storage: granted` (ads denied), landing `page_view` re-sent through the GTM GA4 event tag, events flow. |
| Declined | `ga-disable-<ID>` kill switch, consent update denied, `_ga*` cookies removed, queue cleared, no hits. Stored so the banner does not reappear. |
| Withdrawn (`/privacy` → Turn off) | Same as declined while the script remains loaded but disabled; cookies removed; subsequent navigation produces no hits. |
| Cross-tab change | `storage` event syncs consent state; collection gate follows. |

**Verified in Chromium (Playwright):** zero requests to `googletagmanager.com` / `google-analytics.com` and zero `_ga*` cookies before consent, after decline (+reload), and after withdrawal. See `VERIFICATION_REPORT.md`.

**Verified 2026-12-17:** live production pre-consent 0 Google requests / 0 `_ga` cookies; after Accept `/g/collect` hits reach GA4 (`page_view`, `search`, `track_play`, `track_qualified_stream`, `listen_time` confirmed in Realtime); Playwright covers decline+reload and withdrawal+cookie clear. **Not configured/verified:** BigQuery export/deletion (billing off), mobile browsers/service worker caching, legal sign-off.

The consent gate above governs **optional GA4 analytics only**. The service data and aggregate counters in §2a are not loaded, sent or controlled through GTM/GA4 and do not depend on analytics consent.

**Property settings verified 2026-12-17 via Admin API (`errors=[]`):** Google Signals **disabled**, data retention **14 months**, enhanced measurement **off**, 11 custom dimensions + 4 custom metrics active (`mw_traffic` registered; `traffic_type` archived), and the 8 required key events present. `purchase` remains a non-deletable GA4 default key event; no app/GTM purchase or ecommerce tracking is enabled. GTM container `GTM-T3DZB93N` Version 2 is live with automatic event detection and user-provided data disabled; both GA4 tags require `analytics_storage`.

## 2a. First-party service & aggregate measurement (not GA4; no analytics consent required)

Implemented 2026-12-24. This layer is the **primary engagement measurement** for all visitors, including decliners and anonymous listeners. It does not use Google, client-side analytics storage, cookies, or cross-site identifiers.

| Data point | Example | Destination | Purpose | Legal basis (proposed) | Retention |
|---|---|---|---|---|---|
| Account, uploads, playlists, likes, follows, comments, shares | username, track metadata, playlist rows | Django backend (SQLite currently) | Provide the service and social/creator features | Contract / steps prior to contract | While account/content exists; deletion/export runbook still open |
| Verified plays & downloads | `client_play_id`, track FK, nullable user FK, `listened_seconds`, completion, `source` | Django backend (`Play`, `Download`) | Creator statistics (plays, unique listeners, completion, listening time) and service operation | Contract / legitimate interests | Service lifetime; aggregate stats may outlive account; IP/UA omitted by default |
| Anonymous daily aggregate route counters | `day=2026-12-24`, `metric=api.post.tracks-create`, `count=17` | Django backend (`DailyUsageMetric`; staff-only `/api/usage/summary`) | Capacity/reliability and feature usage for all visitors, including decliners | Legitimate interests (no personal data stored) | No personal identifiers; proposed review limit 24 months (not yet automated) |
| Security/auth audit log | login attempt time, username/email, IP, UA | Backend `auth.log` (security log, not analytics) | Account security and abuse investigation | Legitimate interests / security necessity | Retention schedule not yet automated — counsel/owner decision |
| Legacy IP/UA on old Play/Download rows | IP address, UA captured before 2026-12-24 | Django backend; cleared by `manage.py scrub_client_metadata` | Legacy fields, not needed for service or stats | To be scrubbed to minimise retention | New rows store neither by default (`STORE_CLIENT_IP_UA=False`); local dev scrubbed (8 Play rows), production scrub pending |

**Never stored in `DailyUsageMetric`:** user ID, email, username, IP address, user agent, track/playlist/content ID, request body, query string, or per-request timestamp. Only the UTC day, route name + method key, count, and row `updated_at` are kept. Polling/session endpoints are ignored. Aggregate counters cover successful API calls only; client-only interactions (e.g. skips, local search/filtering, offline saves) are not counted there.

**Logging:** `RequestLoggingMiddleware` now records method, route template, status and duration only (no query strings, tokens, response bodies or PII). Raw IP/UA are omitted from new `Play`/`Download` rows unless an operator explicitly sets `STORE_CLIENT_IP_UA=True`; serializers no longer expose those fields.

## 2b. Optional GA4 data inventory (what leaves the browser only after consent)

| Data point | Example | Destination | Purpose | Legal basis (global build) | Retention |
|---|---|---|---|---|---|
| Page path/title/location/referrer (query stripped to UTM) | `/discover?utm_source=newsletter` | Google Analytics 4 (US) (BigQuery export not configured) | Understand navigation & acquisition | Consent | 14 months (GA4 property + BQ table expiry; billing-enabled project) |
| Client identifier (`_ga` cookie) | `GA1.1.123.456` | GA4 / BigQuery | New vs returning, sessions, DAU/WAU/MAU | Consent | Cookie up to 2 years (GA4 default); event retention 14 months |
| Approximate location | country, city | GA4 (derived from IP) | Geography reporting | Consent | 14 months |
| Device/tech | browser, OS, device category, language, screen | GA4 | Tech reporting | Consent | 14 months |
| Event parameters | `track_id`, `playlist_id`, `search_term`, `seconds`, `played_seconds`, `mw_traffic`, `offline`, `autoplay`… | GA4 / BigQuery | Product analytics, reconciliation | Consent | 14 months |
| Free-text search term | `"burna boy"` (email/phone redacted) | GA4 / BigQuery | Search demand | Consent | 14 months |
| Consent decision | `granted`/`denied` | **This browser only** (`localStorage`) | Remember choice | Necessary (local storage exemption) | Until cleared/withdrawn |
| Internal/test flag | `mw_traffic=test` | GA4 / BigQuery | Data quality | Consent | 14 months |

### Never sent to Google Analytics
Name, username, email, password, access/refresh tokens, user ID, IP address (GA4 does not log it), precise location, contacts, microphone/audio, uploaded files, age, gender, interests, advertising identifiers, Google signals data.

### Sent to Google Analytics but sensitive-ish
- `track_id` / `playlist_id` are opaque but high-cardinality; they link analytics to public content.
- `search_term` is free text: users may type third-party names, addresses or special-category words. Only email/phone patterns are redacted.
- `page_path` normalises artist usernames and share tokens, so raw usernames/tokens do not leave, but the **presence** of a visit to `/artist/:slug` is still behavioural data.

## 3. Regional lawful-basis split (proposed; legal sign-off pending)

Two different bases apply to the two layers. Backend service records and aggregate counters are **not** justified by analytics consent; optional GA4 is always consent-based.

| Market | Instrument | Service data & aggregate counters | Optional GA4 analytics | Notes |
|---|---|---|---|---|
| EU/EEA | GDPR + ePrivacy | Contract (Art 6(1)(b)) for service features/creator stats; **legitimate interests** (Art 6(1)(f)) for security and anonymous aggregate measurement — LIA in `FIRST_PARTY_MEASUREMENT.md` must be signed off | **Consent** (Art 6(1)(a)); no non-essential storage/access before consent (ePrivacy Art 5(3)) | Aggregate API counters are server-side, not client storage/access; `/privacy` and banner link to notice. |
| UK | UK GDPR + PECR | Same split as EU | **Consent** | PECR reg. 6 applies to optional analytics storage/access; server-side counters need no PECR consent. |
| Nigeria | NDPA 2023 (+ NDPR legacy) | Contract / legitimate interests | **Consent** | NDPA allows consent or legitimate interest; check child provisions and cross-border transfer rules. |
| US (CA/CPRA + other states) | CCPA/CPRA, state privacy laws | Service provider / contractual necessity and operational measurement; no sale/share for cross-context behavioural advertising | **Consent** (stronger than required) | No ads/signals; honor withdrawal via the same control. Confirm whether any state treats aggregate counters differently. |
| Global/other | — | Contract / legitimate interests where permitted; strictest local rule controls | **Consent** | Do not describe service/aggregate measurement as “analytics consent”. |

> **Open:** the legitimate-interest assessment is drafted but **not legally reviewed**. Terms/Privacy Policy may cover service data and aggregate measurement but cannot replace consent for GA4 cookies/storage. Special-category/children analysis still applies to both layers.

## 4. Transfers & processors

- **Google LLC / Google Ireland Ltd** — GA4 collection and BigQuery. Data may be processed in the US.
- Transfer mechanism to confirm: EU–US Data Privacy Framework (if Google’s certification covers the service) and/or Google’s SCCs; accept Google’s data-processing terms.
- **BigQuery region** is chosen at export setup — pick deliberately (e.g. EU for EU audience) and record it.
- **Firebase Hosting** serves the SPA globally; it does not receive analytics events.
- **Django backend (PythonAnywhere)** holds account/service records, `Play`/`Download` rows, `DailyUsageMetric` aggregate counters and security logs; it is the **primary** engagement source for all visitors and is not connected to GA except by optional aggregate reconciliation. New API logs record route/status/duration only; `auth.log` still has login IP/UA for security.
- **Legacy client-side only:** client-only interactions (skips, local search/filtering, offline behavior) are not captured by backend counters; GA4 (when consented) is the only source for those, and remains partial due to ad blockers/consent.

## 5. Lawyer / DPO decisions (flagged)

1. **Children/minors.** No age gate. Music apps attract teens. GDPR Art 8 (13–16 by member state), COPPA (<13, US), NDPA child provisions. Decide: age assurance, exclude minors, or parental consent — analytics consent alone is not enough.
2. **Consent receipts.** The decision is only in `localStorage`; there is no server-side proof (who/when/version). Add an append-only consent log (timestamp, policy version, decision, anonymous/session ID; no analytics payload).
3. **Deletion/access rights.** Without `user_id`, an individual’s GA4/BigQuery rows cannot be found from an email. Define a process: use the `_ga` cookie value (`user_pseudo_id`) if supplied, plus BigQuery deletion by `user_pseudo_id`; document retention exceptions.
4. **International transfers.** Confirm DPF reliance/SCCs and whether a DPIA/transfer impact assessment is needed for GA4 + BigQuery.
5. **Search terms.** Decide whether free-text search terms are necessary. Options: drop `search_term`, hash it, or keep with redaction + notice. Special-category data could be typed by users.
6. **GPC/DNT.** The app does not read Global Privacy Control / Do Not Track. Because analytics is opt-in by default this is arguably moot, but confirm for US state laws and any “share” definition.
7. **Banner UX.** “Allow analytics” is styled as the primary button and “No thanks” as secondary. Regulators expect equal prominence; consider equal styling and no dark patterns.
8. **Analytics on authenticated pages.** `/library`, `/playlists`, `/upload` paths reveal behaviour; consent covers it, but mention it in the notice.
9. **Retention enforcement.** Set GA4 to 14 months **and** BigQuery table expiry to 14 months; otherwise BQ keeps data indefinitely. BigQuery **Sandbox** projects cap table expiration at 60 days, so the project must be billing-enabled; enabling billing does not retroactively fix existing tables, so set expiry on every existing `events_*` table as well as the dataset default. **Current blocker (2026-12-13):** GCP project `musewave-517603` has BigQuery API enabled but **billing disabled**, and no BigQuery link exists. The 14-month BQ requirement is not met yet.
10. **Processor terms & DPIA.** Accept Google’s data-processing terms; finalize and sign off the draft legitimate-interest assessment and DPIA screening in [`FIRST_PARTY_MEASUREMENT.md`](./FIRST_PARTY_MEASUREMENT.md) for service data, anonymous aggregate counters and security logs. Update `/privacy` with policy version/effective date.
11. **Retention automation & production scrub.** Run `python manage.py scrub_client_metadata` on production and confirm legacy IP/UA are gone. Decide and automate retention for `DailyUsageMetric` (proposed 24 months), service/creator records, `auth.log` (still records IP/UA), and account/content deletion/export. Keep `STORE_CLIENT_IP_UA=False` unless a documented need exists.
12. **Service terms vs consent language.** Ensure Terms/Privacy Policy describe service data and aggregate operational measurement (contract/legitimate interests) separately from optional GA4 consent, and do not imply declining analytics removes service data.

## 6. Residual risks (accepted or to mitigate)

- Ad blockers/ITP reduce GA4 data; no workaround without server-side tagging (which raises its own privacy issues). First-party backend counters and `Play`/Download records do not depend on the browser loading Google scripts.
- Aggregate route counters cover **successful API calls only** (not client-only skip/local search/offline interactions), and route names can group different UI actions; use them for operational trends, not exact UX funnels. `Track.plays`/`Play` rows remain the source for qualified-stream creator stats.
- Production must run `scrub_client_metadata`; until then legacy raw IP/UA remain in existing Play/Download rows. `STORE_CLIENT_IP_UA` must stay off unless separately justified.
- `auth.log` still contains username/email, IP and UA for security; it is outside analytics consent and needs a retention/access policy.
- Offline queue can retain up to 50 sanitized events for 24h in `localStorage`; they are deleted on withdrawal.
- `debug_mode` adds a parameter but no extra personal data.
- If a future feature adds `user_id`, cross-device linking or ads, this document must be revisited **before** shipping.
- Formal LIA/DPIA sign-off, children/minors approach, consent receipts and deletion runbook remain owner/counsel actions; see [`FIRST_PARTY_MEASUREMENT.md`](./FIRST_PARTY_MEASUREMENT.md).
