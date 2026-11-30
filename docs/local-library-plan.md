# Local Library — Implementation Plan

**Status**: Draft
**Goal**: Let users import audio files from their device into MuseWave, play them fully offline (PWA), organize them into local playlists, and optionally publish ("push") tracks and playlists to MuseWave later.

**Builds on**: `docs/offline-downloads-plan.md` (IndexedDB storage, offline playback, PWA shell) and the existing upload flow in `client/src/pages/upload.tsx`.

---

## 1. Scope

### In scope

- Import one or many local audio files (`<input type="file" multiple>` + drag/drop).
- Parse tags/cover/duration and store the audio `Blob` in IndexedDB.
- Browse, search, edit, and delete local tracks.
- Play local tracks with the existing global player (queue, next/prev, repeat, media session).
- Create local playlists, reorder, rename, delete, play all — all offline.
- Push a local track or local playlist to MuseWave when online and signed in.
- Durable publish queue: queue while offline, auto-resume when online, retry failures.
- Keep local copies after publishing so offline playback still works.

### Out of scope (for this iteration)

- Syncing edits/deletes between local copies and published tracks.
- Two-way sync (pulling cloud tracks into local library automatically).
- Folder watch / re-scanning original files (we store copies, not file handles).
- Local library appearing in Discover/Home/global search.
- Background Sync API for uploads (auth + large files make it unreliable).
- DRM-protected files.

---

## 2. Key product decisions (recommended defaults)

| Decision | Recommendation | Why |
|---|---|---|
| Where does it live? | New `/library` route, linked from Sidebar + BottomNav, cross-linked with `/downloads` | Local files are conceptually different from "saved from MuseWave" downloads and need their own playlists |
| Who can import/play? | Everyone, including signed-out users | Core offline value should not require an account |
| Who can push online? | Signed-in users only | Server playlists and track ownership require auth |
| Push granularity | Per track **and** per local playlist | Matches user mental model |
| Local playlists containing cloud tracks | Not in MVP | Server playlist API only accepts server track IDs; local tracks must be pushed first |
| Upload size limit | Reuse the existing upload limit (currently 10 MB in `upload.tsx`); confirm against backend/FileForge before shipping | Prevents a push that is guaranteed to fail |
| Publish visibility default | Explicit choice in the push dialog, default **private** | Avoid accidental public release |
| Local copies after publish | Keep by default; offer "Free up space" to remove local audio | Offline playback is the point of the feature |

If any of these are wrong, adjust before Phase 1; the architecture does not depend on them.

---

## 3. User flows

### 3.1 Import and play offline

1. User opens `/library` → taps **Import audio** (or drops files).
2. App reads tags + duration, shows an import progress list.
3. Files are written to IndexedDB (`local_tracks`).
4. User taps a track → it is added to the existing player queue and plays.
5. User goes offline / reloads / reopens the installed PWA → track still plays from the stored blob.

### 3.2 Local playlists

1. **New local playlist** → name + optional description.
2. Add local tracks from the track row menu or a multi-select action.
3. Drag to reorder (reuse patterns from `downloads.tsx`).
4. **Play all** → `playQueue(localTracks)`.
5. Works with no network.

### 3.3 Push online later

1. User taps **Push to MuseWave** on a local track or playlist.
2. If signed out → login prompt. If offline → "Queue for later" only.
3. Dialog confirms title/artist/visibility and shows file size.
4. Track is uploaded via `POST /api/tracks/create` (multipart, same contract as `upload.tsx`).
5. Playlist: all local tracks are pushed first, then `POST /api/playlists`, then `add-track` for each in order.
6. Local record stores `remoteTrackId` / `remotePlaylistId`; UI shows **Published** badge + link.
7. Failures remain queued with a **Retry** action; local playback is never blocked by publish state.

---

## 4. Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                         IndexedDB (v2)                       │
│  existing: tracks, downloads_meta                            │
│  new:      local_tracks, local_playlists, publish_jobs       │
└──────────────────────────────────────────────────────────────┘
        ▲                    ▲                     ▲
        │                    │                     │
┌───────┴────────┐  ┌────────┴─────────┐  ┌────────┴─────────┐
│ localLibrary   │  │ publishQueue     │  │ useOfflineAudio  │
│ Storage.ts     │  │ (context/hook)   │  │ (extended)       │
│ CRUD + import  │  │ retry/backoff    │  │ local → download │
└───────┬────────┘  └────────┬─────────┘  │ → network        │
        │                    │            └────────┬─────────┘
┌───────┴────────┐  ┌────────┴─────────┐           │
│ LocalLibrary   │  │ pushOnline.ts    │           │
│ Context        │  │ API orchestration│           │
└───────┬────────┘  └────────┬─────────┘           │
        │                    │                     │
┌───────┴────────────────────┴─────────────────────┴─────────┐
│ /library page, local playlist detail, action menus,        │
│ PlayerBar / PlayScreen (cover + local actions)             │
└────────────────────────────────────────────────────────────┘
```

### Why a separate store instead of reusing `tracks` (downloads)

- Downloads are "server track cached for offline"; local files have no server identity.
- Downloads page and its "Clear all" must never delete user-imported music.
- Publish state, original filename, and local playlist membership only apply to local files.
- Avoids `isTrackDownloaded` returning true for imported tracks and showing "Saved Offline" / "Remove download" in the wrong places.

---

## 5. Data model

### 5.1 IndexedDB v2 migration

In `client/src/lib/offlineStorage.ts` (or a new `localLibraryStorage.ts` sharing the same DB):

```
DB_NAME    = "museWaveOffline"
DB_VERSION = 2   // was 1

upgrade(db, oldVersion) {
  if (oldVersion < 2) {
    const tracks = db.createObjectStore("local_tracks", { keyPath: "id" })
    tracks.createIndex("by_addedAt", "addedAt")
    tracks.createIndex("by_order", "order")
    tracks.createIndex("by_publishStatus", "publish.status")

    db.createObjectStore("local_playlists", { keyPath: "id" })

    const jobs = db.createObjectStore("publish_jobs", { keyPath: "id" })
    jobs.createIndex("by_status", "status")
  }
}
```

Existing `tracks` / `downloads_meta` stores are untouched. `clearAll()` (downloads) must continue to clear only those two stores; add a separate `clearAllLocal()`.

### 5.2 `LocalTrackRecord`

| Field | Type | Notes |
|---|---|---|
| `id` | `string` | `local_<uuid>` — prefix prevents collisions with server IDs |
| `title`, `artist`, `album?`, `genre?`, `year?` | `string` | From tags, fallback to filename |
| `duration` | `number` | Seconds |
| `size` | `number` | Bytes |
| `mimeType`, `format` | `string` | e.g. `audio/mpeg`, `mp3` |
| `blob` | `Blob` | Audio data (stored copy) |
| `coverBlob` | `Blob \| null` | Embedded art, optional |
| `fileName`, `lastModified` | `string \| number` | Original file info |
| `fingerprint` | `string` | `${name}:${size}:${lastModified}` duplicate guard |
| `addedAt`, `updatedAt` | ISO string | |
| `order` | `number` | Library display order |
| `publish` | object | `{ status, remoteTrackId?, error?, attempts, lastAttemptAt? }` |

`publish.status`: `"local" | "queued" | "uploading" | "failed" | "published"`.

### 5.3 `LocalPlaylistRecord`

| Field | Type |
|---|---|
| `id` | `localpl_<uuid>` |
| `name`, `description?` | `string` |
| `trackIds` | `string[]` (local track IDs, ordered) |
| `coverBlob` | `Blob \| null` (optional custom cover) |
| `createdAt`, `updatedAt` | ISO string |
| `publish` | `{ status, remotePlaylistId?, error?, attempts, lastAttemptAt? }` |

### 5.4 `PublishJob`

| Field | Type | Notes |
|---|---|---|
| `id` | `uuid` | |
| `kind` | `"track" \| "playlist"` | |
| `localId` | `string` | Local record ID |
| `status` | `"pending" \| "running" \| "failed" \| "done"` | |
| `attempts` | `number` | |
| `nextAttemptAt` | ISO string? | Backoff |
| `lastError` | `string?` | Shown in UI |

Playlist jobs depend on their tracks: the runner resolves/pushes each track before creating the playlist.

### 5.5 Local record → player `Track` adapter

The existing player and queue expect `Track` (`shared/schema.ts`). Add a pure adapter:

```ts
function toPlayerTrack(rec: LocalTrackRecord): Track {
  return {
    id: rec.id,
    userId: "local",
    title: rec.title,
    artist: rec.artist,
    artistSlug: slugify(rec.artist),
    genre: rec.genre ?? "",
    tags: [],
    audioUrl: `local://${rec.id}`, // sentinel; never fetched
    audioFileSize: rec.size,
    audioDuration: rec.duration,
    audioFormat: rec.format,
    published: false,
    visibility: "private",
    plays: 0, likes: 0, downloads: 0, shares: 0,
    createdAt: rec.addedAt,
    updatedAt: rec.updatedAt,
  };
}
```

Add an optional `isLocal?: boolean` to `trackSchema` (default `false`) **or** rely on the `local_` prefix via `isLocalTrackId(id)`. Recommendation: add the explicit flag; it makes action menus and API guards readable. No backend change.

---

## 6. Playback integration

### 6.1 Blob resolution

Extend `useOfflineAudio` to call a unified resolver:

```ts
// local first, then downloaded server track
resolvePlayableBlob(trackId): Promise<Blob | undefined>
```

- `local_*` IDs → `local_tracks`
- everything else → existing `tracks` store
- reuse `blobUrlCache` (already keyed by track ID) so URLs stay stable across gapless transitions.
- `releaseBlobUrl(localId)` when a local track is deleted.

### 6.2 Offline queue skip

`PlayerBar.tsx` currently skips any active track that is not in `isTrackDownloaded`. Change the check to:

```ts
const playableOffline = isTrackDownloaded(id) || isLocalTrack(id);
```

Also treat "local track deleted while queued" as unavailable and skip it (same path).

### 6.3 Guards for server-only actions

For local tracks, disable/hide and guard:

- play recording (`POST /api/tracks/:id/play`) — never send `local_*` IDs
- like/unlike
- share track
- "Save Offline" / "Download File"
- add to **server** playlist
- owner management actions

Keep: play, queue, add to local playlist, edit local metadata, delete, push online.

### 6.4 Cover art

Local covers live as `coverBlob` in IndexedDB, not as a persistent URL. Add:

```ts
useTrackCover(track): string | undefined
```

Resolution order: local cover blob → downloaded `coverBlob` → `track.coverUrl`. Use it in `PlayerBar`, `PlayScreen`, queue rows, and library cards. Do not store blob URLs in `localStorage` player state (they die on reload).

### 6.5 Media Session

Use the resolved cover URL and local title/artist for `navigator.mediaSession.metadata`, matching the existing PlayerBar behavior.

---

## 7. Import pipeline

### 7.1 File selection

- Primary: `<input type="file" multiple accept="audio/*">` — works on iOS Safari.
- Also: drag/drop zone (reuse the `DropZone` pattern from `upload.tsx`).
- Optional easy win: `webkitdirectory` for folder import. Do **not** depend on `showDirectoryPicker()` (Chromium-only) for the core flow.
- Store the file **contents**, not a `FileSystemFileHandle`; handles are not reliable for offline playback across sessions.

### 7.2 Metadata extraction

Add dependency `music-metadata` (the browser wrapper `music-metadata-browser` is deprecated). Import dynamically so it is not in the main bundle:

```ts
const { parseBlob } = await import("music-metadata");
const meta = await parseBlob(file);
```

Extract:

- `common.title`, `common.artist`, `common.album`, `common.genre[0]`, `common.year`
- `format.duration` (fallback: existing `getAudioDuration(file)` helper)
- `common.picture[0]` → `coverBlob` (`new Blob([data], { type: format })`)
- fallback title/artist from `Artist - Title.mp3` filename pattern
- format from MIME type / extension

### 7.3 Import algorithm

```
for each file (sequential or max 2 concurrent):
  1. validate audio MIME/extension
  2. skip if fingerprint already exists (toast: already imported)
  3. navigator.storage.estimate() → abort with a clear message if not enough space
  4. parse metadata (failure → fallback metadata, still import)
  5. read duration if missing
  6. write LocalTrackRecord with publish.status = "local"
  7. update import progress list
```

- Request persistent storage before the first import (`navigator.storage.persist()`), in addition to the existing call in `OfflineProvider`.
- Per-file errors do not abort the batch; show a summary (`3 imported, 1 skipped, 1 failed`).
- Do not hash entire files on import (slow for large libraries). Fingerprint by name+size+lastModified; optionally compute a content hash lazily for duplicate cleanup.

### 7.4 Limits and warnings

- Warn for files above the push limit (they can still be imported and played locally).
- Warn on iOS/private browsing that storage may be evicted.
- Reject zero-byte/corrupt files with a readable error.

---

## 8. Local library UI

### 8.1 Routes

| Route | Page |
|---|---|
| `/library` | Local tracks list + local playlists section/tabs |
| `/library/playlists/:id` | Local playlist detail (or a master-detail panel on desktop) |

Add `/library` to:
- `SidebarNav.tsx` (after Downloads, icon `FolderOpen` or `HardDrive`)
- `BottomNav.tsx` (4th/5th item, icon `FolderOpen`; keep the existing 4-item limit in mind)
- Cross-link: Downloads page header gets a "Local files" link; Library page gets a "Saved downloads" link.

### 8.2 Library page

- Header: title, storage usage (reuse `getStorageInfo`), **Import audio** button.
- Tabs or sections: **Tracks** | **Playlists**.
- Track rows: cover, title, artist, duration, size, publish badge, overflow menu.
- Search/filter (title/artist/album), sort (added, title, artist, duration).
- Multi-select mode: add selected to playlist, queue selected, delete selected.
- Empty state: "Import music from this device to play it offline."
- Import drawer/progress list with per-file status.

### 8.3 Local playlist detail

- Header: cover mosaic, name, description, track count, total duration, **Play all**, **Push to MuseWave**, edit/delete.
- Track list with drag-to-reorder (reuse `downloads.tsx` drag logic), remove-from-playlist, play.
- Add tracks via a picker dialog (search local tracks; multi-select).
- Deleting a local track removes it from all local playlists (show count in the confirm dialog).

### 8.4 Action menus

- New `LocalTrackActionsMenu` (or an `isLocal` branch in `TrackActionsMenu`):
  - Play next / Add to queue
  - Add to local playlist
  - Edit details (title, artist, album, genre, cover)
  - Push to MuseWave (disabled offline; shows "Sign in to publish" when signed out)
  - Delete from device (confirm)
- Local playlist card menu: Play, Rename, Push, Delete.

---

## 9. Push-online implementation

### 9.1 Preconditions

- `isOnline === true`
- `isAuthenticated === true`
- Track size within the configured push limit
- User has an artist identity: use `user.displayName || user.username` and `user.username` as `artist_slug`; allow overriding artist name in the push dialog.

### 9.2 Push a track

Reuse the multipart contract from `upload.tsx` (`POST /api/tracks/create`):

```
user_id, title, artist, original_artist, artist_slug,
genre (JSON array), description?, tags (JSON array),
audio_file, audio_file_size, audio_duration, audio_format,
cover_file?, cover_gradient, published, visibility
```

Add `tags: ["local:<localId>"]` for traceability/debugging. On success:

```
localTrack.publish = { status: "published", remoteTrackId: res.id, attempts, ... }
```

Keep the local record and blob.

### 9.3 Push a playlist

Order matters:

1. For each local track in `trackIds`, ensure it is published (push if needed) and collect `remoteTrackId`.
2. `POST /api/playlists` with `{ name, description, public, trackIds: [] }`.
3. `POST /api/playlists/:id/add-track` for each remote track **in order**.
4. If the backend does not preserve append order, `GET /api/playlists/:id` to obtain playlist-entry IDs, then `POST /api/playlists/:id/reorder` with `[{ id, order }]`.
5. Store `remotePlaylistId` on the local playlist.

Failure handling: keep successfully added tracks; mark the job failed with the remaining count; **Retry** continues from the first unpublished/uncounted item rather than re-adding everything.

### 9.4 Durable publish queue

`client/src/lib/publishQueue.ts` + `client/src/hooks/usePublishQueue.ts` (or fold into `LocalLibraryContext`):

- Jobs stored in `publish_jobs` (survive reload).
- Runner processes **one job at a time** to avoid saturating the connection.
- Trigger conditions: app start, `online` event, user taps **Push now**, auth becomes available.
- Retry policy:
  - Network error / 5xx / 429 → exponential backoff (e.g. 5s, 15s, 60s, 5m, 15m), max 5 attempts.
  - 401 → use existing token refresh path; if refresh fails, pause and prompt sign-in.
  - 4xx validation error → mark `failed` (no auto-retry); show the server message.
- User controls: Pause/Resume, Retry, Cancel.
- Idempotency caveat: if the request succeeds but the response is lost, a retry can duplicate the track. Mitigations:
  - Mark `uploading` before the request; on startup, ambiguous `uploading` jobs are shown as "Needs verification" instead of auto-retrying.
  - Use the `local:<id>` tag to help the user/backend identify duplicates.
  - Recommended follow-up: add a `client_upload_id` field to the backend track model for true idempotency.
- Do not auto-start large uploads on a metered connection; expose a "Queue for later" choice and a settings toggle (`autoPush` default off for playlists).

### 9.5 Progress

- MVP: spinner + per-item status (the existing `apiRequestFormData` has no upload progress).
- Phase 2: add `apiUploadWithProgress` using `XMLHttpRequest.upload.onprogress`, preserving the 401-refresh behavior (or use `fetch` with a `ReadableStream` body where supported).

---

## 10. Files

### New

| File | Purpose |
|---|---|
| `client/src/lib/localLibraryStorage.ts` | IndexedDB v2 stores + CRUD for local tracks/playlists/jobs, unified blob resolver |
| `client/src/lib/audioMetadata.ts` | `music-metadata` parsing, cover extraction, duration fallback, filename parsing |
| `client/src/lib/publishQueue.ts` | Job state machine, retry/backoff, serialized runner |
| `client/src/lib/pushOnline.ts` | Track/playlist API orchestration + local→remote mapping |
| `client/src/contexts/local-library-context.tsx` | React state/actions for import, playlists, publish |
| `client/src/hooks/useTrackCover.ts` | Cover URL resolution for local/downloaded/server tracks |
| `client/src/pages/library.tsx` | Local tracks + local playlists page |
| `client/src/pages/local-playlist-detail.tsx` | Local playlist detail |
| `client/src/components/library/ImportButton.tsx` | File picker + drag/drop + progress |
| `client/src/components/library/LocalTrackRow.tsx` | Track row/card |
| `client/src/components/library/LocalPlaylistCard.tsx` | Playlist card |
| `client/src/components/library/EditLocalTrackDialog.tsx` | Metadata editing |
| `client/src/components/library/PushDialog.tsx` | Visibility + push now/queue for later |
| `client/src/components/library/LocalTrackActionsMenu.tsx` | Local-only actions |

### Edited

| File | Change |
|---|---|
| `package.json` | Add `music-metadata` |
| `shared/schema.ts` | Optional `isLocal` flag + `isLocalTrackId()` helper |
| `client/src/App.tsx` | Wrap `LocalLibraryProvider`; add `/library` routes |
| `client/src/lib/offlineStorage.ts` | DB version bump / upgrade hook; keep downloads-only clear behavior |
| `client/src/hooks/useOfflineAudio.ts` | Use unified `resolvePlayableBlob` |
| `client/src/components/PlayerBar.tsx` | Offline skip includes local; hide server-only actions for local; cover hook; play-recording guard |
| `client/src/components/PlayScreen.tsx` | Cover hook; local action guards |
| `client/src/components/playlists/TrackActionsMenu.tsx` | Branch for local tracks or defer to `LocalTrackActionsMenu` |
| `client/src/components/SidebarNav.tsx` | Library nav item + count badge |
| `client/src/components/BottomNav.tsx` | Library nav item |
| `client/src/pages/downloads.tsx` | Cross-link to Library; no behavior change to clearing |
| `client/src/lib/blobUrlCache.ts` | No logic change; used with local IDs |

### Backend (only if true idempotency is required)

- Add `client_upload_id` to the track create contract and model, unique per user. Everything else can be built client-side against the existing API.

---

## 11. Phases

### Phase 0 — Spike & decisions (0.5 day)

- Confirm push size limit with the backend/FileForge.
- Verify `music-metadata` parses the target formats in Chrome/Safari/Firefox.
- Confirm whether publishing requires an existing artist profile (the upload page creates one for anonymous users; this plan requires sign-in).
- Confirm default visibility and whether local playlists may contain cloud tracks.

### Phase 1 — Storage layer (1–1.5 days)

- Bump DB to v2; create stores/indexes; migration preserves existing downloads.
- CRUD: `addLocalTrack`, `getLocalTrack`, `getAllLocalTracks`, `updateLocalTrack`, `deleteLocalTrack`, `saveLocalPlaylist`, `getAllLocalPlaylists`, `deleteLocalPlaylist`, `reorderLocalPlaylist`.
- `resolvePlayableBlob`, `isLocalTrack`, `clearAllLocal`.
- Unit tests for CRUD + migration.

### Phase 2 — Import pipeline (1.5–2 days)

- File picker, drag/drop, folder input.
- Metadata parse + cover + duration + filename fallback.
- Duplicate fingerprint, quota check, per-file progress and error summary.
- Persist `LocalTrackRecord`.

### Phase 3 — Library UI + playback (2 days)

- `/library` page, rows/cards, search/sort, storage bar.
- `LocalLibraryProvider` in `App.tsx`.
- Unified blob resolver in `useOfflineAudio`; offline skip fix; server-action guards.
- Cover hook integrated in PlayerBar/PlayScreen.
- Edit/delete local track.

### Phase 4 — Local playlists (1.5 days)

- Create/rename/delete, add/remove tracks, drag reorder.
- Playlist detail page + Play all.
- Delete-track cleanup across playlists.

### Phase 5 — Push a single track (1.5 days)

- Push dialog (auth/online/size preconditions).
- Multipart upload reusing the upload contract.
- Publish status badges, remote ID mapping, link to the published track.
- Basic retry.

### Phase 6 — Playlist push + durable queue (2 days)

- Push tracks in order, create playlist, add tracks, verify order.
- Persistent `publish_jobs`, online/resume triggers, serialized runner, backoff, pause/resume/cancel.
- Ambiguous-upload handling ("Needs verification").
- Optional upload progress via XHR.

### Phase 7 — Hardening & polish (1.5–2 days)

- Quota/eviction messaging, iOS/private-browsing notes.
- Multi-tab consistency (optional `BroadcastChannel` refresh).
- Accessibility + `data-testid`s, empty/error states, toasts.
- Regression pass on downloads, online playback, queue, upload page.
- Cross-browser and offline PWA testing.
- Update `docs/` with an implementation progress log.

**Total estimate: ~10–12 developer days.**

---

## 12. Testing

### Automated

- Storage CRUD + v1→v2 migration (downloads survive; local stores created).
- Import metadata fallbacks (tags present / absent / corrupt).
- Publish queue state machine with mocked API: success, 5xx retry, 4xx stop, 401 refresh, ambiguous upload.
- Playlist push ordering and partial-failure resume.
- `toPlayerTrack` adapter shape.
- `resolvePlayableBlob` priority (local → download → undefined).

### Manual / device

- Import MP3 (ID3), M4A/AAC, FLAC, OGG, WAV; files without tags; duplicate file.
- Import 50+ files; watch memory and quota behavior.
- Go offline after import, reload the PWA, play, create a playlist, reorder, delete.
- Queue push offline → reconnect → verify auto-push and retry.
- Push a track, push a playlist, verify order on `/playlists/:id`.
- Token expiry mid-upload; network drop mid-upload.
- Verify "Clear all downloads" does **not** delete local files.
- iOS Safari installed PWA; Android Chrome; desktop Chrome/Edge/Firefox.
- Regression: online streaming, downloads page, PlayerBar next/prev/repeat, gapless transition.

---

## 13. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Browser evicts IndexedDB (iOS especially) | `navigator.storage.persist()`, storage usage UI, warn users, recommend installing the PWA |
| Quota exhaustion during import | Pre-check per file, abort cleanly, show "free space" guidance |
| Large library performance | Metadata-only list queries (strip blobs), pagination/virtualization if needed, lazy cover URL creation |
| Duplicate uploads after ambiguous failure | Don't auto-retry ambiguous jobs; `local:<id>` tag; recommend backend `client_upload_id` |
| Local IDs leaking to server APIs | Central `isLocalTrackId` guards in play/like/share/download/playlist actions |
| Blob URL leaks | Reuse `blobUrlCache`; release on delete/clear; never persist URLs |
| Playlist order not preserved by backend | Add sequentially, then fetch + reorder if needed |
| Upload limit mismatch | Confirm limit in Phase 0; disable push with a clear message above it |
| Feature sprawl | Keep local playlists local-only; cloud↔local sync is a later feature |

---

## 14. Open questions

1. Should local playlists be allowed to contain cloud tracks in the first release? (Recommended: no.)
2. Is sign-in required to push, or should anonymous artist-profile creation from `upload.tsx` be reused? (Recommended: sign-in.)
3. What is the real maximum upload size the backend/FileForge accepts? The UI currently caps at 10 MB.
4. Default publish visibility: private (recommended) or public?
5. Do we need a "free up space after publish" action in the first release?
6. Should the Library be a separate nav item or a tab inside Downloads? (Recommended: separate `/library`.)
