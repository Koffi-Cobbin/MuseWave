/**
 * blobUrlCache — one stable `blob:` URL per downloaded track.
 *
 * ## Why this exists
 *
 * `URL.revokeObjectURL()` invalidates a URL for EVERYONE holding it —
 * including an `<audio>` element that is mid-fetch. The old per-hook
 * lifecycle in `useOfflineAudio` revoked the URL whenever the active track
 * changed, which raced with playback in the normal auto-advance flow:
 *
 *   1. `useOfflineAudio(nextTrack)` creates URL₁ for track B, the preload
 *      element buffers it.
 *   2. Track A ends → the gapless handler sets `audio.src = URL₁` — the main
 *      element begins a FRESH fetch of that URL.
 *   3. `playNext()` flips `active` to B, so the hook's effect cleanup runs
 *      `URL.revokeObjectURL(URL₁)` in the same commit.
 *   4. If revocation lands before the element's fetch completes:
 *      `GET blob:… net::ERR_FILE_NOT_FOUND` → `error` event → playback dies.
 *
 * Whether it dies depends on fetch timing — hence "sometimes plays, sometimes
 * fails".
 *
 * ## The fix
 *
 * URLs are memoized per track id and reused by every consumer (the `active`
 * hook instance and the `nextTrack` preload instance share one URL). Nothing
 * revokes a URL while its track is still downloaded; URLs are released only
 * when the download itself is removed (`removeDownload` / `clearAllDownloads`)
 * or when a track is re-downloaded and its blob identity changes.
 */

interface CacheEntry {
  url: string;
  /** The exact Blob the URL was created from — used to detect re-downloads. */
  blob: Blob;
}

const cache = new Map<string, CacheEntry>();

/**
 * Return the stable blob URL for a track, creating it on first use.
 *
 * If the track was re-downloaded (a different Blob for the same id), the
 * stale URL is replaced — callers must re-read it after a re-download.
 */
export function getBlobUrl(trackId: string, blob: Blob): string {
  const hit = cache.get(trackId);
  if (hit && hit.blob === blob) return hit.url;
  if (hit) URL.revokeObjectURL(hit.url); // blob replaced by a re-download
  const url = URL.createObjectURL(blob);
  cache.set(trackId, { url, blob });
  return url;
}

/** Release the URL for one track (called when its download is deleted). */
export function releaseBlobUrl(trackId: string): void {
  const hit = cache.get(trackId);
  if (!hit) return;
  cache.delete(trackId);
  URL.revokeObjectURL(hit.url);
}

/** Release every cached URL (called when all downloads are wiped). */
export function releaseAllBlobUrls(): void {
  cache.forEach(({ url }) => URL.revokeObjectURL(url));
  cache.clear();
}
