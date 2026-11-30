# Local Library — Implementation Progress

**Plan**: [`docs/local-library-plan.md`](./local-library-plan.md)
**Updated**: 2026-11-30

---

## Phase 1 — Storage layer ✅

**Goal**: IndexedDB v2 schema, local track/playlist CRUD, publish-job storage, unified playback blob resolution, and tests.

### Deliverables

| File | Action |
|---|---|
| `client/src/lib/offlineDb.ts` | **Created** — shared DB connection, schema v2, upgrade path, record types |
| `client/src/lib/localLibraryStorage.ts` | **Created** — local tracks, playlists, publish jobs, `resolvePlayableBlob` |
| `client/src/lib/offlineStorage.ts` | **Edited** — now uses the shared `offlineDb` connection; `clearAll` stays downloads-only |
| `client/src/lib/localLibraryStorage.test.ts` | **Created** — 17 tests (CRUD, migration, isolation, playback resolution) |
| `vitest.config.ts` | **Created** — Vitest + `@` / `@shared` aliases |
| `package.json` | Added `test` / `test:watch` scripts and `vitest`, `fake-indexeddb` dev deps |

### Schema (`museWaveOffline`, v2)

| Store | Key | Purpose |
|---|---|---|
| `tracks` | `id` | Existing: downloaded server tracks |
| `downloads_meta` | `trackId` | Existing: download progress/status |
| `local_tracks` | `id` | Imported audio blob + metadata + publish state |
| `local_playlists` | `id` | Local playlists (`trackIds` ordered) |
| `publish_jobs` | `id` | Durable queue entries for Phase 6 |

Indexes:
- `local_tracks`: `by_addedAt`, `by_order`, `by_fingerprint`, `by_publishStatus`
- `local_playlists`: `by_updatedAt`
- `publish_jobs`: `by_status`

### Exported API

**Tracks**
- `addLocalTrack`, `getLocalTrack`, `getLocalTrackMeta`, `getAllLocalTracks`
- `getLocalTrackBlob`, `getLocalTrackCover`, `getLocalTrackByFingerprint`
- `updateLocalTrack`, `updateLocalTrackPublish`, `reorderLocalTracks`
- `deleteLocalTrack` (also removes playlist references and publish jobs)
- `clearAllLocal` (never touches downloads)

**Playlists**
- `createLocalPlaylist`, `saveLocalPlaylist`, `getLocalPlaylist`, `getAllLocalPlaylists`
- `updateLocalPlaylist`, `updateLocalPlaylistPublish`, `deleteLocalPlaylist`
- `reorderLocalPlaylist`, `addTracksToLocalPlaylist`, `removeTrackFromLocalPlaylist`

**Publish jobs**
- `createPublishJob`, `getPublishJob`, `getPublishJobs`, `getPublishJobsForLocal`
- `updatePublishJob`, `deletePublishJob`, `clearPublishJobs`

**Playback / IDs**
- `resolvePlayableBlob` — local import → downloaded track → `undefined`
- `isLocalTrackId` / `isLocalTrack` — `local_` prefix helpers

### Key decisions

- **One shared DB connection** (`offlineDb.ts`) so both storage modules never open `museWaveOffline` at different versions (avoids `VersionError`).
- **Local files are a separate store** from downloads; `clearAll()` still clears only `tracks` + `downloads_meta`.
- **Audio blobs are stripped from list queries** (`LocalTrackMeta`) but cover blobs are retained, matching the downloads page pattern.
- **IDs are prefixed** (`local_`, `localpl_`, `job_`) so server-only API calls can be guarded synchronously.
- **Delete is referentially clean**: deleting a local track removes it from local playlists and cancels its publish jobs.

### Verification

```
npm test        → 17 passed
npm run check   → no errors in new/changed files
```

`npm run check` still reports pre-existing errors in `artist.tsx`, `dashboard.tsx`, and `verify-email.tsx` that are unrelated to this phase.

### Notes for next phases

- Phase 2 should use `getLocalTrackByFingerprint` before writing an import.
- Phase 3 should replace `getTrackBlob` in `useOfflineAudio` with `resolvePlayableBlob`.
- Phase 6 can build the queue runner directly on `publish_jobs`.
