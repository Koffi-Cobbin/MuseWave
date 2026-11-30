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

---

## Phase 2 — Import pipeline ✅

**Goal**: Turn user-selected audio files into persisted `LocalTrackRecord`s with metadata, cover art, duration, duplicate/quota checks, and per-file progress.

### Deliverables

| File | Action |
|---|---|
| `client/src/lib/audioMetadata.ts` | **Created** — supported formats, `music-metadata` tag parsing, cover extraction, duration fallback, filename parsing |
| `client/src/lib/localImport.ts` | **Created** — batch orchestration, fingerprint duplicate guard, quota reservation, progress + summary |
| `client/src/hooks/useLocalImport.ts` | **Created** — React state wrapper (`items`, `summary`, `isImporting`, `progressPercent`, cancel/reset) |
| `client/src/components/library/ImportButton.tsx` | **Created** — file picker + folder picker using `AUDIO_ACCEPT_ATTRIBUTE` |
| `client/src/components/library/ImportDropZone.tsx` | **Created** — drag/drop target with drag-depth handling |
| `client/src/components/library/ImportProgressList.tsx` | **Created** — per-file status, progress bar, skipped/failed details |
| `client/src/lib/audioMetadata.test.ts` | **Created** — 11 tests for filename fallback, validation, tags, cover, duration |
| `client/src/lib/localImport.test.ts` | **Created** — 8 tests for batch import, duplicates, quota, failures, cancellation |
| `package.json` / `package-lock.json` | Added `music-metadata` |
| `vitest.config.ts` | Test files run sequentially (`fileParallelism: false`) so fake-indexeddb resets cannot race |

### Import behavior

1. Validate non-empty file + supported extension (MP3, M4A, MP4, AAC, FLAC, OGG, OGA, Opus, WAV, WebM).
2. Skip duplicates using `${name}:${size}:${lastModified}` against the `by_fingerprint` index.
3. Reserve bytes against `navigator.storage.estimate()` for the whole batch.
4. Parse tags, cover art, and duration; fall back to filename metadata and the audio-element duration if tags fail.
5. Persist the file blob + metadata with `addLocalTrack` and emit `queued → parsing → saving → imported`.
6. Return a summary with `imported`, `skipped`, `failed`, and `cancelled` entries.

### Key decisions

- **Sequential imports** keep progress predictable and make quota reservation accurate; a future phase can parallelize with a worker if needed.
- **Tag failures never block an import** — filename metadata and duration 0 are acceptable; the track remains playable if the browser can decode it.
- **Cheap fingerprints, not full hashes**, keep large-batch imports fast; duplicates are caught on the same file name/size/mtime.
- **The pipeline is framework-free** (`importLocalFiles`) and injectable (`parseFile`, `addTrack`, `findByFingerprint`, `getStorage`) for tests and future workers.
- **UI pieces are composable** (`ImportButton`, `ImportDropZone`, `ImportProgressList`) so Phase 3 can arrange them on `/library` without reworking import logic.
- Fixed `reorderLocalTracks` to re-index every track, preventing duplicate `order` values when only a subset is moved.

### Verification

```
npm test        → 36 passed (17 storage + 19 import/metadata)
npm run check   → no errors in new/changed files
```

`npm run check` still reports only the pre-existing errors in `artist.tsx`, `dashboard.tsx`, and `verify-email.tsx`.

### Notes for next phases

- Phase 3 should render `ImportButton` + `ImportDropZone` inside the `/library` page and use `ImportProgressList` with `useLocalImport`.
- `useLocalImport`'s `onComplete` callback can refresh the library list after a batch.
- The import pipeline stores the original `File` as the blob; playback must go through `resolvePlayableBlob` (Phase 3).
