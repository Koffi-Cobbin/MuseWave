/**
 * Push a browser-imported track to MuseWave.
 *
 * The local record and its audio blob stay in IndexedDB after a successful
 * push, so offline playback keeps working. Only the publish metadata changes.
 */

import { API_ENDPOINTS } from "@/lib/apiConfig";
import { apiRequestFormData } from "@/lib/queryClient";
import { gradientFromTitle } from "@/lib/coverGradient";
import {
  getLocalTrack,
  updateLocalTrackPublish,
} from "@/lib/localLibraryStorage";
import type {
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
