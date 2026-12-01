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
import type { LocalPlaylistRecord, LocalTrackMeta } from "@/lib/offlineDb";
import {
  addTracksToLocalPlaylist,
  createLocalPlaylist,
  deleteLocalPlaylist,
  deleteLocalTrack,
  getAllLocalPlaylists,
  getAllLocalTracks,
  removeTrackFromLocalPlaylist,
  reorderLocalPlaylist,
  reorderLocalTracks,
  updateLocalPlaylist,
  updateLocalTrack,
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

  const refreshStorage = useCallback(async () => {
    const info = await getStorageInfo();
    setStorageUsed(info.used);
    setStorageQuota(info.quota);
  }, []);

  const refresh = useCallback(async () => {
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
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not read the local library.",
      );
    } finally {
      hasLoadedRef.current = true;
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
      await refresh();
    },
    [refresh],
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
