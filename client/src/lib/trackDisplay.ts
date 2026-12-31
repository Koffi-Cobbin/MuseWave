/**
 * Display helpers shared by track cards and track rows.
 */

export interface TrackArtistFields {
  artist?: string | null;
  originalArtist?: string | null;
  /** Raw snake_case field, for objects that bypassed the API case transform. */
  original_artist?: string | null;
}

/**
 * Artist name to show on track cards.
 *
 * Prefer the original performing artist when present (covers, remixes), and
 * fall back to the uploading/primary artist otherwise.
 */
export function getTrackDisplayArtist(track: TrackArtistFields): string {
  const original = (track.originalArtist ?? track.original_artist ?? "").trim();
  if (original) return original;
  return (track.artist ?? "").trim();
}

export function getTrackGenres(genre: string | string[] | null | undefined): string[] {
  const genres = Array.isArray(genre) ? genre : typeof genre === "string" ? genre.split(/[,;|]/) : [];
  return [...new Set(genres.map((value) => value.trim()).filter(Boolean))];
}
