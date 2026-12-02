/**
 * Local playlist detail — play, edit, reorder, add, and remove imported tracks.
 *
 * Everything on this page is device-local: playback resolves blobs from
 * IndexedDB and no server playlist API is called.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import {
  ArrowLeft,
  CloudUpload,
  GripVertical,
  ListMusic,
  Loader2,
  Music2,
  Pencil,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { AddLocalTracksDialog } from "@/components/library/AddLocalTracksDialog";
import { DeleteLocalPlaylistDialog } from "@/components/library/DeleteLocalPlaylistDialog";
import { LocalPlaylistDialog } from "@/components/library/LocalPlaylistDialog";
import { LocalTrackActionsMenu } from "@/components/library/LocalTrackActionsMenu";
import { PushPlaylistDialog } from "@/components/library/PushPlaylistDialog";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { usePlayer } from "@/contexts/player-context";
import { useTrackCover } from "@/hooks/useTrackCover";
import { useToast } from "@/hooks/use-toast";
import { cn, secondsToTime } from "@/lib/utils";
import type { Track } from "@shared/schema";
import type { LocalTrackMeta } from "@/lib/offlineDb";

interface LocalPlaylistTrackRowProps {
  track: LocalTrackMeta;
  index: number;
  isActive: boolean;
  isTouchDragging: boolean;
  isSavingOrder: boolean;
  onPlay: () => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDragOver: (event: React.DragEvent) => void;
  onDrop: (event: React.DragEvent) => void;
  onDragEnd: () => void;
  onTouchStart: () => void;
  onTouchMove: (event: React.TouchEvent) => void;
  onTouchEnd: () => void;
  onReorderKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
  toPlayerTrack: (track: LocalTrackMeta) => Track;
}

function LocalPlaylistTrackRow({
  track,
  index,
  isActive,
  isTouchDragging,
  isSavingOrder,
  onPlay,
  onRemove,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onReorderKeyDown,
  toPlayerTrack,
}: LocalPlaylistTrackRowProps) {
  const coverUrl = useTrackCover(toPlayerTrack(track));

  return (
    <div
      data-drag-index={index}
      draggable={!isSavingOrder}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={cn(
        "group grid grid-cols-[auto_auto_1fr_auto_auto] items-center gap-2 px-3 py-3 transition-colors",
        isActive ? "bg-primary/8" : "hover:bg-white/5",
        isTouchDragging && "scale-[0.99] opacity-50",
      )}
      data-testid={`row-local-playlist-track-${track.id}`}
    >
      <span
        role="button"
        tabIndex={0}
        className="cursor-grab touch-none select-none rounded text-muted-foreground/30 transition hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 active:cursor-grabbing"
        aria-label={`Reorder ${track.title}. Use the up and down arrow keys.`}
        aria-keyshortcuts="ArrowUp ArrowDown"
        title="Drag to reorder, or use the arrow keys"
        onKeyDown={onReorderKeyDown}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        data-testid={`drag-handle-local-track-${track.id}`}
      >
        <GripVertical className="h-4 w-4" />
      </span>

      <button
        type="button"
        onClick={onPlay}
        className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-white/10"
        aria-label={`Play ${track.title}`}
      >
        {coverUrl ? (
          <img src={coverUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-500/15 to-fuchsia-500/10">
            <Music2 className="h-4 w-4 text-muted-foreground/60" />
          </div>
        )}
        {isActive && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40">
            <div className="flex h-4 items-end gap-[3px]">
              {[1, 2, 3].map((bar) => (
                <div
                  key={bar}
                  className="w-[3px] animate-pulse rounded-sm bg-primary"
                  style={{
                    height: `${[60, 100, 75][bar - 1]}%`,
                    animationDelay: `${bar * 0.15}s`,
                  }}
                />
              ))}
            </div>
          </div>
        )}
      </button>

      <button
        type="button"
        onClick={onPlay}
        className="min-w-0 text-left"
        aria-label={`Play ${track.title}`}
      >
        <p
          className={cn(
            "truncate text-sm font-medium",
            isActive && "text-primary",
          )}
        >
          {track.title}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {track.artist}
          {track.album ? ` · ${track.album}` : ""}
        </p>
      </button>

      <span className="hidden shrink-0 text-xs tabular-nums text-muted-foreground sm:block">
        {secondsToTime(track.duration)}
      </span>

      <div className="flex shrink-0 items-center gap-0.5">
        <LocalTrackActionsMenu track={track} />
        <Button
          variant="ghost"
          size="icon"
          onClick={onRemove}
          className="h-8 w-8 text-muted-foreground hover:text-destructive"
          aria-label={`Remove ${track.title} from playlist`}
          data-testid={`button-remove-local-playlist-track-${track.id}`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

export default function LocalPlaylistDetailPage() {
  const [, params] = useRoute("/library/playlists/:id");
  const [, setLocation] = useLocation();
  const {
    playlists,
    tracks,
    isLoading,
    toPlayerTrack,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
  } = useLocalLibrary();
  const { playQueue, active, isPlaying, setIsPlaying } = usePlayer();
  const { toast } = useToast();

  const playlistId = params?.id;
  const playlist = playlists.find((item) => item.id === playlistId);

  const [editOpen, setEditOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pushOpen, setPushOpen] = useState(false);
  const [trackToRemove, setTrackToRemove] = useState<LocalTrackMeta | null>(
    null,
  );
  const [optimisticIds, setOptimisticIds] = useState<string[] | null>(null);
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [touchDragging, setTouchDragging] = useState<number | null>(null);

  const dragIndex = useRef<number | null>(null);
  const dragOverIndex = useRef<number | null>(null);

  useEffect(() => {
    setOptimisticIds(null);
  }, [playlistId]);

  const orderedIds = optimisticIds ?? playlist?.trackIds ?? [];

  const playlistTracks = useMemo(() => {
    const byId = new Map(tracks.map((track) => [track.id, track]));
    return orderedIds
      .map((id) => byId.get(id))
      .filter((track): track is LocalTrackMeta => Boolean(track));
  }, [orderedIds, tracks]);

  const totalDuration = useMemo(
    () => playlistTracks.reduce((sum, track) => sum + track.duration, 0),
    [playlistTracks],
  );

  const resetDragState = () => {
    dragIndex.current = null;
    dragOverIndex.current = null;
  };

  const performReorder = async (from: number, to: number) => {
    if (!playlist || from === to) return;
    const ids = playlistTracks.map((track) => track.id);
    if (from < 0 || from >= ids.length || to < 0 || to >= ids.length) return;

    const reordered = [...ids];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    setOptimisticIds(reordered);
    setIsSavingOrder(true);
    try {
      await reorderPlaylistTracks(playlist.id, reordered);
    } catch (error) {
      setOptimisticIds(null);
      toast({
        variant: "destructive",
        title: "Could not save track order",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setIsSavingOrder(false);
      setOptimisticIds(null);
    }
  };

  const handleReorderKeyDown = async (
    event: React.KeyboardEvent<HTMLElement>,
    index: number,
  ) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const nextIndex = event.key === "ArrowUp" ? index - 1 : index + 1;
    await performReorder(index, nextIndex);
  };

  const handleDrop = async (event: React.DragEvent) => {
    event.preventDefault();
    const from = dragIndex.current;
    const to = dragOverIndex.current;
    resetDragState();
    if (from === null || to === null) return;
    await performReorder(from, to);
  };

  const handleTouchMove = (event: React.TouchEvent) => {
    const touch = event.touches[0];
    if (!touch) return;
    const element = document.elementFromPoint(touch.clientX, touch.clientY);
    const row = element?.closest("[data-drag-index]") as HTMLElement | null;
    if (row) {
      const index = Number(row.dataset.dragIndex ?? "-1");
      if (index >= 0) dragOverIndex.current = index;
    }
  };

  const handleTouchEnd = async () => {
    const from = dragIndex.current;
    const to = dragOverIndex.current;
    resetDragState();
    setTouchDragging(null);
    if (from === null || to === null) return;
    await performReorder(from, to);
  };

  const handlePlayAll = () => {
    if (playlistTracks.length === 0) return;
    playQueue(playlistTracks.map(toPlayerTrack), 0);
  };

  const handlePlayTrack = (index: number) => {
    const queue = playlistTracks.map(toPlayerTrack);
    const track = queue[index];
    if (!track) return;
    if (active?.id === track.id) {
      setIsPlaying(!isPlaying);
      return;
    }
    playQueue(queue, index);
  };

  const handleRemove = async () => {
    if (!playlist || !trackToRemove) return;
    try {
      await removeTrackFromPlaylist(playlist.id, trackToRemove.id);
      toast({
        title: "Track removed",
        description: `${trackToRemove.title} was removed from ${playlist.name}.`,
      });
      setTrackToRemove(null);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Could not remove track",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
    }
  };

  if (isLoading && !playlist) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!playlist) {
    return (
      <div className="min-h-screen bg-background px-4 py-12">
        <div className="mx-auto max-w-3xl">
          <Link href="/library?tab=playlists">
            <Button variant="outline" size="sm" className="mb-6">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Library
            </Button>
          </Link>
          <div className="rounded-2xl border border-white/10 bg-card p-10 text-center">
            <ListMusic className="mx-auto mb-4 h-10 w-10 text-muted-foreground/40" />
            <h1 className="text-xl font-semibold">Playlist not found</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              It may have been deleted from this device.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(100vw_60vh_at_20%_0%,rgba(16,185,129,0.16),transparent_60%),radial-gradient(90vw_70vh_at_80%_10%,rgba(168,85,247,0.12),transparent_62%)]">
      <div className="mx-auto w-full max-w-3xl px-2 pt-4 pb-44 sm:px-4 sm:pt-6 sm:pb-44 lg:pt-8 lg:pb-[calc(var(--player-bar-height,5rem)+4rem)]">
        <Link href="/library?tab=playlists">
          <Button
            variant="outline"
            size="sm"
            className="mb-5 border-white/10"
            data-testid="button-back-to-local-playlists"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Library
          </Button>
        </Link>

        <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-br from-fuchsia-500/35 to-emerald-500/20 sm:h-32 sm:w-32">
            <ListMusic className="h-12 w-12 text-white/70" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              Local playlist
            </p>
            <h1
              className="mt-1 break-words text-3xl font-black tracking-tight sm:text-4xl"
              data-testid="text-local-playlist-name"
            >
              {playlist.name}
            </h1>
            {playlist.description && (
              <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                {playlist.description}
              </p>
            )}
            <p className="mt-3 text-sm text-muted-foreground">
              {playlistTracks.length} track
              {playlistTracks.length !== 1 ? "s" : ""}
              {totalDuration > 0 && ` · ${secondsToTime(totalDuration)}`}
            </p>
          </div>
        </header>

        <div className="mb-6 flex flex-wrap items-center gap-2">
          <Button
            onClick={handlePlayAll}
            disabled={playlistTracks.length === 0}
            className="glow"
            data-testid="button-play-local-playlist"
          >
            <Play className="mr-2 h-4 w-4 fill-current" />
            Play all
          </Button>
          <Button
            variant="outline"
            onClick={() => setAddOpen(true)}
            className="border-white/10"
            data-testid="button-add-tracks-local-playlist"
          >
            <Plus className="mr-2 h-4 w-4" />
            Add tracks
          </Button>
          <Button
            variant="outline"
            onClick={() => setPushOpen(true)}
            className="border-white/10"
            data-testid="button-push-local-playlist"
          >
            <CloudUpload className="mr-2 h-4 w-4" />
            {playlist.publish.status === "published"
              ? "Published"
              : playlist.publish.status === "queued"
                ? "Queued"
                : playlist.publish.status === "uploading"
                  ? "Publishing…"
                  : "Push to MuseWave"}
          </Button>
          <Button
            variant="outline"
            onClick={() => setEditOpen(true)}
            className="border-white/10"
            data-testid="button-edit-local-playlist"
          >
            <Pencil className="mr-2 h-4 w-4" />
            Edit
          </Button>
          <Button
            variant="ghost"
            onClick={() => setDeleteOpen(true)}
            className="text-muted-foreground hover:text-destructive"
            data-testid="button-delete-local-playlist"
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Delete
          </Button>
        </div>

        {playlistTracks.length === 0 ? (
          <div className="glass noise rounded-2xl border border-white/10 p-10 text-center">
            <Music2 className="mx-auto mb-4 h-10 w-10 text-muted-foreground/40" />
            <h2 className="text-base font-semibold">No tracks yet</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
              Add imported tracks to this playlist. You can reorder them by
              dragging once they are here.
            </p>
            <Button
              onClick={() => setAddOpen(true)}
              className="mt-5 glow"
              data-testid="button-empty-add-tracks"
            >
              <Plus className="mr-2 h-4 w-4" />
              Add tracks
            </Button>
          </div>
        ) : (
          <div
            className="glass noise overflow-hidden rounded-2xl border border-white/10"
            data-testid="local-playlist-track-list"
          >
            {playlistTracks.map((track, index) => (
              <div key={track.id}>
                {index > 0 && <Separator className="opacity-[0.07]" />}
                <LocalPlaylistTrackRow
                  track={track}
                  index={index}
                  isActive={active?.id === track.id}
                  isTouchDragging={touchDragging === index}
                  isSavingOrder={isSavingOrder}
                  onPlay={() => handlePlayTrack(index)}
                  onRemove={() => setTrackToRemove(track)}
                  onDragStart={() => {
                    dragIndex.current = index;
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    dragOverIndex.current = index;
                  }}
                  onDrop={handleDrop}
                  onDragEnd={resetDragState}
                  onTouchStart={() => {
                    dragIndex.current = index;
                    setTouchDragging(index);
                  }}
                  onTouchMove={handleTouchMove}
                  onTouchEnd={handleTouchEnd}
                  onReorderKeyDown={(event) =>
                    void handleReorderKeyDown(event, index)
                  }
                  toPlayerTrack={toPlayerTrack}
                />
              </div>
            ))}
          </div>
        )}

        {isSavingOrder && (
          <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" />
            Saving order…
          </p>
        )}
      </div>

      <LocalPlaylistDialog
        playlist={playlist}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
      <PushPlaylistDialog
        playlist={playlist}
        open={pushOpen}
        onOpenChange={setPushOpen}
      />
      <AddLocalTracksDialog
        playlist={playlist}
        open={addOpen}
        onOpenChange={setAddOpen}
      />
      <DeleteLocalPlaylistDialog
        playlist={playlist}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={() => setLocation("/library?tab=playlists")}
      />

      <AlertDialog
        open={Boolean(trackToRemove)}
        onOpenChange={(open) => {
          if (!open) setTrackToRemove(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove track</AlertDialogTitle>
            <AlertDialogDescription>
              Remove "{trackToRemove?.title}" from "{playlist.name}"? The file
              stays in your library.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={handleRemove}
            data-testid="button-confirm-remove-local-playlist-track"
          >
            Remove
          </Button>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
