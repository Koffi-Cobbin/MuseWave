/**
 * Push a browser-imported track to MuseWave.
 *
 * The local record and its audio blob stay in IndexedDB after a successful
 * push, so offline playback keeps working. Only the publish metadata changes.
 */

import { API_ENDPOINTS } from "@/lib/apiConfig";
import { apiRequestFormData, apiRequestJson } from "@/lib/queryClient";
import { gradientFromTitle } from "@/lib/coverGradient";
import {
  getLocalPlaylist,
  getLocalTrack,
  updateLocalPlaylistPublish,
  updateLocalTrackPublish,
} from "@/lib/localLibraryStorage";
import type {
  LocalPlaylistRecord,
  LocalTrackMeta,
  LocalTrackRecord,
  PublishState,
} from "@/lib/offlineDb";

/** Matches the existing upload page limit. */
export const MAX_PUSH_BYTES = 10 * 1024 * 1024;

export interface PushTrackOptions {
  userId: string;
  /** Display artist to publish under. */
  artist: string;
  visibility: "public" | "private";
}

export interface PushTrackResult {
  remoteTrackId: string;
  track: LocalTrackMeta;
}

export interface PushTrackDeps {
  loadTrack: (id: string) => Promise<LocalTrackRecord | undefined>;
  savePublish: (
    id: string,
    patch: Partial<PublishState>,
  ) => Promise<LocalTrackRecord | undefined>;
  upload: (formData: FormData) => Promise<{ id?: string }>;
}

interface PushGuardInput {
  isAuthenticated: boolean;
  isOnline: boolean;
  size: number;
  status: LocalTrackMeta["publish"]["status"];
}

const DEFAULT_DEPS: PushTrackDeps = {
  loadTrack: getLocalTrack,
  savePublish: updateLocalTrackPublish,
  upload: (formData) =>
    apiRequestFormData<{ id?: string }>(
      "POST",
      API_ENDPOINTS.tracks.create,
      formData,
    ),
};

/** Human-readable reason the push action is unavailable, or `null`. */
export function getPushBlockReason({
  isAuthenticated,
  isOnline,
  size,
  status,
}: PushGuardInput): string | null {
  if (status === "published") return "Published";
  if (status === "uploading") return "Publishing…";
  if (status === "queued") return "Queued";
  if (!isAuthenticated) return "Sign in to publish";
  if (!isOnline) return "Connect to publish";
  if (size > MAX_PUSH_BYTES) return "File exceeds 10 MB";
  return null;
}

export function slugifyArtist(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || "artist"
  );
}

function resolveGenres(record: LocalTrackRecord): string[] {
  const genres = (record.genre ?? "")
    .split(",")
    .map((genre) => genre.trim())
    .filter(Boolean);
  return genres.length > 0 ? genres : ["Indie"];
}

function coverFileName(blob: Blob): string {
  const type = blob.type.toLowerCase();
  if (type.includes("png")) return "cover.png";
  if (type.includes("webp")) return "cover.webp";
  return "cover.jpg";
}

/** Build the multipart body expected by `POST /api/tracks/create`. */
export function buildPushTrackFormData(
  record: LocalTrackRecord,
  options: PushTrackOptions,
): FormData {
  const artist = options.artist.trim() || record.artist;
  const genres = resolveGenres(record);
  const tags = Array.from(
    new Set([
      `local:${record.id}`,
      ...genres.map((genre) => genre.toLowerCase()),
    ]),
  );

  const formData = new FormData();
  formData.append("user_id", options.userId);
  formData.append("title", record.title);
  formData.append("artist", artist);
  formData.append("original_artist", record.artist || artist);
  formData.append("artist_slug", slugifyArtist(artist));
  formData.append("genre", JSON.stringify(genres));
  formData.append("tags", JSON.stringify(tags));
  formData.append("audio_file", record.blob, record.fileName);
  formData.append("audio_file_size", String(record.size));
  formData.append("audio_duration", String(Math.round(record.duration)));
  formData.append(
    "audio_format",
    record.format || record.mimeType.split("/")[1] || "mp3",
  );
  if (record.coverBlob) {
    formData.append(
      "cover_file",
      record.coverBlob,
      coverFileName(record.coverBlob),
    );
  }
  formData.append("cover_gradient", gradientFromTitle(record.title));
  formData.append("published", "true");
  formData.append("visibility", options.visibility);

  return formData;
}

function toMeta(record: LocalTrackRecord): LocalTrackMeta {
  const { blob: _blob, ...meta } = record;
  return meta;
}

function withPublish(
  record: LocalTrackRecord,
  patch: Partial<PublishState>,
): LocalTrackRecord {
  return {
    ...record,
    publish: { ...record.publish, ...patch },
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Upload one local track, tracking the publish state in IndexedDB.
 *
 * Already-published tracks return their existing remote ID instead of creating
 * a duplicate. Failures leave the local audio intact and mark the track
 * `failed` so the user can retry.
 */
export async function pushLocalTrack(
  trackId: string,
  options: PushTrackOptions,
  deps: PushTrackDeps = DEFAULT_DEPS,
): Promise<PushTrackResult> {
  const record = await deps.loadTrack(trackId);
  if (!record) throw new Error("Track not found in the local library.");
  if (record.size > MAX_PUSH_BYTES) {
    throw new Error("File exceeds the 10 MB upload limit.");
  }

  if (record.publish.status === "published" && record.publish.remoteTrackId) {
    return {
      remoteTrackId: record.publish.remoteTrackId,
      track: toMeta(record),
    };
  }

  const attempts = record.publish.attempts + 1;
  const lastAttemptAt = new Date().toISOString();

  await deps.savePublish(trackId, {
    status: "uploading",
    attempts,
    lastAttemptAt,
    error: undefined,
  });

  try {
    const remote = await deps.upload(buildPushTrackFormData(record, options));
    if (!remote.id) {
      throw new Error("The server did not return a track ID.");
    }

    const patch: Partial<PublishState> = {
      status: "published",
      remoteTrackId: remote.id,
      attempts,
      lastAttemptAt,
      error: undefined,
    };
    const updated = await deps.savePublish(trackId, patch);

    return {
      remoteTrackId: remote.id,
      track: toMeta(updated ?? withPublish(record, patch)),
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not publish this track.";
    await deps.savePublish(trackId, {
      status: "failed",
      attempts,
      lastAttemptAt,
      error: message,
    });
    throw error;
  }
}

// ─── Playlist push ──────────────────────────────────────────────────────────

export interface PushPlaylistOptions {
  userId: string;
  artist: string;
  /** Playlist visibility; also used for the pushed tracks. */
  public: boolean;
}

export interface PushPlaylistResult {
  remotePlaylistId: string;
  playlist: LocalPlaylistRecord;
}

export interface PushPlaylistDeps {
  loadPlaylist: (id: string) => Promise<LocalPlaylistRecord | undefined>;
  loadTrack: (id: string) => Promise<LocalTrackRecord | undefined>;
  pushTrack: typeof pushLocalTrack;
  createPlaylist: (body: {
    name: string;
    description?: string;
    public: boolean;
    trackIds: string[];
  }) => Promise<{ id?: string }>;
  getPlaylist: (id: string) => Promise<{ trackIds?: string[] } | undefined>;
  addTrack: (playlistId: string, trackId: string) => Promise<void>;
  savePublish: (
    id: string,
    patch: Partial<PublishState>,
  ) => Promise<LocalPlaylistRecord | undefined>;
}

const DEFAULT_PLAYLIST_DEPS: PushPlaylistDeps = {
  loadPlaylist: getLocalPlaylist,
  loadTrack: getLocalTrack,
  pushTrack: pushLocalTrack,
  createPlaylist: (body) =>
    apiRequestJson<{ id?: string }>(
      "POST",
      API_ENDPOINTS.playlists.create,
      body,
    ),
  getPlaylist: (id) =>
    apiRequestJson<{ trackIds?: string[] }>(
      "GET",
      API_ENDPOINTS.playlists.byId(id),
    ),
  addTrack: async (playlistId, trackId) => {
    await apiRequestJson(
      "POST",
      API_ENDPOINTS.playlists.addTrack(playlistId),
      { trackId },
    );
  },
  savePublish: updateLocalPlaylistPublish,
};

function withPlaylistPublish(
  playlist: LocalPlaylistRecord,
  patch: Partial<PublishState>,
): LocalPlaylistRecord {
  return {
    ...playlist,
    publish: { ...playlist.publish, ...patch },
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Publish a local playlist and its tracks in order.
 *
 * Tracks are published first, then the playlist is created. If a previous
 * attempt created the remote playlist, the saved `remotePlaylistId` is reused
 * and only missing tracks are added, so retries resume instead of duplicating.
 */
export async function pushLocalPlaylist(
  playlistId: string,
  options: PushPlaylistOptions,
  deps: PushPlaylistDeps = DEFAULT_PLAYLIST_DEPS,
): Promise<PushPlaylistResult> {
  const playlist = await deps.loadPlaylist(playlistId);
  if (!playlist) throw new Error("Playlist not found in the local library.");
  if (playlist.publish.status === "published" && playlist.publish.remotePlaylistId) {
    return {
      remotePlaylistId: playlist.publish.remotePlaylistId,
      playlist,
    };
  }
  if (playlist.trackIds.length === 0) {
    throw new Error("Add at least one track before publishing this playlist.");
  }

  const attempts = playlist.publish.attempts + 1;
  const lastAttemptAt = new Date().toISOString();

  await deps.savePublish(playlistId, {
    status: "uploading",
    attempts,
    lastAttemptAt,
    error: undefined,
  });

  try {
    // Preflight the whole playlist before touching the server.
    for (const trackId of playlist.trackIds) {
      const track = await deps.loadTrack(trackId);
      if (!track) {
        throw new Error(
          `A track in "${playlist.name}" is missing from this device.`,
        );
      }
      if (track.size > MAX_PUSH_BYTES) {
        throw new Error(
          `"${track.title}" exceeds the 10 MB upload limit.`,
        );
      }
    }

    const visibility = options.public ? "public" : "private";
    const remoteTrackIds: string[] = [];
    for (const trackId of playlist.trackIds) {
      const result = await deps.pushTrack(trackId, {
        userId: options.userId,
        artist: options.artist,
        visibility,
      });
      remoteTrackIds.push(result.remoteTrackId);
    }

    let remotePlaylistId = playlist.publish.remotePlaylistId;
    let current = playlist;

    if (!remotePlaylistId) {
      const created = await deps.createPlaylist({
        name: playlist.name,
        description: playlist.description ?? "",
        public: options.public,
        trackIds: [],
      });
      if (!created.id) {
        throw new Error("The server did not return a playlist ID.");
      }
      remotePlaylistId = created.id;
      const createdPatch: Partial<PublishState> = {
        status: "uploading",
        remotePlaylistId,
        attempts,
        lastAttemptAt,
        error: undefined,
      };
      const updated = await deps.savePublish(playlistId, createdPatch);
      current = updated ?? withPlaylistPublish(playlist, createdPatch);
    }

    const remote = await deps.getPlaylist(remotePlaylistId);
    if (!remote) {
      throw new Error("Could not read the published playlist.");
    }
    const existingTrackIds = new Set(remote.trackIds ?? []);
    for (const remoteTrackId of remoteTrackIds) {
      if (existingTrackIds.has(remoteTrackId)) continue;
      await deps.addTrack(remotePlaylistId, remoteTrackId);
      existingTrackIds.add(remoteTrackId);
    }

    const publishedPatch: Partial<PublishState> = {
      status: "published",
      remotePlaylistId,
      attempts,
      lastAttemptAt,
      error: undefined,
    };
    const updated = await deps.savePublish(playlistId, publishedPatch);

    return {
      remotePlaylistId,
      playlist: updated ?? withPlaylistPublish(current, publishedPatch),
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Could not publish this playlist.";
    await deps.savePublish(playlistId, {
      status: "failed",
      attempts,
      lastAttemptAt,
      error: message,
    });
    throw error;
  }
}
