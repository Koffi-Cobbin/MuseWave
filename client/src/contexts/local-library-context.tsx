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
  useState,
  type ReactNode,
} from "react";
import type { Track } from "../../../shared/schema";
import type { LocalPlaylistRecord, LocalTrackMeta } from "@/lib/offlineDb";
import {
  deleteLocalTrack,
  getAllLocalPlaylists,
  getAllLocalTracks,
  reorderLocalTracks,
  updateLocalTrack,
  type LocalTrackPatch,
} from "@/lib/localLibraryStorage";
import {
  getStorageInfo,
  requestPersistentStorage,
} from "@/lib/offlineStorage";
import { releaseBlobUrl } from "@/lib/blobUrlCache";
import { useLocalImport } from "@/hooks/useLocalImport";
import { toPlayerTrack } from "@/lib/localTrackAdapter";
import type {
  LocalImportProgress,
  LocalImportSummary,
} from "@/lib/localImport";

interface LocalLibraryContextType {
  /** Local tracks, in user-defined order. Audio blobs are stripped. */
  tracks: LocalTrackMeta[];
  /** Local playlists (read-only in Phase 3). */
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

  updateTrack: (
    id: string,
    patch: LocalTrackPatch,
  ) => Promise<LocalTrackMeta | undefined>;
  deleteTrack: (id: string) => Promise<void>;
  reorderTracks: (trackIds: string[]) => Promise<void>;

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

  const refreshStorage = useCallback(async () => {
    const info = await getStorageInfo();
    setStorageUsed(info.used);
    setStorageQuota(info.quota);
  }, []);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const [nextTracks, nextPlaylists] = await Promise.all([
        getAllLocalTracks(),
        getAllLocalPlaylists(),
      ]);
      setTracks(nextTracks);
      setPlaylists(nextPlaylists);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not read the local library.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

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
    void refresh();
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
      await Promise.all([refresh(), refreshStorage()]);
    },
    [refresh, refreshStorage],
  );

  const reorderTracks = useCallback(
    async (trackIds: string[]) => {
      await reorderLocalTracks(trackIds);
      await refresh();
    },
    [refresh],
  );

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
        updateTrack,
        deleteTrack,
        reorderTracks,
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
