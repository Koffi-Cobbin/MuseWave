# Local Library — Remaining Gaps

**Plan**: [`docs/local-library-plan.md`](./local-library-plan.md)
**Progress**: [`docs/local-library-progress.md`](./local-library-progress.md)
**Status**: Tracking
**Updated**: 2026-12-03

> MVP scope (Phases 1–7) is shipped. This file tracks the plan items and open
> questions that were intentionally deferred, so they are not lost or
> re-litigated later.

---

## 1. How to read this file

- **Gaps** are work that the plan calls for but the MVP did not ship, or that
  must be verified before the feature can be called fully complete.
- Each gap has an **acceptance criteria** so "done" is unambiguous.
- Priorities: **High** = affects correctness or a user-facing promise;
  **Medium** = polish / quality-of-life; **Low** = conditional or optional.
- When a gap is closed, move it to the **Closed** section at the bottom with
  the closing commit/PR and date.

---

## 2. Gap tracker

| ID | Gap | Why it matters | Source | Acceptance criteria | Priority |
|---|---|---|---|---|---|
| **G1** | Quota/eviction messaging and iOS private-browsing guidance | Imports can fail or be evicted with no explanation; users may lose music silently | Plan §7.4, §11 Phase 7, §13 | Import/library surfaces a clear message when storage is near quota or persistence is denied; iOS/private-browsing guidance is shown before first import; docs updated | High |
| **G2** | "Free up space after publish" action | Plan recommends keeping local copies but offering a way to reclaim space once a track is safely online | Plan §2, §14 Q5 | Published local track has a "Free up space" action; confirm dialog shows reclaimed bytes; local audio blob is deleted while publish metadata/remote link is kept; playback falls back to the remote stream | Medium |
| **G3** | Verify server playlist ordering after a large push | Plan says to fetch and reorder if the backend does not preserve add order; Phase 6 currently trusts append order | Plan §9.3 step 4, §11 Phase 6; progress "Notes for future hardening" | Push a large playlist, `GET /api/playlists/:id`, confirm order matches local order; if not, call `POST /api/playlists/:id/reorder` with entry IDs; add an automated or documented verification step | High |
| **G4** | Cross-tab publish-queue lock | `BroadcastChannel` is notification-only; two tabs could process queue jobs concurrently | Plan §13; progress "Notes for future hardening" | Queue runner acquires a `navigator.locks` lock (with graceful fallback) so only one tab processes jobs; duplicate processing is not observable in a two-tab test | Low |
| **G5** | Confirm the real backend upload size limit | Push guards and import warnings assume the 10 MB UI cap; the plan explicitly leaves the real limit unconfirmed | Plan §2, §9.1, §11 Phase 0, §14 Q3 | Real limit confirmed against the Django/FileForge backend; `pushOnline` guard and import warning use the confirmed value instead of a hardcoded 10 MB | High |
| **G6** | Record the manual/device test matrix | Plan §12 lists device/browser scenarios that were never recorded as pass/fail | Plan §12 | A results table exists for iOS PWA, Android Chrome, desktop Chrome/Edge/Firefox, 50+ file import, offline reload/play, token expiry mid-upload, and "Clear all downloads" isolation | Medium |

---

## 3. Resolved plan open questions (no action)

These §14 items were settled during implementation. Recorded here so they are
not reopened by mistake.

| Plan question | Resolution | Where |
|---|---|---|
| Q1 — Cloud tracks in local playlists? | No. Local playlists are local-only; local tracks must be pushed first. | Phase 4 |
| Q2 — Sign-in required to push? | Yes. Push is signed-in only. | Phase 5 |
| Q3 — Real maximum upload size? | **Still open** — see **G5**. | Phase 0 gap |
| Q4 — Default publish visibility? | Private. | Phase 5 |
| Q5 — "Free up space after publish" in first release? | **Not shipped** — see **G2**. | Deferred |
| Q6 — Library nav placement? | Separate `/library` route in Sidebar + BottomNav. | Phase 3 |

---

## 4. References

- [`docs/local-library-plan.md`](./local-library-plan.md) — §13 risks, §14 open questions
- [`docs/local-library-progress.md`](./local-library-progress.md) — "Notes for future hardening"
- [`docs/BACKEND_API_DOCUMENTATION.md`](./BACKEND_API_DOCUMENTATION.md) — upload limits, playlist ordering, visibility defaults
- [`docs/offline-downloads-plan.md`](./offline-downloads-plan.md) — storage/PWA foundation

---

## 5. Closed

_None yet._
