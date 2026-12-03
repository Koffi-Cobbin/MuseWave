# Local Library — Implementation Progress

**Plan**: [`docs/local-library-plan.md`](./local-library-plan.md)
**Remaining gaps**: [`docs/local-library-gaps.md`](./local-library-gaps.md)
**Updated**: 2026-12-02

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

---

## Phase 3 — Library UI + playback ✅

**Goal**: Ship the `/library` experience, make imported tracks play through the existing queue/player, and prevent local IDs from reaching server-only APIs.

### Deliverables

| File | Action |
|---|---|
| `client/src/pages/library.tsx` | **Created** — `/library` tabs, import zone, storage bar, search/sort, track rows, read-only playlist cards |
| `client/src/contexts/local-library-context.tsx` | **Created** — app-wide tracks/playlists/storage/import state plus edit/delete/reorder actions |
| `client/src/lib/localTrackAdapter.ts` | **Created** — `toPlayerTrack` + display-only artist slug helper |
| `client/src/lib/localTrackAdapter.test.ts` | **Created** — adapter shape/defaults and slug tests (4 tests) |
| `client/src/hooks/useTrackCover.ts` | **Created** — local cover → downloaded cover → network `coverUrl` |
| `client/src/components/library/LocalTrackRow.tsx` | **Created** — cover, metadata, duration/size, active indicator, actions |
| `client/src/components/library/LocalTrackActionsMenu.tsx` | **Created** — play next, queue, edit, delete |
| `client/src/components/library/EditLocalTrackDialog.tsx` | **Created** — title/artist/album/genre/year editing |
| `client/src/components/PlayerBar.tsx` | **Edited** — local-aware offline skip, resolved cover, Media Session cover, action guards, local playback URL |
| `client/src/components/PlayScreen.tsx` | **Edited** — resolved cover, local artist/action guards, local-only info panel |
| `client/src/components/QueueSheet.tsx` | **Edited** — per-row resolved covers |
| `client/src/components/playlists/TrackActionsMenu.tsx` | **Edited** — local branch hides server actions; handlers defensive |
| `client/src/hooks/useOfflineAudio.ts` | **Edited** — resolves local imports and downloads through `resolvePlayableBlob` |
| `client/src/hooks/useMediaSession.ts` | **Edited** — accepts the resolved cover URL, including blob URLs |
| `client/src/App.tsx` | **Edited** — `LocalLibraryProvider` + `/library` route |
| `client/src/components/SidebarNav.tsx` / `BottomNav.tsx` | **Edited** — Library navigation entries |
| `client/src/pages/downloads.tsx` | **Edited** — Local Library cross-link |
| `client/src/lib/utils.ts` | **Edited** — `formatBytes` |
| `shared/schema.ts` | **Edited** — optional `Track.isLocal` flag |

### Behavior

1. `/library` lists imported tracks with cover, title, artist, album, duration, and file size.
2. Search covers title/artist/album/genre; sorting supports custom order, title, artist, recent, and duration.
3. Import progress is owned by `LocalLibraryProvider`, so it survives route changes.
4. Tracks play through the existing queue, next/prev, repeat, gapless preload, and Media Session paths.
5. Editing updates IndexedDB and the list; deleting removes the track, its playlist references, and its cached blob URL.
6. Local tracks show only local-safe actions. Like, share, downloads, artist pages, play recording, and server playlist actions are hidden or guarded.
7. Local playlists are visible read-only with Play; full CRUD remains Phase 4.

### Key decisions

- **Local tracks are adapted once** through `toPlayerTrack`; the player still receives the shared `Track` shape.
- **`isLocal` is explicit** on `Track`, while the `local_` prefix remains the synchronous API guard.
- **Playback waits for the blob for local tracks.** Strategies must never receive the `local://<id>` sentinel because it is not fetchable; `PlayerBar` passes the resolved blob URL when starting a local track.
- **Covers use blob URLs only in memory.** `useTrackCover` revokes them on unmount and never writes them to `localStorage`.
- **Server-only actions are hidden, not merely disabled**, so local tracks cannot accidentally trigger API calls with `local_*` IDs.
- **Deleting a local track releases its cached audio URL** so source changes cannot keep a revoked blob alive.

### Verification

```
npm test        → 40 passed (17 storage + 19 import/metadata + 4 adapter)
npm run check   → no errors in new/changed files
npm run build   → client + server build succeeded
```

`npm run check` still reports only the pre-existing errors in `artist.tsx`, `dashboard.tsx`, and `verify-email.tsx`.

### Manual smoke checks to repeat

- Import one tagged MP3 and one untagged file; confirm cover fallback and filename metadata.
- Play a local track online, then go offline and confirm playback, next/prev, and queue behavior.
- Reload with a local track active; confirm the blob path resolves and media controls still work.
- Edit an active local track and confirm the library row updates.
- Delete an active local track and confirm the player skips to the next playable item.
- Confirm the Downloads page "Clear all" does not remove local imports.

### Notes for next phases

- Phase 4 can build local playlist CRUD on top of `getAllLocalPlaylists` + the existing storage helpers.
- The `LocalLibraryProvider` already owns `playlists` and `reorderTracks`, so playlist UI can reuse its refresh cycle.
- Phase 5 should add a push dialog and use `updateLocalTrackPublish` after a successful upload.

---

## Phase 4 — Local playlists ✅

**Goal**: Make local playlists fully usable on-device: create/edit/delete, add/remove tracks, drag reorder, a detail page, and Play all.

### Deliverables

| File | Action |
|---|---|
| `client/src/contexts/local-library-context.tsx` | **Edited** — playlist actions (`createPlaylist`, `updatePlaylist`, `deletePlaylist`, add/remove/reorder tracks) and silent post-load refreshes |
| `client/src/pages/library.tsx` | **Edited** — playlist tab now creates/plays/edits real playlists; `?tab=playlists` deep-link support |
| `client/src/pages/local-playlist-detail.tsx` | **Created** — `/library/playlists/:id` header, Play all, add/edit/delete, track rows, drag/touch reorder, remove confirmation |
| `client/src/components/library/LocalPlaylistCard.tsx` | **Created** — playlist grid card with Play, Open, edit, and delete menu actions |
| `client/src/components/library/LocalPlaylistDialog.tsx` | **Created** — shared create/rename dialog for name + description |
| `client/src/components/library/DeleteLocalPlaylistDialog.tsx` | **Created** — delete confirmation that keeps imported tracks intact |
| `client/src/components/library/AddLocalTracksDialog.tsx` | **Created** — searchable multi-select picker for tracks not already in the playlist |
| `client/src/App.tsx` | **Edited** — `/library/playlists/:id` route |

### Behavior

1. `/library?tab=playlists` lists local playlists with track count, duration, description, Play, and Open.
2. Creating a playlist navigates to its detail page so imported tracks can be added immediately.
3. The detail page supports Play all, per-track play, add tracks, edit metadata, delete the playlist, and remove tracks from the playlist.
4. Drag-and-drop reorder works with mouse/desktop drag events and a touch drag handle; the order is persisted optimistically and rolled back on failure.
5. Removing a track from a playlist keeps the file in the library. Deleting a track globally still cleans every playlist reference via `deleteLocalTrack`.
6. Deleting a playlist removes only the playlist record and its pending playlist publish jobs; its audio tracks remain.
7. Local playlist IDs stay `localpl_*`, and no server playlist endpoint is called.

### Key decisions

- **Playlist dialogs are local-only components**, separate from the server playlist modals, so local IDs can never fall into authenticated API paths.
- **The detail page derives its rows from context state**, so a global track edit/delete or playlist refresh is reflected without local caches.
- **Reorder is optimistic** (`optimisticIds`) and only clears after the IndexedDB write + provider refresh complete; failed writes restore the previous order.
- **The picker hides existing members** instead of letting users add duplicates; storage still deduplicates defensively.
- **Follow-up refreshes are silent** (`hasLoadedRef`) so edits, adds, removes, and reorders do not flash a full-page loading state.
- **Card dialogs are self-contained**, keeping `/library` layout code small while the detail page reuses the same dialog components.

### Verification

```
npm test        → 40 passed (storage playlist CRUD/dedupe/reorder/remove/delete included)
npm run check   → no errors in new/changed files
npm run build   → client + server build succeeded
```

`npm run check` still reports only the pre-existing errors in `artist.tsx`, `dashboard.tsx`, and `verify-email.tsx`.

### Player-bar clearance

The desktop player bar publishes its measured height as `--player-bar-height`. The local library, local playlist detail, and downloads pages use `calc(var(--player-bar-height) + 4rem)` for desktop bottom padding, so the final row clears the bar even when the offline banner increases its height. The mobile bottom nav similarly publishes its real height (minus safe-area padding) as `--bottom-nav-h`; the mobile player bar and minimized pill use it so they sit directly above the nav on small screens instead of under it. The service worker cache was bumped to `musewave-v4` to purge stale app-shell CSS after UI changes.

### Manual smoke checks

- Create a playlist, add several tracks, reorder them by drag, reload, and confirm the order persists.
- Play all from the card and from the detail page; confirm next/prev continues through the playlist queue.
- Remove a track from a playlist and confirm the file remains in `/library`.
- Delete a track from the library while its playlist detail is open; confirm the row and playlist count update.
- Delete a playlist; confirm its tracks remain and the app returns to the playlists tab.
- Open `/library/playlists/<deleted-id>` directly; confirm the not-found state.

---

## Phase 5 — Push one track online ✅

**Goal**: Let a signed-in user publish one imported track to MuseWave while keeping the local copy for offline playback.

### Deliverables

| File | Action |
|---|---|
| `client/src/lib/pushOnline.ts` | **Created** — pure FormData builder, push guards, publish-state transitions, duplicate-push guard |
| `client/src/lib/coverGradient.ts` | **Created** — shared deterministic fallback gradient for upload + push |
| `client/src/components/library/PushDialog.tsx` | **Created** — artist override, private/public visibility, guards, loading/error/success states |
| `client/src/components/library/LocalTrackActionsMenu.tsx` | **Edited** — “Push to MuseWave” action with signed-out/offline/size/published reasons |
| `client/src/components/library/LocalTrackRow.tsx` | **Edited** — publish-status badge (queued/publishing/failed/published) |
| `client/src/pages/upload.tsx` | **Edited** — reuses the shared `gradientFromTitle` helper |
| `client/src/lib/pushOnline.test.ts` | **Created** — 10 tests for payload, guards, success, failure, duplicates, missing cover, local tag, and blob retention |

### Behavior

1. Signed-in users can push one local track from the track action menu. The dialog defaults visibility to **private**.
2. The push reuses `POST /api/tracks/create` with the existing multipart contract: `user_id`, artist/slug, genre/tags, audio fields, optional cover, gradient, `published=true`, and `visibility`.
3. The payload always includes `tags: ["local:<localId>", ...]` so the online copy is traceable back to its local source.
4. Publish state moves `local → uploading → published` with `remoteTrackId`, or `uploading → failed` with the error. The local audio blob is never deleted.
5. Already-published tracks return their existing remote ID instead of creating a duplicate.
6. Push is blocked with an explanatory label when signed out, offline, over the 10 MB upload limit, already publishing, or already published.
7. A compact badge in the library row reflects queued/publishing/failed/published state; the dialog links to **My Tracks** after success.

### Key decisions

- **Push is online-only in Phase 5.** The durable queue and playlist push stay in Phase 6.
- **The local copy is the source of truth for playback.** Publishing only updates `publish` metadata; it never moves or deletes the blob.
- **The shared gradient helper prevents visual drift** between the upload page and pushed local tracks.
- **Artist slug is derived from the pushed artist name**, matching the existing upload flow, so the online artist page URL is consistent.
- **The menu explains why push is unavailable** instead of silently disabling the action.

### Verification

```
npm test        → 50 passed (10 new push tests)
npm run check   → only the 7 pre-existing errors in artist.tsx, dashboard.tsx, verify-email.tsx
npm run build   → client + server build succeeded
```

### Manual smoke checks

- Sign out, open a local track menu, and confirm it reads “Sign in to publish”.
- Go offline and confirm the action is disabled with “Connect to publish”.
- Push a track with embedded art and one without art; confirm both appear in My Tracks and the local row shows Published.
- Reload and confirm the local track still plays offline and the Published badge persists.
- Simulate a failed upload and confirm the row shows Failed with the error available on hover.

### Notes for next phases

- Phase 6 should use the existing `publish_jobs` queue for durable single-track and playlist pushes, including retry/backoff and partial-failure resume.
- Playlist push must preserve `trackIds` order and update playlist publish state.
- Phase 7 should add keyboard-accessible reorder controls and multi-tab refresh for local playlists.

---

## Phase 6 — Playlist push + durable queue ✅

**Goal**: Publish local playlists in order and make every push durable across reloads, offline periods, and transient failures.

### Deliverables

| File | Action |
|---|---|
| `client/src/lib/offlineDb.ts` | **Edited** — `PublishJobOptions` and optional job options |
| `client/src/lib/localLibraryStorage.ts` | **Edited** — queue options, active-job dedupe, failed-job re-arm |
| `client/src/lib/pushOnline.ts` | **Edited** — playlist push, track preflight, remote-playlist resume, 10 MB guard in the push path |
| `client/src/lib/publishQueue.ts` | **Created** — serialized runner, retry/backoff, error classification, stale-job recovery |
| `client/src/lib/publishQueue.test.ts` | **Created** — runner, retry, permanent/auth failures, max attempts, stale recovery |
| `client/src/lib/pushOnline.test.ts` | **Edited** — playlist order, resume, preflight, oversized, already-published tests |
| `client/src/contexts/local-library-context.tsx` | **Edited** — queue state/actions, startup/online/auth triggers, retry timer, pause/resume |
| `client/src/components/library/PushDialog.tsx` | **Edited** — “Queue for later” and offline queueing |
| `client/src/components/library/PushPlaylistDialog.tsx` | **Created** — playlist push/queue dialog with visibility and preflight |
| `client/src/components/library/PublishQueuePanel.tsx` | **Created** — queue status, pause/resume, retry, cancel |
| `client/src/components/library/LocalPlaylistCard.tsx` | **Edited** — playlist push action and publish badge |
| `client/src/pages/local-playlist-detail.tsx` | **Edited** — playlist push action |
| `client/src/pages/library.tsx` | **Edited** — mounts the publish queue panel |

### Behavior

1. Push jobs are stored in `publish_jobs` and survive reloads. The runner processes **one job at a time**.
2. Queue triggers: app startup, `online`, authentication becoming available, and explicit push/queue actions.
3. Retry delays are `5s → 15s → 60s → 5m → 15m`, with a maximum of 5 attempts. `401` stops for sign-in, other `4xx` failures are permanent, and network/`5xx`/`429` failures retry.
4. Failed jobs expose **Retry** and **Cancel**. Pausing the queue is persisted under `museWavePublishQueuePaused`; resume restarts the runner.
5. Interrupted `running` jobs become **Needs verification** instead of silently retrying an upload that may already have completed.
6. Playlist push publishes tracks in `trackIds` order first, creates the remote playlist, then adds any missing tracks in order. `remotePlaylistId` is saved immediately after creation so retries resume rather than duplicate.
7. Already-published tracks reuse their `remoteTrackId`; already-added remote playlist tracks are skipped on retry.
8. Queueing is allowed offline; **Push now** still requires a connection. The local playlist, tracks, and audio blobs are never removed by publishing.

### Key decisions

- **Playlist creation happens after track preflight and track publishing.** A missing or oversized track fails before a remote playlist is created.
- **The remote playlist ID is the resume token.** It is written as soon as creation succeeds.
- **The queue runner is framework-free.** React only supplies auth/online state and triggers; retry logic is testable in isolation.
- **Add-track order is trusted in Phase 6.** The backend appends in request order; an explicit reorder verification call is left for hardening if real-world order differs.
- **A failed job is re-armed instead of duplicated** when the same item is queued again.

### Verification

```
npm test        → 65 passed (15 new Phase 6 queue/playlist tests)
npm run check   → only the 7 pre-existing errors in artist.tsx, dashboard.tsx, verify-email.tsx
npm run build   → client + server build succeeded
```

### Manual smoke checks

- Queue a track while offline, reconnect, and confirm the queue panel processes it and the row becomes Published.
- Queue a playlist while offline; reconnect and confirm tracks publish first, then the playlist appears in `/playlists/:id`.
- Pause the queue, queue another item, and confirm it waits; resume and confirm it processes.
- Cancel a pending job and confirm the item returns to Local without losing its local files.
- Reload with a pending job and confirm the queue resumes.
- Force a failed push (for example, go offline mid-request) and confirm Retry is available.
- Confirm the local track/playlist still plays offline after publishing.

### Notes for next phases

- Phase 7 should add keyboard-accessible reorder controls, multi-tab refresh/queue coordination, and a regression pass over downloads, online playback, the player queue, and the upload page.
- Consider `BroadcastChannel` for local library and publish-job changes across tabs.
- Add quota/eviction messaging and iOS private-browsing guidance.

---

## Phase 7 — Hardening ✅

**Goal**: Close the accessibility and multi-tab gaps left by the local-library phases without changing the local-only data model.

### Deliverables

| File | Action |
|---|---|
| `client/src/pages/local-playlist-detail.tsx` | **Edited** — the drag handle is now a focusable button; `ArrowUp` / `ArrowDown` reorder the focused row through the same persistence path as drag/drop |
| `client/src/lib/localLibrarySync.ts` | **Created** — lazy `BroadcastChannel` helper with unsupported-browser fallback |
| `client/src/contexts/local-library-context.tsx` | **Edited** — broadcasts successful refreshes, subscribes to remote changes, refreshes on tab visibility, and recovers interrupted queue jobs |
| `client/src/lib/publishQueue.ts` | **Edited** — stale-running threshold, running heartbeat, and safer cleanup after a successful push |
| `client/src/lib/publishQueue.test.ts` | **Edited** — recent-running jobs are left alone; only stale running jobs become verification failures |

### Behavior

1. **Keyboard reorder**: tab to a track’s drag handle and press `ArrowUp` or `ArrowDown`. The row moves immediately, persists through the existing `reorderPlaylistTracks` path, and keeps the same toast/error behavior as drag/drop. The handle exposes `aria-keyshortcuts` and a descriptive label.
2. **Cross-tab refresh**: local-library mutations broadcast a lightweight `museWaveLocalLibrary` message after the refreshed state is written. Other tabs re-read tracks, playlists, storage usage, and publish jobs without rebroadcasting, so there is no message loop.
3. **Return-to-tab refresh**: switching back to a tab refreshes local state and checks for publish work. This covers changes made while the tab was backgrounded and browsers that do not deliver `BroadcastChannel` messages consistently.
4. **Interrupted queue recovery**: a `running` job is only treated as interrupted when its `updatedAt` is older than 30 seconds. The runner refreshes `updatedAt` every 10 seconds while a push is active, so a slow upload in another tab is not falsely marked failed. A delayed recovery pass runs after 31 seconds, and visibility changes also trigger recovery.
5. **Queue cleanup**: deleting a completed job is best-effort; a cleanup failure no longer turns a successful publish into a retry.

### Key decisions

- **Keyboard reorder reuses `performReorder`.** Drag/drop, touch, and arrow keys all update the same optimistic state and persist through one code path.
- **BroadcastChannel is notification-only.** It tells other tabs to re-read IndexedDB; it does not carry data or trigger their queue runner, avoiding duplicate publishes.
- **The queue heartbeat is the cross-tab liveness signal.** No new schema or lock table is required.
- **Running jobs still cannot be cancelled from the panel.** If a job is genuinely stuck, the stale-recovery pass converts it to a retryable failure first, which avoids racing an in-flight upload.

### Verification

```
npm test        → 66 passed (stale/recent running-job coverage added)
npm run check   → only the 7 pre-existing errors in artist.tsx, dashboard.tsx, verify-email.tsx
npm run build   → client + server build succeeded
```

### Manual smoke checks

- Focus a playlist drag handle, press `ArrowUp` / `ArrowDown`, reload, and confirm the new order persists.
- Open the library in two tabs, add/remove a track or playlist in one tab, and confirm the other tab updates without a manual reload.
- Start a track push, open a second library tab, and confirm the job is not marked failed while the first tab is still uploading.
- Close the uploading tab mid-push, wait for the stale window, and confirm the job becomes **Needs verification** with Retry/Cancel available.
- Regression pass: local import, local playback, downloads, online playback, player queue, local playlist play-all, and the upload page still behave as before.

### Notes for future hardening

- Add explicit quota/eviction messaging and iOS private-browsing guidance.
- Consider a cross-tab queue lock (`navigator.locks`) if duplicate processing becomes observable.
- Verify server playlist ordering after a large playlist push and add an explicit reorder call if the backend does not preserve add order.
