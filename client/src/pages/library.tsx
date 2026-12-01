/**
 * Library — the browser-local music library.
 *
 * Tracks are imported from the user's device into IndexedDB and play through
 * the normal player without a server round-trip. Phase 3 exposes the track
 * list, import flow, storage usage, search/sort, metadata editing, and delete.
 * Local playlist CRUD arrives in Phase 4; existing local playlists are shown
 * read-only here.
 */

import { useMemo, useState } from "react";
import { Link } from "wouter";
import {
  ArrowLeft,
  HardDrive,
  Library as LibraryIcon,
  ListMusic,
  Music2,
  Play,
  Search,
} from "lucide-react";
import { usePlayer } from "@/contexts/player-context";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { ImportButton } from "@/components/library/ImportButton";
import { ImportDropZone } from "@/components/library/ImportDropZone";
import { ImportProgressList } from "@/components/library/ImportProgressList";
import { LocalTrackRow } from "@/components/library/LocalTrackRow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { cn, formatBytes, secondsToTime } from "@/lib/utils";
import type { LocalTrackMeta } from "@/lib/offlineDb";

type LibraryTab = "tracks" | "playlists";
type TrackSort = "custom" | "title" | "artist" | "recent" | "duration";

const SORT_OPTIONS: Array<{ value: TrackSort; label: string }> = [
  { value: "custom", label: "Custom order" },
  { value: "title", label: "Title A–Z" },
  { value: "artist", label: "Artist A–Z" },
  { value: "recent", label: "Recently added" },
  { value: "duration", label: "Longest first" },
];

function matchesSearch(track: LocalTrackMeta, query: string): boolean {
  if (!query) return true;
  return (
    track.title.toLowerCase().includes(query) ||
    track.artist.toLowerCase().includes(query) ||
    (track.album ?? "").toLowerCase().includes(query) ||
    (track.genre ?? "").toLowerCase().includes(query)
  );
}

export default function Library() {
  const {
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
    toPlayerTrack,
  } = useLocalLibrary();
  const { playQueue } = usePlayer();

  const [tab, setTab] = useState<LibraryTab>("tracks");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<TrackSort>("custom");

  const normalizedSearch = search.trim().toLowerCase();

  const filteredTracks = useMemo(() => {
    const list = tracks.filter((track) =>
      matchesSearch(track, normalizedSearch),
    );

    switch (sort) {
      case "title":
        return [...list].sort((a, b) =>
          a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
        );
      case "artist":
        return [...list].sort((a, b) =>
          a.artist.localeCompare(b.artist, undefined, { sensitivity: "base" }),
        );
      case "recent":
        return [...list].sort((a, b) => b.addedAt.localeCompare(a.addedAt));
      case "duration":
        return [...list].sort((a, b) => b.duration - a.duration);
      default:
        return list;
    }
  }, [tracks, normalizedSearch, sort]);

  const filteredPlaylists = useMemo(() => {
    if (!normalizedSearch) return playlists;
    return playlists.filter(
      (playlist) =>
        playlist.name.toLowerCase().includes(normalizedSearch) ||
        (playlist.description ?? "").toLowerCase().includes(normalizedSearch),
    );
  }, [playlists, normalizedSearch]);

  const libraryBytes = useMemo(
    () => tracks.reduce((sum, track) => sum + track.size, 0),
    [tracks],
  );
  const libraryDuration = useMemo(
    () => tracks.reduce((sum, track) => sum + track.duration, 0),
    [tracks],
  );

  const storagePercent =
    storageQuota && storageQuota > 0
      ? Math.min(100, Math.round((storageUsed / storageQuota) * 100))
      : 0;

  const handleImport = (files: File[] | FileList) => {
    void importFiles(files);
  };

  const handlePlayTrack = (index: number) => {
    playQueue(filteredTracks.map(toPlayerTrack), index);
  };

  const handlePlayPlaylist = (trackIds: string[]) => {
    const byId = new Map(tracks.map((track) => [track.id, track]));
    const queue = trackIds
      .map((id) => byId.get(id))
      .filter((track): track is LocalTrackMeta => Boolean(track))
      .map(toPlayerTrack);
    if (queue.length > 0) playQueue(queue, 0);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(100vw_60vh_at_20%_0%,rgba(16,185,129,0.18),transparent_60%),radial-gradient(90vw_70vh_at_80%_10%,rgba(168,85,247,0.14),transparent_62%),radial-gradient(80vw_50vh_at_50%_100%,rgba(34,211,238,0.10),transparent_55%)]">
      <div className="mx-auto w-full max-w-3xl px-2 py-4 pb-44 sm:px-4 sm:py-6 sm:pb-36 lg:py-8 lg:pb-8">
        {/* Header */}
        <header className="mb-6 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link href="/">
              <Button
                variant="secondary"
                size="icon"
                className="shrink-0 border-white/10 bg-white/5 sm:w-auto sm:px-3"
                data-testid="button-library-back-home"
              >
                <ArrowLeft className="h-4 w-4 sm:mr-1.5 sm:h-3.5 sm:w-3.5" />
                <span className="hidden text-sm sm:inline">Home</span>
              </Button>
            </Link>
            <Separator
              orientation="vertical"
              className="hidden h-5 opacity-40 sm:block"
            />
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-br from-emerald-400/30 to-cyan-500/20">
                <LibraryIcon className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="min-w-0">
                <h1
                  className="text-lg font-black tracking-tight sm:text-xl"
                  data-testid="text-library-heading"
                >
                  Library
                </h1>
                <p className="hidden truncate text-[10px] text-muted-foreground sm:block sm:text-xs">
                  {tracks.length} track{tracks.length !== 1 ? "s" : ""} stored
                  on this device
                </p>
              </div>
            </div>
          </div>

          <Link href="/downloads">
            <Button
              variant="outline"
              size="sm"
              className="border-white/10 text-xs"
              data-testid="link-library-downloads"
            >
              Downloads
            </Button>
          </Link>
        </header>

        {/* Storage bar */}
        <div className="glass noise mb-5 rounded-2xl border border-white/10 p-4">
          <div className="mb-2.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <HardDrive className="h-4 w-4 shrink-0" />
            <span className="flex-1">
              {formatBytes(libraryBytes)} in your library
              {storageQuota !== null && storageQuota > 0 && (
                <span className="text-muted-foreground/60">
                  {" "}
                  · {formatBytes(storageUsed)} used of{" "}
                  {formatBytes(storageQuota)}
                </span>
              )}
            </span>
            {storageQuota !== null && storageQuota > 0 && (
              <span className="font-medium tabular-nums text-foreground">
                {storagePercent}%
              </span>
            )}
          </div>
          {storageQuota !== null && storageQuota > 0 && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-500"
                style={{ width: `${storagePercent}%` }}
              />
            </div>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground/70">
            {tracks.length} track{tracks.length !== 1 ? "s" : ""} ·{" "}
            {secondsToTime(libraryDuration)} total
          </p>
        </div>

        {/* Import */}
        <ImportDropZone
          onFiles={handleImport}
          disabled={isImporting}
          className="mb-4 min-h-32"
        >
          <div className="space-y-2">
            <p className="text-sm font-medium">
              {isImporting
                ? "Importing audio…"
                : "Drop audio files here to add them to your library"}
            </p>
            <p className="text-xs text-muted-foreground">
              Files stay on this device. MP3, M4A, AAC, FLAC, OGG, Opus, WAV, or
              WebM.
            </p>
            <ImportButton
              onFiles={handleImport}
              disabled={isImporting}
              size="sm"
              label={isImporting ? "Importing…" : "Choose files"}
            />
          </div>
        </ImportDropZone>

        <ImportProgressList
          items={importItems}
          summary={importSummary}
          isImporting={isImporting}
          progressPercent={importPercent}
          onCancel={cancelImport}
          onReset={resetImport}
          className="mb-4"
        />

        {error && (
          <div className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {/* Tabs */}
        <div className="mb-4 flex items-center gap-1 rounded-xl border border-white/10 bg-white/4 p-1">
          <button
            type="button"
            onClick={() => setTab("tracks")}
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition",
              tab === "tracks"
                ? "bg-white/10 text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            data-testid="tab-library-tracks"
          >
            <Music2 className="h-4 w-4" />
            Tracks
            <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] tabular-nums">
              {tracks.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab("playlists")}
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition",
              tab === "playlists"
                ? "bg-white/10 text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            data-testid="tab-library-playlists"
          >
            <ListMusic className="h-4 w-4" />
            Playlists
            <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] tabular-nums">
              {playlists.length}
            </span>
          </button>
        </div>

        {/* Search / sort */}
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={
                tab === "tracks"
                  ? "Search titles, artists, albums…"
                  : "Search local playlists…"
              }
              className="h-9 border-white/10 bg-white/4 pl-9"
              data-testid="input-library-search"
            />
          </div>
          {tab === "tracks" && (
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as TrackSort)}
              className="h-9 rounded-lg border border-white/10 bg-background px-3 text-sm text-foreground outline-none focus:border-primary/50"
              data-testid="select-library-sort"
              aria-label="Sort local tracks"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {isLoading ? (
          <div className="glass noise rounded-2xl border border-white/10 p-10 text-center text-sm text-muted-foreground">
            Loading your library…
          </div>
        ) : tab === "tracks" ? (
          <>
            {filteredTracks.length > 0 && (
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  {filteredTracks.length} track
                  {filteredTracks.length !== 1 ? "s" : ""}
                  {search ? " matching" : ""}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="border-white/10"
                  onClick={() => playQueue(filteredTracks.map(toPlayerTrack), 0)}
                  data-testid="button-play-all-local"
                >
                  <Play className="mr-1 h-3.5 w-3.5 fill-current" />
                  Play All
                </Button>
              </div>
            )}

            {tracks.length === 0 ? (
              <div className="glass noise rounded-2xl border border-white/10 p-10 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-br from-emerald-400/20 to-cyan-500/10">
                  <Music2 className="h-8 w-8 text-muted-foreground/60" />
                </div>
                <h2 className="mb-2 text-base font-semibold">
                  Your library is empty
                </h2>
                <p className="mx-auto max-w-xs text-sm text-muted-foreground">
                  Import audio files above to play them offline. MuseWave stores
                  the files in your browser, not on a server.
                </p>
              </div>
            ) : filteredTracks.length === 0 ? (
              <div className="glass noise rounded-2xl border border-white/10 p-8 text-center text-sm text-muted-foreground">
                No tracks match “{search}”.
              </div>
            ) : (
              <div
                className="glass noise overflow-hidden rounded-2xl border border-white/10"
                data-testid="library-track-list"
              >
                {filteredTracks.map((track, index) => (
                  <div key={track.id}>
                    {index > 0 && <Separator className="opacity-[0.07]" />}
                    <LocalTrackRow
                      track={track}
                      index={index}
                      onPlay={handlePlayTrack}
                    />
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            {filteredPlaylists.length === 0 ? (
              <div className="glass noise rounded-2xl border border-white/10 p-10 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-br from-fuchsia-400/20 to-emerald-500/10">
                  <ListMusic className="h-8 w-8 text-muted-foreground/60" />
                </div>
                <h2 className="mb-2 text-base font-semibold">
                  No local playlists yet
                </h2>
                <p className="mx-auto max-w-xs text-sm text-muted-foreground">
                  Local playlist creation and drag-to-reorder arrive in the next
                  phase. Your imported tracks are ready to play now.
                </p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {filteredPlaylists.map((playlist, index) => {
                  const trackCount = playlist.trackIds.length;
                  return (
                    <div
                      key={playlist.id}
                      className="glass noise rounded-2xl border border-white/10 p-4"
                      data-testid={`card-local-playlist-${playlist.id}`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={cn(
                            "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white/80",
                            index % 3 === 0
                              ? "from-emerald-500/40 to-cyan-500/20"
                              : index % 3 === 1
                                ? "from-fuchsia-500/40 to-purple-500/20"
                                : "from-amber-500/40 to-orange-500/20",
                          )}
                        >
                          <ListMusic className="h-6 w-6" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">
                            {playlist.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {trackCount} track{trackCount !== 1 ? "s" : ""} ·
                            local
                          </p>
                        </div>
                      </div>
                      {playlist.description && (
                        <p className="mt-3 line-clamp-2 text-xs text-muted-foreground">
                          {playlist.description}
                        </p>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-4 w-full border-white/10"
                        disabled={trackCount === 0}
                        onClick={() => handlePlayPlaylist(playlist.trackIds)}
                        data-testid={`button-play-local-playlist-${playlist.id}`}
                      >
                        <Play className="mr-1 h-3.5 w-3.5 fill-current" />
                        Play playlist
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
