/**
 * useTrackCover — resolve the best available cover image for a track.
 *
 * Resolution order:
 *   1. local import `coverBlob` (IndexedDB `local_tracks`)
 *   2. downloaded server-track `coverBlob` (IndexedDB `tracks`)
 *   3. the track's network `coverUrl`
 *
 * Blob URLs are created for the component lifetime and revoked on cleanup.
 * They are intentionally never persisted to localStorage — blob URLs die on
 * reload, unlike the cover blobs themselves.
 */

import { useEffect, useState } from "react";
import type { Track } from "@shared/schema";
import { getTrackMeta } from "@/lib/offlineStorage";
import { getLocalTrackCover } from "@/lib/localLibraryStorage";

interface CoverState {
  key: string;
  url: string | undefined;
}

function coverKey(track: Track | null): string {
  if (!track) return "";
  return `${track.id}:${track.updatedAt ?? ""}:${track.coverUrl ?? ""}`;
}

export function useTrackCover(track: Track | null): string | undefined {
  const key = coverKey(track);
  const [coverState, setCoverState] = useState<CoverState | undefined>();

  useEffect(() => {
    if (!track) {
      setCoverState(undefined);
      return;
    }

    let cancelled = false;
    let objectUrl: string | undefined;

    Promise.all([
      getLocalTrackCover(track.id),
      getTrackMeta(track.id),
    ])
      .then(([localCover, downloaded]) => {
        if (cancelled) return;

        const blob = localCover ?? downloaded?.coverBlob ?? null;
        if (!blob) {
          setCoverState({ key, url: track.coverUrl });
          return;
        }

        objectUrl = URL.createObjectURL(blob);
        setCoverState({ key, url: objectUrl });
      })
      .catch(() => {
        if (!cancelled) setCoverState({ key, url: track.coverUrl });
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [key, track?.id, track?.coverUrl]);

  // Stale guard: never return the previous track's blob URL while the new
  // track's cover is still loading.
  if (coverState?.key === key) return coverState.url;
  return track?.coverUrl;
}
