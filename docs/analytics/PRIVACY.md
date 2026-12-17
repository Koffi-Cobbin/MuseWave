# Privacy & data map — MuseWave analytics

> Not legal advice. This maps what the code actually does and flags decisions that need a lawyer/DPO. Global audience, so the build applies the **strictest** model everywhere: analytics is off until explicit opt-in.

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

**Property settings verified 2026-12-17 via Admin API (`errors=[]`):** Google Signals **disabled**, data retention **14 months**, enhanced measurement **off**, 11 custom dimensions + 4 custom metrics active (`mw_traffic` registered; `traffic_type` archived), and the 8 required key events present. `purchase` remains a non-deletable GA4 default key event; no app/GTM purchase or ecommerce tracking is enabled. GTM container `GTM-T3DZB93N` Version 2 is live with automatic event detection and user-provided data disabled; both GA4 tags require `analytics_storage`.

## 2. Data inventory (what leaves the browser)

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

### Never sent
Name, username, email, password, access/refresh tokens, user ID, IP address (GA4 does not log it), precise location, contacts, microphone/audio, uploaded files, age, gender, interests, advertising identifiers, Google signals data.

### Sent but sensitive-ish
- `track_id` / `playlist_id` are opaque but high-cardinality; they link analytics to public content.
- `search_term` is free text: users may type third-party names, addresses or special-category words. Only email/phone patterns are redacted.
- `page_path` normalises artist usernames and share tokens, so raw usernames/tokens do not leave, but the **presence** of a visit to `/artist/:slug` is still behavioural data.

## 3. Regional legal basis

| Market | Instrument | Basis used | Notes |
|---|---|---|---|
| EU/EEA | GDPR + ePrivacy | **Consent** (Art 6(1)(a)) for analytics storage/IDs; no legitimate-interest analytics | Prior opt-in; no non-essential cookie before consent. Consent must be freely given, specific, informed, withdrawable — banner links to `/privacy`. |
| UK | UK GDPR + PECR | **Consent** | Same as EU; PECR reg. 6 for storage/access. |
| Nigeria | NDPA 2023 (+ NDPR legacy) | **Consent** | NDPA allows consent or legitimate interest; we choose consent globally. Check child provisions and cross-border transfer rules. |
| US (CA/CPRA + other states) | CCPA/CPRA, state privacy laws | **Consent** (stronger than required) | No sale/share for cross-context behavioural advertising; no ads/signals. Honor opt-out/withdrawal via the same control. |
| Global/other | — | **Consent** | Strictest-model approach; no analytics until accepted. |

## 4. Transfers & processors

- **Google LLC / Google Ireland Ltd** — GA4 collection and BigQuery. Data may be processed in the US.
- Transfer mechanism to confirm: EU–US Data Privacy Framework (if Google’s certification covers the service) and/or Google’s SCCs; accept Google’s data-processing terms.
- **BigQuery region** is chosen at export setup — pick deliberately (e.g. EU for EU audience) and record it.
- **Firebase Hosting** serves the SPA globally; it does not receive analytics events.
- **Django backend (PythonAnywhere)** holds account/play records; not connected to GA except by aggregate reconciliation.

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
10. **Processor terms & DPIA.** Accept Google’s data-processing terms; document the legitimate-interest assessment for any security logging outside analytics.

## 6. Residual risks (accepted or to mitigate)

- Ad blockers/ITP reduce data; no workaround without server-side tagging (which raises its own privacy issues).
- Offline queue can retain up to 50 sanitized events for 24h in `localStorage`; they are deleted on withdrawal.
- `debug_mode` adds a parameter but no extra personal data.
- If a future feature adds `user_id`, cross-device linking or ads, this document must be revisited **before** shipping.
