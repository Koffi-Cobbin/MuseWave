/**
 * LocalLibraryContext — app-wide state for browser-imported music.
 *
 * The provider keeps the local track/playlist lists and storage estimate in
 * sync with IndexedDB, owns the import session so progress survives route
 * changes, and exposes edit/delete/reorder actions for the `/library` page.
 *
 * Local playback still goes through the normal player/queue contexts; use
 * `toPlayerTrack` to adapt a `LocalTrackMeta` record.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Track } from "../../../shared/schema";
import type {
  LocalPlaylistRecord,
  LocalTrackMeta,
  PublishJob,
  PublishJobOptions,
} from "@/lib/offlineDb";
import {
  addTracksToLocalPlaylist,
  createLocalPlaylist,
  createPublishJob,
  deleteLocalPlaylist,
  deleteLocalTrack,
  deletePublishJob,
  getAllLocalPlaylists,
  getAllLocalTracks,
  getPublishJobs,
  removeTrackFromLocalPlaylist,
  reorderLocalPlaylist,
  reorderLocalTracks,
  updateLocalPlaylist,
  updateLocalPlaylistPublish,
  updateLocalTrack,
  updateLocalTrackPublish,
  updatePublishJob,
  type LocalPlaylistPatch,
  type LocalTrackPatch,
} from "@/lib/localLibraryStorage";
import {
  getStorageInfo,
  requestPersistentStorage,
} from "@/lib/offlineStorage";
import { releaseBlobUrl } from "@/lib/blobUrlCache";
import { useLocalImport } from "@/hooks/useLocalImport";
import { toPlayerTrack } from "@/lib/localTrackAdapter";
import { useAuth } from "@/contexts/auth-context";
import { useOffline } from "@/contexts/offline-context";
import {
  recoverStalePublishJobs,
  runPublishQueue,
  STALE_RUNNING_MS,
} from "@/lib/publishQueue";
import {
  broadcastLocalLibraryChange,
  subscribeLocalLibraryChange,
} from "@/lib/localLibrarySync";
import type {
  LocalImportProgress,
  LocalImportSummary,
} from "@/lib/localImport";

interface LocalLibraryContextType {
  /** Local tracks, in user-defined order. Audio blobs are stripped. */
  tracks: LocalTrackMeta[];
  /** Local playlists, most recently updated first. */
  playlists: LocalPlaylistRecord[];
  isLoading: boolean;
  error: string | null;

  /** Browser storage estimate (includes downloads + local imports). */
  storageUsed: number;
  storageQuota: number | null;

  /** Import session state — shared across routes. */
  importItems: LocalImportProgress[];
  importSummary: LocalImportSummary | null;
  isImporting: boolean;
  importPercent: number;
  importFiles: (files: File[] | FileList) => Promise<LocalImportSummary | null>;
  cancelImport: () => void;
  resetImport: () => void;

  refresh: () => Promise<void>;
  refreshStorage: () => Promise<void>;
  hasLocalTrack: (id: string) => boolean;

  /** Durable publish queue. */
  publishJobs: PublishJob[];
  isPublishQueuePaused: boolean;
  isPublishQueueRunning: boolean;
  queueTrackPush: (
    trackId: string,
    options: PublishJobOptions,
  ) => Promise<void>;
  queuePlaylistPush: (
    playlistId: string,
    options: PublishJobOptions,
  ) => Promise<void>;
  retryPublishJob: (jobId: string) => Promise<void>;
  cancelPublishJob: (jobId: string) => Promise<void>;
  pausePublishQueue: () => void;
  resumePublishQueue: () => void;

  updateTrack: (
    id: string,
    patch: LocalTrackPatch,
  ) => Promise<LocalTrackMeta | undefined>;
  deleteTrack: (id: string) => Promise<void>;
  reorderTracks: (trackIds: string[]) => Promise<void>;

  createPlaylist: (
    name: string,
    description?: string,
  ) => Promise<LocalPlaylistRecord>;
  updatePlaylist: (
    id: string,
    patch: LocalPlaylistPatch,
  ) => Promise<LocalPlaylistRecord | undefined>;
  deletePlaylist: (id: string) => Promise<void>;
  addTracksToPlaylist: (
    id: string,
    trackIds: string[],
  ) => Promise<LocalPlaylistRecord | undefined>;
  removeTrackFromPlaylist: (
    id: string,
    trackId: string,
  ) => Promise<LocalPlaylistRecord | undefined>;
  reorderPlaylistTracks: (
    id: string,
    trackIds: string[],
  ) => Promise<LocalPlaylistRecord | undefined>;

  toPlayerTrack: (track: LocalTrackMeta) => Track;
}

const LocalLibraryContext = createContext<
  LocalLibraryContextType | undefined
>(undefined);

function stripBlob(record: {
  blob: Blob;
} & LocalTrackMeta): LocalTrackMeta {
  const { blob: _blob, ...meta } = record;
  return meta;
}

export function LocalLibraryProvider({ children }: { children: ReactNode }) {
  const [tracks, setTracks] = useState<LocalTrackMeta[]>([]);
  const [playlists, setPlaylists] = useState<LocalPlaylistRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [storageUsed, setStorageUsed] = useState(0);
  const [storageQuota, setStorageQuota] = useState<number | null>(null);
  const hasLoadedRef = useRef(false);

  const { user, isAuthenticated } = useAuth();
  const { isOnline } = useOffline();
  const [publishJobs, setPublishJobs] = useState<PublishJob[]>([]);
  const [isPublishQueuePaused, setIsPublishQueuePaused] = useState(
    () => localStorage.getItem("museWavePublishQueuePaused") === "true",
  );
  const [isPublishQueueRunning, setIsPublishQueueRunning] = useState(false);
  const queueRunningRef = useRef(false);
  const queueRunAgainRef = useRef(false);
  const queueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queuePausedRef = useRef(isPublishQueuePaused);
  const queueArtist =
    user?.displayName || user?.display_name || user?.username || "Artist";
  const queueContextRef = useRef({
    userId: user?.id ?? "",
    artist: queueArtist,
    isOnline,
    isAuthenticated,
  });
  const runQueueRef = useRef<(() => Promise<void>) | null>(null);

  queuePausedRef.current = isPublishQueuePaused;
  queueContextRef.current = {
    userId: user?.id ?? "",
    artist: queueArtist,
    isOnline,
    isAuthenticated,
  };

  const refreshStorage = useCallback(async () => {
    const info = await getStorageInfo();
    setStorageUsed(info.used);
    setStorageQuota(info.quota);
  }, []);

  const refresh = useCallback(async (options?: { broadcast?: boolean }) => {
    // Only the initial load should replace the page with a loading state.
    // Follow-up refreshes (playlist edits, imports, track deletes) update in
    // place so the UI does not flash.
    if (!hasLoadedRef.current) setIsLoading(true);
    try {
      const [nextTracks, nextPlaylists] = await Promise.all([
        getAllLocalTracks(),
        getAllLocalPlaylists(),
      ]);
      setTracks(nextTracks);
      setPlaylists(nextPlaylists);
      setError(null);
      if (options?.broadcast !== false) broadcastLocalLibraryChange();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not read the local library.",
      );
    } finally {
      hasLoadedRef.current = true;
      setIsLoading(false);
    }
  }, []);

  const refreshPublishJobs = useCallback(async () => {
    const jobs = await getPublishJobs();
    setPublishJobs(jobs);
    return jobs;
  }, []);

  useEffect(() => {
    return subscribeLocalLibraryChange(() => {
      void refresh({ broadcast: false });
      void refreshStorage();
      void refreshPublishJobs();
    });
  }, [refresh, refreshPublishJobs, refreshStorage]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== "visible") return;
      void refresh({ broadcast: false });
      void refreshStorage();
      void (async () => {
        await recoverStalePublishJobs();
        await refreshPublishJobs();
        void runQueueRef.current?.();
      })();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, [refresh, refreshPublishJobs, refreshStorage]);

  const runQueue = useCallback(async () => {
    if (queueRunningRef.current) {
      queueRunAgainRef.current = true;
      return;
    }

    const context = queueContextRef.current;
    if (
      queuePausedRef.current ||
      !context.isOnline ||
      !context.isAuthenticated ||
      !context.userId
    ) {
      return;
    }

    if (queueTimerRef.current) {
      clearTimeout(queueTimerRef.current);
      queueTimerRef.current = null;
    }

    queueRunningRef.current = true;
    setIsPublishQueueRunning(true);

    try {
      const summary = await runPublishQueue({
        ...context,
        shouldContinue: () =>
          !queuePausedRef.current &&
          queueContextRef.current.isOnline &&
          queueContextRef.current.isAuthenticated,
      });
      await refreshPublishJobs();
      await refresh();

      if (summary.nextAttemptAt) {
        const delay = Math.max(1000, summary.nextAttemptAt - Date.now());
        queueTimerRef.current = setTimeout(() => {
          queueTimerRef.current = null;
          void runQueueRef.current?.();
        }, delay);
      }
    } catch (queueError) {
      console.error("[publishQueue] run failed", queueError);
    } finally {
      queueRunningRef.current = false;
      setIsPublishQueueRunning(false);
      if (queueRunAgainRef.current) {
        queueRunAgainRef.current = false;
        void runQueueRef.current?.();
      }
    }
  }, [refresh, refreshPublishJobs]);

  useEffect(() => {
    runQueueRef.current = runQueue;
  }, [runQueue]);

  useEffect(() => {
    let cancelled = false;
    const recover = async () => {
      await recoverStalePublishJobs();
      if (cancelled) return;
      await refreshPublishJobs();
      if (!cancelled) void runQueueRef.current?.();
    };
    void recover();
    // A reload can happen while a job is still marked running. Give any
    // active upload a chance to refresh its heartbeat before recovering it.
    const staleTimer = setTimeout(
      () => void recover(),
      STALE_RUNNING_MS + 1_000,
    );
    return () => {
      cancelled = true;
      clearTimeout(staleTimer);
      if (queueTimerRef.current) {
        clearTimeout(queueTimerRef.current);
        queueTimerRef.current = null;
      }
    };
  }, [refreshPublishJobs]);

  useEffect(() => {
    if (!isPublishQueuePaused) void runQueueRef.current?.();
  }, [isAuthenticated, isOnline, isPublishQueuePaused, user?.id]);

  const {
    items: importItems,
    summary: importSummary,
    isImporting,
    progressPercent: importPercent,
    importFiles: runImport,
    cancel: cancelImport,
    reset: resetImport,
  } = useLocalImport({
    onComplete: () => {
      void refresh();
      void refreshStorage();
    },
  });

  useEffect(() => {
    void refresh({ broadcast: false });
    void refreshStorage();
    void requestPersistentStorage();
  }, [refresh, refreshStorage]);

  const importFiles = useCallback(
    async (files: File[] | FileList) => {
      // Best-effort persistence request must happen inside the user gesture
      // that selected the files.
      await requestPersistentStorage();
      return runImport(files);
    },
    [runImport],
  );

  const localTrackIds = useMemo(
    () => new Set(tracks.map((track) => track.id)),
    [tracks],
  );

  const hasLocalTrack = useCallback(
    (id: string) => localTrackIds.has(id),
    [localTrackIds],
  );

  const updateTrack = useCallback(
    async (id: string, patch: LocalTrackPatch) => {
      const updated = await updateLocalTrack(id, patch);
      await refresh();
      return updated ? stripBlob(updated) : undefined;
    },
    [refresh],
  );

  const deleteTrack = useCallback(
    async (id: string) => {
      await deleteLocalTrack(id);
      // The audio URL may still be held by a playing/preloading element.
      releaseBlobUrl(id);
      await Promise.all([refresh(), refreshStorage(), refreshPublishJobs()]);
    },
    [refresh, refreshPublishJobs, refreshStorage],
  );

  const reorderTracks = useCallback(
    async (trackIds: string[]) => {
      await reorderLocalTracks(trackIds);
      await refresh();
    },
    [refresh],
  );

  const createPlaylist = useCallback(
    async (name: string, description?: string) => {
      const playlist = await createLocalPlaylist({ name, description });
      await refresh();
      return playlist;
    },
    [refresh],
  );

  const updatePlaylist = useCallback(
    async (id: string, patch: LocalPlaylistPatch) => {
      const playlist = await updateLocalPlaylist(id, patch);
      await refresh();
      return playlist;
    },
    [refresh],
  );

  const deletePlaylist = useCallback(
    async (id: string) => {
      await deleteLocalPlaylist(id);
      await Promise.all([refresh(), refreshPublishJobs()]);
    },
    [refresh, refreshPublishJobs],
  );

  const addTracksToPlaylist = useCallback(
    async (id: string, trackIds: string[]) => {
      const playlist = await addTracksToLocalPlaylist(id, trackIds);
      await refresh();
      return playlist;
    },
    [refresh],
  );

  const removeTrackFromPlaylist = useCallback(
    async (id: string, trackId: string) => {
      const playlist = await removeTrackFromLocalPlaylist(id, trackId);
      await refresh();
      return playlist;
    },
    [refresh],
  );

  const reorderPlaylistTracks = useCallback(
    async (id: string, trackIds: string[]) => {
      const playlist = await reorderLocalPlaylist(id, trackIds);
      await refresh();
      return playlist;
    },
    [refresh],
  );

  const queueTrackPush = useCallback(
    async (trackId: string, options: PublishJobOptions) => {
      await createPublishJob({
        kind: "track",
        localId: trackId,
        options,
      });
      await updateLocalTrackPublish(trackId, {
        status: "queued",
        error: undefined,
      });
      await Promise.all([refreshPublishJobs(), refresh()]);
      void runQueueRef.current?.();
    },
    [refresh, refreshPublishJobs],
  );

  const queuePlaylistPush = useCallback(
    async (playlistId: string, options: PublishJobOptions) => {
      await createPublishJob({
        kind: "playlist",
        localId: playlistId,
        options,
      });
      await updateLocalPlaylistPublish(playlistId, {
        status: "queued",
        error: undefined,
      });
      await Promise.all([refreshPublishJobs(), refresh()]);
      void runQueueRef.current?.();
    },
    [refresh, refreshPublishJobs],
  );

  const retryPublishJob = useCallback(
    async (jobId: string) => {
      const job = publishJobs.find((item) => item.id === jobId);
      if (!job) return;
      await updatePublishJob(jobId, {
        status: "pending",
        nextAttemptAt: undefined,
        lastError: undefined,
      });
      if (job.kind === "track") {
        await updateLocalTrackPublish(job.localId, {
          status: "queued",
          error: undefined,
        });
      } else {
        await updateLocalPlaylistPublish(job.localId, {
          status: "queued",
          error: undefined,
        });
      }
      await Promise.all([refreshPublishJobs(), refresh()]);
      void runQueueRef.current?.();
    },
    [publishJobs, refresh, refreshPublishJobs],
  );

  const cancelPublishJob = useCallback(
    async (jobId: string) => {
      const job = publishJobs.find((item) => item.id === jobId);
      await deletePublishJob(jobId);
      if (job) {
        if (job.kind === "track") {
          await updateLocalTrackPublish(job.localId, {
            status: "local",
            error: undefined,
          });
        } else {
          await updateLocalPlaylistPublish(job.localId, {
            status: "local",
            error: undefined,
          });
        }
      }
      await Promise.all([refreshPublishJobs(), refresh()]);
    },
    [publishJobs, refresh, refreshPublishJobs],
  );

  const pausePublishQueue = useCallback(() => {
    setIsPublishQueuePaused(true);
    localStorage.setItem("museWavePublishQueuePaused", "true");
    if (queueTimerRef.current) {
      clearTimeout(queueTimerRef.current);
      queueTimerRef.current = null;
    }
  }, []);

  const resumePublishQueue = useCallback(() => {
    setIsPublishQueuePaused(false);
    localStorage.removeItem("museWavePublishQueuePaused");
    void runQueueRef.current?.();
  }, []);

  return (
    <LocalLibraryContext.Provider
      value={{
        tracks,
        playlists,
        isLoading,
        error,
        storageUsed,
        storageQuota,
        importItems,
        importSummary,
        isImporting,
        importPercent,
        importFiles,
        cancelImport,
        resetImport,
        refresh,
        refreshStorage,
        hasLocalTrack,
        publishJobs,
        isPublishQueuePaused,
        isPublishQueueRunning,
        queueTrackPush,
        queuePlaylistPush,
        retryPublishJob,
        cancelPublishJob,
        pausePublishQueue,
        resumePublishQueue,
        updateTrack,
        deleteTrack,
        reorderTracks,
        createPlaylist,
        updatePlaylist,
        deletePlaylist,
        addTracksToPlaylist,
        removeTrackFromPlaylist,
        reorderPlaylistTracks,
        toPlayerTrack,
      }}
    >
      {children}
    </LocalLibraryContext.Provider>
  );
}

export function useLocalLibrary() {
  const context = useContext(LocalLibraryContext);
  if (context === undefined) {
    throw new Error(
      "useLocalLibrary must be used within a LocalLibraryProvider",
    );
  }
  return context;
}
