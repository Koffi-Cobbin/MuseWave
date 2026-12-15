/**
 * Typed, PII-free event helpers.
 *
 * Naming follows GA4 conventions where a recommended event exists
 * (`sign_up`, `login`, `search`, `share`, `file_download`, `page_view`).
 * Everything else is a custom event registered in the GA4 property
 * (see docs/analytics/GA4_MEASUREMENT_SPEC.md).
 */

import { track } from "./client";

export type ShareContentType = "track" | "playlist" | "album" | "artist";
export type ShareMethod = "native" | "copy";
export type PlaylistAction = "create" | "add_track" | "remove_track" | "share" | "delete";

const MAX_TRACK_ID_LENGTH = 100;

function safeId(value: string | null | undefined): string {
  return (value ?? "").trim().slice(0, MAX_TRACK_ID_LENGTH);
}

function safeNumber(value: number, fallback = 0): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : fallback;
}

export function trackSignUp(method = "password"): void {
  track("sign_up", { method });
}

export function trackLogin(method = "password"): void {
  track("login", { method });
}

export function trackLogout(): void {
  track("logout");
}

/**
 * Search is client-side filtering in the MVP. Only terms with >= 2 characters
 * are sent; the sanitizer redacts e-mail-like strings.
 */
export function trackSearch(term: string, surface: "home" | "discover" | "tracks" | "playlists"): void {
  const searchTerm = term.trim();
  if (searchTerm.length < 2) return;
  track("search", { search_term: searchTerm, surface });
}

export interface PlayEventParams {
  trackId: string;
  autoplay?: boolean;
  offline?: boolean;
  queuePosition?: number;
}

export function trackPlay({ trackId, autoplay = false, offline = false, queuePosition }: PlayEventParams): void {
  const id = safeId(trackId);
  if (!id) return;
  track("track_play", {
    track_id: id,
    autoplay,
    offline,
    ...(typeof queuePosition === "number" ? { queue_position: safeNumber(queuePosition) } : {}),
  });
}

export function trackSkip(params: {
  trackId: string;
  direction: "next" | "previous";
  playedSeconds: number;
  offline?: boolean;
}): void {
  const id = safeId(params.trackId);
  if (!id) return;
  track("track_skip", {
    track_id: id,
    direction: params.direction,
    played_seconds: safeNumber(params.playedSeconds),
    offline: Boolean(params.offline),
  });
}

/**
 * Qualified stream = the backend's own play threshold (30s, see PlayerBar
 * MIN_PLAY_SECONDS). Fired once per track session so it can be reconciled
 * 1:1 with `POST /api/tracks/:id/play`.
 */
export function trackQualifiedStream(params: {
  trackId: string;
  playedSeconds: number;
  thresholdSeconds?: number;
  offline?: boolean;
}): void {
  const id = safeId(params.trackId);
  if (!id) return;
  track("track_qualified_stream", {
    track_id: id,
    played_seconds: safeNumber(params.playedSeconds),
    threshold_seconds: safeNumber(params.thresholdSeconds ?? 30, 30),
    offline: Boolean(params.offline),
  });
}

export function trackComplete(params: {
  trackId: string;
  playedSeconds: number;
  offline?: boolean;
}): void {
  const id = safeId(params.trackId);
  if (!id) return;
  track("track_complete", {
    track_id: id,
    played_seconds: safeNumber(params.playedSeconds),
    offline: Boolean(params.offline),
  });
}

export function trackListeningTime(params: {
  trackId: string;
  seconds: number;
  reason: "pause" | "track_change" | "background" | "pagehide" | "ended";
  offline?: boolean;
}): void {
  const id = safeId(params.trackId);
  const seconds = safeNumber(params.seconds);
  if (!id || seconds < 1) return;
  track("listen_time", {
    track_id: id,
    seconds,
    reason: params.reason,
    offline: Boolean(params.offline),
  });
}

export function trackLike(trackId: string, liked: boolean): void {
  const id = safeId(trackId);
  if (!id) return;
  track(liked ? "track_like" : "track_unlike", { track_id: id });
}

export function trackPlaylistAction(
  action: PlaylistAction,
  params: { playlistId?: string; trackId?: string; method?: string } = {},
): void {
  const event = `playlist_${action}`;
  track(event, {
    ...(params.playlistId ? { playlist_id: safeId(params.playlistId) } : {}),
    ...(params.trackId ? { track_id: safeId(params.trackId) } : {}),
    ...(params.method ? { method: params.method } : {}),
  });
}

export function trackShare(
  contentType: ShareContentType,
  method: ShareMethod,
  params: { trackId?: string; playlistId?: string } = {},
): void {
  track("share", {
    content_type: contentType,
    method,
    ...(params.trackId ? { track_id: safeId(params.trackId) } : {}),
    ...(params.playlistId ? { playlist_id: safeId(params.playlistId) } : {}),
  });
}

export function trackDownload(trackId: string, surface: "player" | "player_menu" | "downloads"): void {
  const id = safeId(trackId);
  if (!id) return;
  track("file_download", { track_id: id, surface });
}

export function trackSaveOffline(trackId: string): void {
  const id = safeId(trackId);
  if (!id) return;
  track("save_offline", { track_id: id });
}

export function trackUpload(trackId?: string, visibility?: "public" | "private"): void {
  track("track_upload", {
    ...(trackId ? { track_id: safeId(trackId) } : {}),
    ...(visibility ? { visibility } : {}),
  });
}

export function trackPlaybackError(trackId: string, reason: "network" | "decode" | "unknown"): void {
  const id = safeId(trackId);
  if (!id) return;
  track("playback_error", { track_id: id, reason });
}
