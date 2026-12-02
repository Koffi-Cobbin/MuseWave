/**
 * Local Library Storage — IndexedDB CRUD for user-imported audio files,
 * local playlists, and durable publish jobs.
 *
 * Shares the `museWaveOffline` database with `offlineStorage.ts` (see
 * `offlineDb.ts`). Local tracks are deliberately kept in a separate store
 * from downloaded server tracks so that "clear all downloads" never deletes
 * a user's imported music.
 *
 * IDs:
 *   local track    → `local_<uuid>`
 *   local playlist → `localpl_<uuid>`
 *   publish job    → `job_<uuid>`
 */

import {
  getDb,
  type LocalPlaylistRecord,
  type LocalTrackMeta,
  type LocalTrackRecord,
  type PublishJob,
  type PublishJobOptions,
  type PublishJobStatus,
  type PublishState,
} from "./offlineDb";

// ─── Constants / ID helpers ─────────────────────────────────────────────────

export const LOCAL_TRACK_ID_PREFIX = "local_";
export const LOCAL_PLAYLIST_ID_PREFIX = "localpl_";

/** Synchronous check used by UI and server-API guards. */
export function isLocalTrackId(id: string): boolean {
  return typeof id === "string" && id.startsWith(LOCAL_TRACK_ID_PREFIX);
}

/** Convenience overload for `Track`-shaped objects. */
export function isLocalTrack(track: { id: string } | string): boolean {
  return isLocalTrackId(typeof track === "string" ? track : track.id);
}

function randomId(prefix: string): string {
  const uuid =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}${uuid}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function defaultPublishState(): PublishState {
  return { status: "local", attempts: 0 };
}

// ─── Local tracks ───────────────────────────────────────────────────────────

export interface AddLocalTrackInput {
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  year?: string;
  duration: number;
  size: number;
  mimeType: string;
  format: string;
  blob: Blob;
  coverBlob?: Blob | null;
  fileName: string;
  lastModified: number;
  fingerprint: string;
}

/** Mutable local-track fields. `id`, `blob`, and timestamps are immutable. */
export type LocalTrackPatch = Partial<
  Omit<LocalTrackRecord, "id" | "blob" | "addedAt" | "updatedAt">
>;

async function nextLocalOrder(): Promise<number> {
  try {
    const db = await getDb();
    const all = await db.getAll("local_tracks");
    if (all.length === 0) return 0;
    return Math.max(...all.map((t) => t.order ?? 0)) + 1;
  } catch {
    return 0;
  }
}

/** Persist a newly imported track at the end of the library order. */
export async function addLocalTrack(
  input: AddLocalTrackInput,
): Promise<LocalTrackRecord> {
  const db = await getDb();
  const timestamp = nowIso();
  const record: LocalTrackRecord = {
    id: randomId(LOCAL_TRACK_ID_PREFIX),
    title: input.title,
    artist: input.artist,
    album: input.album,
    genre: input.genre,
    year: input.year,
    duration: input.duration,
    size: input.size,
    mimeType: input.mimeType,
    format: input.format,
    blob: input.blob,
    coverBlob: input.coverBlob ?? null,
    fileName: input.fileName,
    lastModified: input.lastModified,
    fingerprint: input.fingerprint,
    addedAt: timestamp,
    updatedAt: timestamp,
    order: await nextLocalOrder(),
    publish: defaultPublishState(),
  };
  await db.put("local_tracks", record);
  return record;
}

/** Full record, including the audio blob. */
export async function getLocalTrack(
  id: string,
): Promise<LocalTrackRecord | undefined> {
  try {
    const db = await getDb();
    return await db.get("local_tracks", id);
  } catch {
    return undefined;
  }
}

/** Metadata only (audio blob stripped) — used by list views. */
export async function getLocalTrackMeta(
  id: string,
): Promise<LocalTrackMeta | undefined> {
  const record = await getLocalTrack(id);
  if (!record) return undefined;
  const { blob: _blob, ...meta } = record;
  return meta;
}

/**
 * List every local track, sorted by the user-defined order then import time.
 * Audio blobs are stripped so list views stay memory-predictable.
 */
export async function getAllLocalTracks(): Promise<LocalTrackMeta[]> {
  try {
    const db = await getDb();
    const entries = await db.getAll("local_tracks");
    const sorted = [...entries].sort((a, b) => {
      const orderA = a.order ?? 0;
      const orderB = b.order ?? 0;
      if (orderA !== orderB) return orderA - orderB;
      return a.addedAt.localeCompare(b.addedAt);
    });
    return sorted.map(({ blob: _blob, ...meta }) => meta);
  } catch {
    return [];
  }
}

/** Audio blob for playback. Returns `undefined` if the track is gone. */
export async function getLocalTrackBlob(
  id: string,
): Promise<Blob | undefined> {
  const record = await getLocalTrack(id);
  return record?.blob;
}

/** Embedded cover art, if any. */
export async function getLocalTrackCover(
  id: string,
): Promise<Blob | null | undefined> {
  const record = await getLocalTrack(id);
  return record?.coverBlob ?? undefined;
}

/** Duplicate guard used by the import pipeline. */
export async function getLocalTrackByFingerprint(
  fingerprint: string,
): Promise<LocalTrackMeta | undefined> {
  try {
    const db = await getDb();
    const record = await db.getFromIndex(
      "local_tracks",
      "by_fingerprint",
      fingerprint,
    );
    if (!record) return undefined;
    const { blob: _blob, ...meta } = record;
    return meta;
  } catch {
    return undefined;
  }
}

/** Update editable metadata. Returns the updated record, or `undefined`. */
export async function updateLocalTrack(
  id: string,
  patch: LocalTrackPatch,
): Promise<LocalTrackRecord | undefined> {
  const db = await getDb();
  const existing = await db.get("local_tracks", id);
  if (!existing) return undefined;

  const next: LocalTrackRecord = {
    ...existing,
    ...patch,
    id: existing.id,
    blob: existing.blob,
    addedAt: existing.addedAt,
    updatedAt: nowIso(),
  };
  await db.put("local_tracks", next);
  return next;
}

/** Merge a partial publish-state update (status, remote ID, error, …). */
export async function updateLocalTrackPublish(
  id: string,
  patch: Partial<PublishState>,
): Promise<LocalTrackRecord | undefined> {
  const db = await getDb();
  const existing = await db.get("local_tracks", id);
  if (!existing) return undefined;

  const next: LocalTrackRecord = {
    ...existing,
    publish: { ...existing.publish, ...patch },
    updatedAt: nowIso(),
  };
  await db.put("local_tracks", next);
  return next;
}

/**
 * Update the display order to match `trackIds`. Unknown IDs are ignored and
 * tracks not listed are appended in their previous order. Every track is
 * re-indexed so two rows can never share an `order` value.
 */
export async function reorderLocalTracks(trackIds: string[]): Promise<void> {
  const db = await getDb();
  const all = await db.getAll("local_tracks");
  const byId = new Map(all.map((track) => [track.id, track]));
  const seen = new Set<string>();
  const ordered: LocalTrackRecord[] = [];

  for (const id of trackIds) {
    const record = byId.get(id);
    if (record && !seen.has(id)) {
      ordered.push(record);
      seen.add(id);
    }
  }

  const remaining = all
    .filter((track) => !seen.has(track.id))
    .sort((a, b) => {
      const orderA = a.order ?? 0;
      const orderB = b.order ?? 0;
      return orderA !== orderB
        ? orderA - orderB
        : a.addedAt.localeCompare(b.addedAt);
    });
  ordered.push(...remaining);

  const tx = db.transaction("local_tracks", "readwrite");
  ordered.forEach((record, index) => {
    tx.store.put({ ...record, order: index });
  });
  await tx.done;
}

/**
 * Delete a local track and clean up references:
 *   - removes it from every local playlist
 *   - deletes any publish jobs targeting it
 */
export async function deleteLocalTrack(id: string): Promise<void> {
  const db = await getDb();
  const [playlists, jobs] = await Promise.all([
    db.getAll("local_playlists"),
    db.getAll("publish_jobs"),
  ]);

  const timestamp = nowIso();
  const tx = db.transaction(
    ["local_tracks", "local_playlists", "publish_jobs"],
    "readwrite",
  );

  tx.objectStore("local_tracks").delete(id);

  for (const playlist of playlists) {
    if (playlist.trackIds.includes(id)) {
      tx.objectStore("local_playlists").put({
        ...playlist,
        trackIds: playlist.trackIds.filter((trackId) => trackId !== id),
        updatedAt: timestamp,
      });
    }
  }

  for (const job of jobs) {
    if (job.localId === id) {
      tx.objectStore("publish_jobs").delete(job.id);
    }
  }

  await tx.done;
}

/** Remove every local track, playlist, and publish job. Downloads untouched. */
export async function clearAllLocal(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(
    ["local_tracks", "local_playlists", "publish_jobs"],
    "readwrite",
  );
  tx.objectStore("local_tracks").clear();
  tx.objectStore("local_playlists").clear();
  tx.objectStore("publish_jobs").clear();
  await tx.done;
}

// ─── Playback resolution ────────────────────────────────────────────────────

/**
 * Resolve a track ID to playable audio. Local imports win over downloaded
 * server tracks, then `undefined` means the caller should fall back to the
 * network URL.
 */
export async function resolvePlayableBlob(
  trackId: string,
): Promise<Blob | undefined> {
  try {
    const db = await getDb();
    const local = await db.get("local_tracks", trackId);
    if (local?.blob) return local.blob;

    const downloaded = await db.get("tracks", trackId);
    return downloaded?.blob;
  } catch {
    return undefined;
  }
}

// ─── Local playlists ────────────────────────────────────────────────────────

export interface CreateLocalPlaylistInput {
  name: string;
  description?: string;
  trackIds?: string[];
  coverBlob?: Blob | null;
}

/** Mutable local-playlist fields. */
export type LocalPlaylistPatch = Partial<
  Omit<LocalPlaylistRecord, "id" | "createdAt" | "updatedAt">
>;

export async function createLocalPlaylist(
  input: CreateLocalPlaylistInput,
): Promise<LocalPlaylistRecord> {
  const db = await getDb();
  const timestamp = nowIso();
  const record: LocalPlaylistRecord = {
    id: randomId(LOCAL_PLAYLIST_ID_PREFIX),
    name: input.name,
    description: input.description,
    trackIds: input.trackIds ? Array.from(new Set(input.trackIds)) : [],
    coverBlob: input.coverBlob ?? null,
    createdAt: timestamp,
    updatedAt: timestamp,
    publish: defaultPublishState(),
  };
  await db.put("local_playlists", record);
  return record;
}

/** Upsert a complete playlist record (used by import/restore flows). */
export async function saveLocalPlaylist(
  playlist: LocalPlaylistRecord,
): Promise<void> {
  const db = await getDb();
  await db.put("local_playlists", playlist);
}

export async function getLocalPlaylist(
  id: string,
): Promise<LocalPlaylistRecord | undefined> {
  try {
    const db = await getDb();
    return await db.get("local_playlists", id);
  } catch {
    return undefined;
  }
}

/** All local playlists, most recently updated first. */
export async function getAllLocalPlaylists(): Promise<LocalPlaylistRecord[]> {
  try {
    const db = await getDb();
    const playlists = await db.getAll("local_playlists");
    return [...playlists].sort((a, b) => {
      const byUpdate = b.updatedAt.localeCompare(a.updatedAt);
      return byUpdate !== 0 ? byUpdate : b.createdAt.localeCompare(a.createdAt);
    });
  } catch {
    return [];
  }
}

export async function updateLocalPlaylist(
  id: string,
  patch: LocalPlaylistPatch,
): Promise<LocalPlaylistRecord | undefined> {
  const db = await getDb();
  const existing = await db.get("local_playlists", id);
  if (!existing) return undefined;

  const next: LocalPlaylistRecord = {
    ...existing,
    ...patch,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: nowIso(),
  };
  await db.put("local_playlists", next);
  return next;
}

export async function updateLocalPlaylistPublish(
  id: string,
  patch: Partial<PublishState>,
): Promise<LocalPlaylistRecord | undefined> {
  const db = await getDb();
  const existing = await db.get("local_playlists", id);
  if (!existing) return undefined;

  const next: LocalPlaylistRecord = {
    ...existing,
    publish: { ...existing.publish, ...patch },
    updatedAt: nowIso(),
  };
  await db.put("local_playlists", next);
  return next;
}

export async function deleteLocalPlaylist(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("local_playlists", id);

  // Remove any pending playlist publish jobs for this playlist.
  const jobs = await db.getAll("publish_jobs");
  const tx = db.transaction("publish_jobs", "readwrite");
  for (const job of jobs) {
    if (job.kind === "playlist" && job.localId === id) {
      tx.store.delete(job.id);
    }
  }
  await tx.done;
}

/** Replace the playlist order with `trackIds`. */
export async function reorderLocalPlaylist(
  playlistId: string,
  trackIds: string[],
): Promise<LocalPlaylistRecord | undefined> {
  return updateLocalPlaylist(playlistId, {
    trackIds: Array.from(new Set(trackIds)),
  });
}

/** Append tracks, ignoring duplicates and preserving existing order. */
export async function addTracksToLocalPlaylist(
  playlistId: string,
  trackIds: string[],
): Promise<LocalPlaylistRecord | undefined> {
  const existing = await getLocalPlaylist(playlistId);
  if (!existing) return undefined;
  const merged = Array.from(
    new Set([...existing.trackIds, ...trackIds]),
  );
  return updateLocalPlaylist(playlistId, { trackIds: merged });
}

export async function removeTrackFromLocalPlaylist(
  playlistId: string,
  trackId: string,
): Promise<LocalPlaylistRecord | undefined> {
  const existing = await getLocalPlaylist(playlistId);
  if (!existing) return undefined;
  return updateLocalPlaylist(playlistId, {
    trackIds: existing.trackIds.filter((id) => id !== trackId),
  });
}

// ─── Publish jobs (Phase 6 consumes these) ──────────────────────────────────

export interface CreatePublishJobInput {
  kind: "track" | "playlist";
  localId: string;
  options?: PublishJobOptions;
}

export async function createPublishJob(
  input: CreatePublishJobInput,
): Promise<PublishJob> {
  const db = await getDb();

  // Reuse an active job for the same item instead of stacking duplicates.
  const active = [
    ...(await db.getAllFromIndex("publish_jobs", "by_status", "pending")),
    ...(await db.getAllFromIndex("publish_jobs", "by_status", "running")),
  ].find(
    (job) => job.kind === input.kind && job.localId === input.localId,
  );
  if (active) return active;

  // Re-arm a failed job instead of stacking a second one for the same item.
  const failed = (
    await db.getAllFromIndex("publish_jobs", "by_status", "failed")
  ).find((job) => job.kind === input.kind && job.localId === input.localId);
  if (failed) {
    const next: PublishJob = {
      ...failed,
      status: "pending",
      attempts: 0,
      nextAttemptAt: undefined,
      lastError: undefined,
      options: input.options ?? failed.options,
      updatedAt: nowIso(),
    };
    await db.put("publish_jobs", next);
    return next;
  }

  const timestamp = nowIso();
  const job: PublishJob = {
    id: randomId("job_"),
    kind: input.kind,
    localId: input.localId,
    status: "pending",
    attempts: 0,
    options: input.options,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await db.put("publish_jobs", job);
  return job;
}

export async function getPublishJob(
  id: string,
): Promise<PublishJob | undefined> {
  try {
    const db = await getDb();
    return await db.get("publish_jobs", id);
  } catch {
    return undefined;
  }
}

export async function getPublishJobs(
  status?: PublishJobStatus,
): Promise<PublishJob[]> {
  try {
    const db = await getDb();
    const jobs = status
      ? await db.getAllFromIndex("publish_jobs", "by_status", status)
      : await db.getAll("publish_jobs");
    return [...jobs].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function getPublishJobsForLocal(
  localId: string,
): Promise<PublishJob[]> {
  try {
    const db = await getDb();
    const jobs = await db.getAll("publish_jobs");
    return jobs.filter((job) => job.localId === localId);
  } catch {
    return [];
  }
}

export async function updatePublishJob(
  id: string,
  patch: Partial<Omit<PublishJob, "id" | "createdAt" | "updatedAt">>,
): Promise<PublishJob | undefined> {
  const db = await getDb();
  const existing = await db.get("publish_jobs", id);
  if (!existing) return undefined;

  const next: PublishJob = {
    ...existing,
    ...patch,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: nowIso(),
  };
  await db.put("publish_jobs", next);
  return next;
}

export async function deletePublishJob(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("publish_jobs", id);
}

export async function clearPublishJobs(): Promise<void> {
  const db = await getDb();
  await db.clear("publish_jobs");
}
