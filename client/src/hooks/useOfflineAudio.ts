/**
 * useOfflineAudio — resolves an <audio> src to a stable blob URL when the
 * track is stored offline, falling back to the original network URL.
 *
 * Drop-in replacement for directly passing `track.audioUrl`:
 *
 * ```tsx
 * const audioSrc = useOfflineAudio(active);
 * <audio ref={audioRef} src={audioSrc} preload="metadata" />
 * ```
 *
 * ## URL lifetime (see lib/blobUrlCache.ts)
 *
 * The blob URL comes from a per-track cache instead of being created and
 * revoked by this hook's lifecycle. The old revoke-on-track-change behavior
 * raced with playback: the gapless transition assigns `audio.src` to the
 * next track's URL in the same commit where this hook revokes it, so the
 * element's fetch could die with `net::ERR_FILE_NOT_FOUND`. Cached URLs are
 * only released when the download itself is deleted.
 *
 * ## Stale-blob guard
 *
 * The blob state is stored as `{ trackId, url }`. When the active track
 * changes, the previous render still holds the old `blobState` until the
 * next state update. By comparing `blobState.trackId` against the current
 * `track?.id` at render time, we ensure a blob URL from track B is NEVER
 * returned while track A is active — even during the brief window before the
 * async lookup for A completes and the state is reset.
 *
 * Without this guard the offline-blob swap effect in PlayerBar would see a
 * "blob:…" src belonging to the wrong track and overwrite audio.src with it,
 * causing a media error and silently killing playback of the new track.
 */

import { useState, useEffect } from "react";
import type { Track } from "@shared/schema";
import {
  isLocalTrack,
  resolvePlayableBlob,
} from "@/lib/localLibraryStorage";
import { getBlobUrl } from "@/lib/blobUrlCache";

interface BlobState {
  trackId: string;
  url: string;
}

export function useOfflineAudio(track: Track | null): string | undefined {
  const [blobState, setBlobState] = useState<BlobState | undefined>();

  useEffect(() => {
    // Clear first so a previous track's URL is never handed back while this
    // track's lookup is still in flight (stale-blob guard).
    setBlobState(undefined);

    if (!track) {
      return;
    }

    let cancelled = false;

    resolvePlayableBlob(track.id).then((blob) => {
      if (cancelled || !blob) return;
      setBlobState({ trackId: track.id, url: getBlobUrl(track.id, blob) });
    });

    return () => {
      cancelled = true;
    };
  }, [track?.id]);

  // Only use the blob URL if it belongs to the current track.
  // If `blobState` is stale (left over from the previous track before the
  // async lookup resets it), treat it as absent and fall back to the network URL.
  const blobUrl =
    blobState && blobState.trackId === track?.id ? blobState.url : undefined;

  if (blobUrl) return blobUrl;

  // A local track with no blob has been deleted (or its IndexedDB write was
  // evicted). Never return the `local://` sentinel — it is not fetchable.
  if (track && isLocalTrack(track)) return undefined;

  return track?.audioUrl;
}
