/**
 * offlineDb — single source of truth for the MuseWave IndexedDB database.
 *
 * Both the existing "downloads" layer (`offlineStorage.ts`) and the new
 * "local library" layer (`localLibraryStorage.ts`) share this connection.
 *
 * Schema history:
 *   v1 — `tracks` (downloaded audio) + `downloads_meta` (progress)
 *   v2 — adds `local_tracks`, `local_playlists`, `publish_jobs`
 *
 * Keeping the version and upgrade logic in one module is important: opening
 * the same database with different versions from different modules causes
 * `VersionError` once the higher version has been opened.
 */

import { openDB, type DBSchema, type IDBPDatabase } from "idb";

// ─── v1 record types ────────────────────────────────────────────────────────

/** Raw value stored in the `tracks` object store (downloaded server tracks). */
export interface StoredTrack {
  id: string;
  track: import("@shared/schema").Track;
  blob: Blob;
  coverBlob: Blob | null;
  savedAt: string;
  audioUrl: string;
  /** User-defined display order (0-based). Legacy entries default to savedAt order. */
  order: number;
}

/** Value stored in the `downloads_meta` object store. */
export interface DownloadMeta {
  trackId: string;
  status: "downloading" | "complete" | "failed";
  progress: number;
  startedAt: string;
  fileSize: number;
}

// ─── v2 local library types ─────────────────────────────────────────────────

export type PublishStatus =
  | "local"
  | "queued"
  | "uploading"
  | "failed"
  | "published";

export interface PublishState {
  status: PublishStatus;
  /** Set after a local track is pushed to the server. */
  remoteTrackId?: string;
  /** Set after a local playlist is pushed to the server. */
  remotePlaylistId?: string;
  error?: string;
  attempts: number;
  lastAttemptAt?: string;
}

/** Raw value stored in `local_tracks`. */
export interface LocalTrackRecord {
  id: string;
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
  coverBlob: Blob | null;
  fileName: string;
  lastModified: number;
  /** Cheap duplicate guard: `${name}:${size}:${lastModified}`. */
  fingerprint: string;
  addedAt: string;
  updatedAt: string;
  /** User-defined display order (0-based). */
  order: number;
  publish: PublishState;
}

/** Local track metadata without the large audio blob — used for list views. */
export type LocalTrackMeta = Omit<LocalTrackRecord, "blob">;

/** Raw value stored in `local_playlists`. */
export interface LocalPlaylistRecord {
  id: string;
  name: string;
  description?: string;
  trackIds: string[];
  coverBlob: Blob | null;
  createdAt: string;
  updatedAt: string;
  publish: PublishState;
}

export type PublishJobStatus = "pending" | "running" | "failed" | "done";

/** Options captured when a push is queued so it can run later unchanged. */
export interface PublishJobOptions {
  artist?: string;
  visibility?: "public" | "private";
  /** Playlist visibility. */
  public?: boolean;
}

/** Raw value stored in `publish_jobs`. */
export interface PublishJob {
  id: string;
  kind: "track" | "playlist";
  localId: string;
  status: PublishJobStatus;
  attempts: number;
  nextAttemptAt?: string;
  lastError?: string;
  options?: PublishJobOptions;
  createdAt: string;
  updatedAt: string;
}

// ─── Database schema ────────────────────────────────────────────────────────

export interface OfflineDBSchema extends DBSchema {
  tracks: {
    key: string;
    value: StoredTrack;
  };
  downloads_meta: {
    key: string;
    value: DownloadMeta;
  };
  local_tracks: {
    key: string;
    value: LocalTrackRecord;
    indexes: {
      by_addedAt: string;
      by_order: number;
      by_fingerprint: string;
      by_publishStatus: string;
    };
  };
  local_playlists: {
    key: string;
    value: LocalPlaylistRecord;
    indexes: {
      by_updatedAt: string;
    };
  };
  publish_jobs: {
    key: string;
    value: PublishJob;
    indexes: {
      by_status: PublishJobStatus;
    };
  };
}

export const DB_NAME = "museWaveOffline";
export const DB_VERSION = 2;

// ─── Connection singleton ───────────────────────────────────────────────────

let dbPromise: Promise<IDBPDatabase<OfflineDBSchema>> | null = null;

/**
 * Open (or reuse) the database. The first call runs the upgrade path and
 * creates any missing object stores.
 */
export function getDb(): Promise<IDBPDatabase<OfflineDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<OfflineDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        // v1 stores — `contains` keeps this safe for fresh and upgraded DBs.
        if (!db.objectStoreNames.contains("tracks")) {
          db.createObjectStore("tracks", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("downloads_meta")) {
          db.createObjectStore("downloads_meta", { keyPath: "trackId" });
        }

        // v2 stores — only created when upgrading from v1 (or fresh install).
        if (oldVersion < 2) {
          if (!db.objectStoreNames.contains("local_tracks")) {
            const localTracks = db.createObjectStore("local_tracks", {
              keyPath: "id",
            });
            localTracks.createIndex("by_addedAt", "addedAt");
            localTracks.createIndex("by_order", "order");
            localTracks.createIndex("by_fingerprint", "fingerprint");
            localTracks.createIndex("by_publishStatus", "publish.status");
          }

          if (!db.objectStoreNames.contains("local_playlists")) {
            const localPlaylists = db.createObjectStore("local_playlists", {
              keyPath: "id",
            });
            localPlaylists.createIndex("by_updatedAt", "updatedAt");
          }

          if (!db.objectStoreNames.contains("publish_jobs")) {
            const jobs = db.createObjectStore("publish_jobs", {
              keyPath: "id",
            });
            jobs.createIndex("by_status", "status");
          }
        }
      },
    });
  }
  return dbPromise;
}

/**
 * Close the cached connection and allow a later `getDb()` to reopen it.
 * Used by bulk wipes and by tests that need to delete the database.
 */
export async function closeDb(): Promise<void> {
  if (!dbPromise) return;
  const pending = dbPromise;
  dbPromise = null;
  try {
    const db = await pending;
    db.close();
  } catch {
    // Connection never opened — nothing to close.
  }
}
