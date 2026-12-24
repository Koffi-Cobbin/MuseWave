# First-party measurement & draft LIA

**Status:** Engineering implementation completed 2026-12-24; **draft for counsel/owner review — not legal advice and not approved**.  
**Scope:** MuseWave web app (`Frontend/`) and Django API (`Backend/`), global audience, free MVP.  
**Related:** [`PRIVACY.md`](./PRIVACY.md) (data map + lawyer flags), [`README.md`](./README.md) (GA4 readiness), [`OWNER_ACTIONS_2026-12-15.md`](./OWNER_ACTIONS_2026-12-15.md).

> MuseWave now treats **backend service/creator records and anonymous aggregate counters as its primary engagement measurement**. Google Analytics 4 remains strictly opt-in and is used only as a complementary source for consented acquisition, geography, device, search, and funnel analysis. This document records the design and drafts the legitimate-interest assessment (LIA) / DPIA screening questions that still need legal sign-off.

## 1. Measurement layers

| Layer | Who is covered | Where data lives | Trigger | Legal basis (proposed) | Optional-analytics consent needed? |
|---|---|---|---|---|---|
| **Service data & creator statistics** | All users and anonymous listeners | Django DB (`musewave_*`: accounts, tracks, playlists, likes, follows, shares, `Play`, `Download`, notifications) | User/service actions | Contract / steps prior to contract for account and service features; legitimate interests for operating, securing and improving the service | No — this is the service itself |
| **Anonymous aggregate usage counters** | Every API visitor, including decliners | `daily_usage_metrics` (`day`, `metric`, `count`, `updated_at`) | Successful API responses (2xx/3xx) on tracked routes | Legitimate interests in capacity planning, reliability and product improvement | No — no identifiers stored, no client-side storage/access |
| **Optional product analytics (GA4 via GTM)** | Only visitors who click **Allow analytics** | Google Analytics 4 (+ BigQuery if enabled later); consent state in browser `localStorage` | Client `dataLayer` events after opt-in | Consent | **Yes — strictly opt-in** |

The consent banner and `/privacy` controls continue to govern **only** layer 3. Declining or withdrawing leaves layers 1–2 intact and makes zero Google requests, cookies, or hits.

## 2. Implemented privacy-by-design controls (2026-12-24)

### Backend service records
- `Play` and `Download` rows keep only what the service and creator stats need: user (nullable), track, listening/download fields, timestamps.
- New `Play` / `Download` records store **no raw IP address and no user agent by default**. `STORE_CLIENT_IP_UA` defaults to `False`; setting it to `True` is an explicit operator opt-in that should only be used with a documented basis and retention policy.
- Serializers no longer expose `ip_address` or `user_agent` for `Play` / `Download`; admin list views do not display them.
- Legacy stored values can be cleared with `python manage.py scrub_client_metadata` (`--dry-run` supported). Local dev DB was scrubbed on 2026-12-24 (8 legacy Play rows cleared, 0 Download rows); production still needs the command run.

### Anonymous aggregate counters
- `DailyUsageMetric` stores `day` (UTC date), `metric` (route name + HTTP method, e.g. `api.post.tracks-create`), `count`, and `updated_at`, unique per `(day, metric)`.
- `UsageMetricsMiddleware` increments the counter only for successful `/api/` responses on tracked methods. It ignores polling/session noise (`token_refresh`, `verify_token`, `notifications_unread_count`, `check_like`, `check_follow`, `rebuild_search_index`, `stream_track`, `usage_summary`).
- **Never stored:** user ID, email/username, IP address, user agent, track/playlist ID, request body, query string, or per-request timestamp.
- Staff-only read endpoint: `GET /api/usage/summary?from=YYYY-MM-DD&to=YYYY-MM-DD&metric=...` (max 366 days), and read-only admin registration.
- Aggregate measurement failures are swallowed/logged so measurement can never break an API request.

### Logging
- API request logging now records method, route template, status and duration only — no query strings, response bodies, tokens, or PII. Previously it logged full paths and response JSON.
- Login/security audit logging still records username/email, IP and user-agent where needed for account security and abuse investigation; it is **not** analytics and needs a documented retention schedule.

### Frontend
- `/privacy` now separates “Service data & creator stats (always on)” from “Optional analytics (Google Analytics 4)”.
- `/privacy` explains that new play/download records do not store raw IP/UA by default, that aggregate counters contain no identifiers, and that declining analytics does not stop service measurement.
- Banner test IDs, privacy test IDs, dialog role/aria-label, and strict opt-in GA4 behavior are unchanged.

## 3. Draft legitimate-interest assessment (LIA)

> Complete with the owner and have counsel review before relying on it in a privacy notice. Where local law requires consent for a processing activity, consent controls.

### 3.1 Purpose test
- **Purpose:** operate and secure MuseWave, provide artists/creators with trustworthy play/download/engagement statistics, and understand aggregate feature/API usage for reliability and product improvement.
- **Benefits:** listeners get a working, reliable service; artists get transparent performance insights; MuseWave can size infrastructure and prioritize features without individual tracking.
- **Necessity:** service records are required to deliver uploads, playlists, follows, playback accounting, creator stats and notifications. Aggregate route counts are a minimal way to measure usage for all visitors without identifying anyone or relying on client-side analytics.
- **Proportionality:** aggregate counters store only day + route/method + count. Raw IP/UA are omitted from Play/Download by default. Optional GA4 is not needed for these purposes and is kept on a separate consent basis.

### 3.2 Necessity & proportionality safeguards
- Data minimisation: no identifiers in aggregate counters; no raw IP/UA on new play/download rows by default.
- Purpose limitation: aggregate counters are used only for internal operational/product measurement; not for advertising, cross-site tracking, sale, or automated decisions.
- Transparency: `/privacy` describes service data, aggregate counters and optional GA4 separately.
- Control: users can withdraw optional analytics at any time; service data deletion/access processes are still to be documented (see §4).
- Security: staff-only aggregate endpoint; admin read-only; normal Django auth/permissions for service records.
- Retention: aggregate counters contain no personal data; proposed review limit is **24 months** (not yet automated — confirm with counsel/owner). Service records follow account/content lifecycle and legal obligations. Security-log retention is not yet automated.

### 3.3 Balancing test (proposed)
- **Reasonable expectations:** users expect a music service to record plays/downloads and show creator stats; they do not expect advertising or cross-site profiling (none is implemented).
- **Impact:** low for aggregate counters (no individual data); service records are inherent to the product. Anonymous listeners have no account identity; signed-in records link to the account for the service.
- **Mitigations:** default IP/UA omission, scrubbed legacy values, normalized logging, no ads/Google signals, strict GA4 opt-in.
- **Residual risk:** creator stats may reveal listening patterns to artists; search terms in GA4 remain free text; account deletion/export procedures and log retention need formalization.

### 3.4 ePrivacy / cookie analysis
- Backend service records and aggregate API counters do **not** read or write information on the user's device; they are server-side responses to requested API calls. No analytics cookie or local storage is used for them.
- `localStorage` for `mw_analytics_consent_v1` stores only the consent choice and is strictly necessary to honour it.
- GA4/GTM scripts, `_ga*` cookies and Google requests run only after explicit opt-in. Withdrawal sets the kill switch and clears `_ga*` cookies.

### 3.5 Outcome (proposed, pending review)
- Service records: **contract / legitimate interests** for operation, security and creator statistics.
- Aggregate route counters: **legitimate interests** (no personal data stored; not advertising).
- Optional GA4: **consent** everywhere.
- Owner/counsel must confirm jurisdiction-specific requirements, children/minors safeguards, retention schedule, and whether any DPIA is required.

## 4. Open legal / owner decisions

1. **Formal LIA/DPIA sign-off:** review this draft, record decision, date/version and any conditions.
2. **Children/minors:** age assurance or parental-consent approach remains undecided (applies to service data and GA4).
3. **Retention schedule & automation:** set and implement retention for service records, aggregate counters (proposed 24 months), security/auth logs, and GA4/BigQuery. No automated purge currently exists for `daily_usage_metrics` or auth logs.
4. **Deletion/access rights:** define how account/content deletion, export and backup handling work; link to analytics deletion by `user_pseudo_id` if requested.
5. **Production scrub:** run `scrub_client_metadata` after deploying the backend and confirm zero legacy IP/UA rows; keep `STORE_CLIENT_IP_UA=False` unless a documented need exists.
6. **Transparency/versioning:** publish policy version/effective date on `/privacy`; if consent receipts are added, define scope (analytics only or also service terms).
7. **Rate limiting:** the public anonymous `POST /api/tracks/<id>/play` still needs rate limiting to protect creator stats from inflation.
8. **Search terms in GA4:** decide whether to drop/hash free-text search terms (privacy residual).
9. **Transfers/processor terms:** confirm Google DPF/SCCs and BigQuery region/expiry; accept Google processor terms.
10. **Logging hygiene:** confirm `auth.log` retention and whether IP/UA can be hashed/truncated after the security window; confirm production log access controls.

## 5. Code references
- `Backend/musewave/privacy.py` — `client_request_metadata()`, `STORE_CLIENT_IP_UA` default-off.
- `Backend/musewave/models.py` — `DailyUsageMetric`.
- `Backend/musewave/usage.py` — `record_usage()`.
- `Backend/musewave/middleware.py` — `UsageMetricsMiddleware`; normalized request logging.
- `Backend/musewave/views.py` — play/download metadata, staff-only `usage_summary`.
- `Backend/musewave/management/commands/scrub_client_metadata.py` — legacy IP/UA scrub.
- `Backend/musewave/tests.py` — privacy/metadata/counter tests.
- `Frontend/client/src/pages/privacy.tsx` — user-facing split between service data and optional analytics.
