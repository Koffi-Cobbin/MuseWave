/**
 * Local track → player Track adapter.
 *
 * The player, queue, and Media Session code all expect the shared `Track`
 * shape. Local imports have a slightly different record shape (see
 * `LocalTrackMeta`), so this pure adapter keeps that translation in one place.
 *
 * `audioUrl` is a sentinel (`local://<id>`). It must never be fetched — the
 * playback layer resolves the real audio blob from IndexedDB via
 * `resolvePlayableBlob`.
 */

import type { Track } from "@shared/schema";
import type { LocalTrackMeta } from "@/lib/offlineDb";

/** Slug used only for display/links; local artists have no server profile. */
export function slugifyArtistName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function toPlayerTrack(record: LocalTrackMeta): Track {
  return {
    id: record.id,
    userId: "local",
    title: record.title,
    artist: record.artist,
    artistSlug: slugifyArtistName(record.artist),
    genre: record.genre ?? "",
    tags: [],
    audioUrl: `local://${record.id}`,
    audioFileSize: record.size,
    audioDuration: record.duration,
    audioFormat: record.format,
    published: false,
    visibility: "private",
    plays: 0,
    likes: 0,
    downloads: 0,
    shares: 0,
    createdAt: record.addedAt,
    updatedAt: record.updatedAt,
    isLocal: true,
  };
}
