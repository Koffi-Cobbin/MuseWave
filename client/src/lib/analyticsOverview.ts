/**
 * Pure types and formatting helpers for the staff analytics overview page.
 *
 * The backend returns snake_case; `apiRequestJson` converts keys to camelCase
 * recursively, so everything here uses camelCase field names.
 */

export type AnalyticsRangeDays = 7 | 28 | 90;

export interface AnalyticsRange {
  from: string;
  to: string;
  days: number;
  timezone: string;
}

export interface AnalyticsTotals {
  qualifiedPlays: number;
  completedPlays: number;
  completionRate: number;
  listenedHours: number;
  anonymousPlays: number;
  signedInPlays: number;
  signedInListeners: number;
  downloads: number;
  newUsers: number;
  newTracks: number;
  apiRequests: number;
}

export interface AnalyticsDailyPoint {
  day: string;
  plays: number;
  completed: number;
  downloads: number;
  newUsers: number;
  apiRequests: number;
}

export interface AnalyticsTopTrack {
  trackId: string;
  title: string;
  artist: string;
  plays: number;
  completionRate: number;
  avgListenedSeconds: number;
  downloads: number;
}

export interface AnalyticsTopRoute {
  metric: string;
  label: string;
  count: number;
}

export interface AnalyticsOverview {
  range: AnalyticsRange;
  totals: AnalyticsTotals;
  previous: AnalyticsTotals;
  daily: AnalyticsDailyPoint[];
  topTracks: AnalyticsTopTrack[];
  topRoutes: AnalyticsTopRoute[];
}

export type DeltaDirection = "up" | "down" | "flat";

export interface DeltaResult {
  direction: DeltaDirection;
  /** Relative change in percent, or null when previous was zero. */
  percent: number | null;
  label: string;
}

export interface PointDeltaResult {
  direction: DeltaDirection;
  /** Difference in percentage points. */
  points: number;
  label: string;
}

const COMPACT_UNITS: Array<{ threshold: number; suffix: string }> = [
  { threshold: 1_000_000_000, suffix: "B" },
  { threshold: 1_000_000, suffix: "M" },
  { threshold: 1_000, suffix: "K" },
];

/** Formats a number compactly: 999, 1.2K, 3.4M, 1.1B. */
export function formatCompactNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);

  for (const { threshold, suffix } of COMPACT_UNITS) {
    if (abs >= threshold) {
      const scaled = abs / threshold;
      const rounded = scaled >= 100 ? scaled.toFixed(0) : scaled.toFixed(1);
      return `${sign}${rounded.replace(/\.0$/, "")}${suffix}`;
    }
  }

  return `${sign}${Math.round(abs)}`;
}

/** Formats a 0-100 rate with one decimal by default: 66.7%. */
export function formatPercent(value: number, fractionDigits = 1): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toFixed(fractionDigits)}%`;
}

/** Formats listening hours: 1.7h, 42.0h, or 1.2K h for large values. */
export function formatHours(hours: number): string {
  const safe = Number.isFinite(hours) ? Math.max(0, hours) : 0;
  if (safe >= 1000) return `${formatCompactNumber(safe)} h`;
  return `${safe.toFixed(1)}h`;
}

/** Formats a duration in seconds: 45s, 10m, 45m, 1h 5m. */
export function formatSeconds(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const total = Math.round(safe);
  if (total < 60) return `${total}s`;

  if (total < 3600) {
    const minutes = Math.floor(total / 60);
    const remainder = total % 60;
    return remainder > 0 ? `${minutes}m ${remainder}s` : `${minutes}m`;
  }

  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

/** Relative change versus the previous period (zero previous → "New"). */
export function computeDelta(current: number, previous: number): DeltaResult {
  const cur = Number.isFinite(current) ? current : 0;
  const prev = Number.isFinite(previous) ? previous : 0;

  if (prev === 0) {
    if (cur === 0) return { direction: "flat", percent: 0, label: "0.0%" };
    return { direction: "up", percent: null, label: "New" };
  }

  const percent = Math.round(((cur - prev) / prev) * 1000) / 10;
  const direction: DeltaDirection = percent > 0 ? "up" : percent < 0 ? "down" : "flat";
  const sign = percent > 0 ? "+" : "";
  return { direction, percent, label: `${sign}${percent.toFixed(1)}%` };
}

/** Difference in percentage points, for rate metrics like completion rate. */
export function computePointDelta(current: number, previous: number): PointDeltaResult {
  const cur = Number.isFinite(current) ? current : 0;
  const prev = Number.isFinite(previous) ? previous : 0;
  const points = Math.round((cur - prev) * 10) / 10;
  const direction: DeltaDirection = points > 0 ? "up" : points < 0 ? "down" : "flat";
  const sign = points > 0 ? "+" : "";
  return {
    direction,
    points,
    label: points === 0 ? "0.0 pts" : `${sign}${points.toFixed(1)} pts`,
  };
}

/** Formats an ISO day (YYYY-MM-DD) as MM/DD for chart axes. */
export function formatDayShort(day: string): string {
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(day);
  return match ? `${match[1]}/${match[2]}` : day;
}

const ROUTE_LABELS: Record<string, string> = {
  "api.get.tracks-list": "Browse tracks",
  "api.get.tracks-shared-by-me": "Shared tracks",
  "api.get.tracks-shared-with-me": "Shared with me",
  "api.get.get_track_stream_url": "Stream URL",
  "api.get.download_track": "Download track",
  "api.get.get_track_stats": "Track stats",
  "api.get.get_track_downloads": "Track downloads",
  "api.get.get_track_plays": "Track plays",
  "api.get.track_detail": "Track page",
  "api.get.genres-list": "Browse genres",
  "api.get.search": "Search",
  "api.get.playlists_list_or_create": "Playlists",
  "api.get.playlist_detail": "Playlist page",
  "api.get.playlist_via_link": "Playlist link",
  "api.get.get_album": "Album page",
  "api.get.get_user_stats": "Profile stats",
  "api.get.get_user_by_username": "Artist page",
  "api.get.user_detail": "Profile",
  "api.get.users-list": "Browse users",
  "api.get.get_artists": "Browse artists",
  "api.get.trending-artists": "Trending artists",
  "api.get.get_followers": "Followers",
  "api.get.get_following": "Following",
  "api.get.featured_tracks_list_or_create": "Featured tracks",
  "api.get.notifications_list": "Notifications",
  "api.post.tracks-create": "Upload track",
  "api.post.create_play": "Record play",
  "api.post.create_download": "Download track",
  "api.post.like_track": "Like track",
  "api.post.follow_user": "Follow user",
  "api.post.users-create": "Sign up",
  "api.post.login": "Sign in",
  "api.post.logout": "Sign out",
  "api.post.playlists_list_or_create": "Create playlist",
  "api.post.add_track_to_playlist": "Playlists: add track",
  "api.post.remove_track_from_playlist": "Playlists: remove track",
  "api.post.reorder_playlist_tracks": "Playlists: reorder",
  "api.post.playlist_link": "Share playlist link",
  "api.post.playlist_shares": "Share playlist",
  "api.post.track_shares": "Share track",
  "api.post.album_shares": "Share album",
  "api.post.create_album": "Create album",
  "api.post.notifications_mark_all_read": "Notifications",
  "api.post.notification_mark_read": "Notifications",
  "api.post.genres-create": "Create genre",
  "api.post.featured_tracks_list_or_create": "Feature track",
  "api.delete.like_track": "Unlike track",
  "api.delete.follow_user": "Unfollow user",
  "api.delete.track_detail": "Delete track",
  "api.patch.track_detail": "Edit track",
  "api.delete.playlist_detail": "Delete playlist",
  "api.patch.playlist_detail": "Edit playlist",
  "api.delete.delete_album": "Delete album",
  "api.patch.update_album": "Update album",
  "api.patch.update_user": "Update profile",
  "api.delete.track_share_detail": "Unshare track",
  "api.delete.playlist_share_detail": "Unshare playlist",
  "api.delete.album_share_detail": "Unshare album",
  "api.delete.genre-detail": "Delete genre",
  "api.patch.genre-detail": "Edit genre",
};

const METHOD_VERBS: Record<string, string> = {
  POST: "Create",
  PATCH: "Update",
  PUT: "Update",
  DELETE: "Delete",
};

/**
 * Friendly label for an `api.<method>.<url_name>` usage metric.
 *
 * Prefers the built-in map, then a server-provided label, then a readable
 * fallback derived from the raw metric key.
 */
export function formatRouteLabel(metric: string, serverLabel?: string | null): string {
  if (metric && ROUTE_LABELS[metric]) return ROUTE_LABELS[metric];

  const provided = serverLabel?.trim();
  if (provided) return provided;

  const parts = (metric || "").split(".");
  if (parts.length >= 3 && parts[0] === "api") {
    const method = parts[1].toUpperCase();
    const words = parts
      .slice(2)
      .join(".")
      .replace(/[_-]+/g, " ")
      .trim();
    const base = words ? words.charAt(0).toUpperCase() + words.slice(1) : metric;
    if (method === "GET") return base;
    const verb = METHOD_VERBS[method] ?? method.charAt(0) + method.slice(1).toLowerCase();
    return `${verb} ${base.charAt(0).toLowerCase()}${base.slice(1)}`;
  }

  return metric || "Unknown route";
}
