/**
 * LocalPlaylistCard — one browser-local playlist in the `/library` grid.
 *
 * The card links to the playlist detail page and owns its edit/delete dialogs
 * so the library page stays focused on layout and search.
 */

import { useMemo, useState } from "react";
import { Link } from "wouter";
import {
  ArrowRight,
  CloudUpload,
  ListMusic,
  MoreVertical,
  Pencil,
  Play,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DeleteLocalPlaylistDialog } from "@/components/library/DeleteLocalPlaylistDialog";
import { LocalPlaylistDialog } from "@/components/library/LocalPlaylistDialog";
import { PushPlaylistDialog } from "@/components/library/PushPlaylistDialog";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { usePlayer } from "@/contexts/player-context";
import { cn, secondsToTime } from "@/lib/utils";
import type { LocalPlaylistRecord } from "@/lib/offlineDb";

interface LocalPlaylistCardProps {
  playlist: LocalPlaylistRecord;
  /** Alternating accent passed from the grid. */
  accentIndex?: number;
  className?: string;
}

function getPlaylistPublishBadge(
  status: LocalPlaylistRecord["publish"]["status"],
) {
  switch (status) {
    case "queued":
      return {
        label: "Queued",
        className: "border-amber-400/20 bg-amber-400/10 text-amber-300",
      };
    case "uploading":
      return {
        label: "Publishing",
        className: "border-sky-400/20 bg-sky-400/10 text-sky-300",
      };
    case "failed":
      return {
        label: "Failed",
        className:
          "border-destructive/30 bg-destructive/10 text-destructive",
      };
    case "published":
      return {
        label: "Published",
        className:
          "border-emerald-400/20 bg-emerald-400/10 text-emerald-300",
      };
    default:
      return null;
  }
}

export function LocalPlaylistCard({
  playlist,
  accentIndex = 0,
  className,
}: LocalPlaylistCardProps) {
  const { tracks, toPlayerTrack } = useLocalLibrary();
  const { playQueue } = usePlayer();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pushOpen, setPushOpen] = useState(false);

  const playlistTracks = useMemo(() => {
    const byId = new Map(tracks.map((track) => [track.id, track]));
    return playlist.trackIds
      .map((id) => byId.get(id))
      .filter((track): track is NonNullable<typeof track> => Boolean(track));
  }, [playlist.trackIds, tracks]);

  const totalDuration = useMemo(
    () => playlistTracks.reduce((sum, track) => sum + track.duration, 0),
    [playlistTracks],
  );
  const publishBadge = getPlaylistPublishBadge(playlist.publish.status);

  const handlePlay = () => {
    if (playlistTracks.length === 0) return;
    playQueue(playlistTracks.map(toPlayerTrack), 0);
  };

  const accent =
    accentIndex % 3 === 0
      ? "from-emerald-500/40 to-cyan-500/20"
      : accentIndex % 3 === 1
        ? "from-fuchsia-500/40 to-purple-500/20"
        : "from-amber-500/40 to-orange-500/20";

  return (
    <div
      className={cn(
        "glass noise flex flex-col rounded-2xl border border-white/10 p-4",
        className,
      )}
      data-testid={`card-local-playlist-${playlist.id}`}
    >
      <div className="flex items-start gap-3">
        <Link
          href={`/library/playlists/${playlist.id}`}
          className="shrink-0"
          aria-label={`Open ${playlist.name}`}
        >
          <div
            className={cn(
              "flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br text-white/80",
              accent,
            )}
          >
            <ListMusic className="h-6 w-6" />
          </div>
        </Link>

        <div className="min-w-0 flex-1">
          <Link
            href={`/library/playlists/${playlist.id}`}
            className="block truncate font-semibold transition hover:text-primary"
          >
            {playlist.name}
          </Link>
          <div className="flex min-w-0 items-center gap-1.5">
            <p className="truncate text-xs text-muted-foreground">
              {playlistTracks.length} track
              {playlistTracks.length !== 1 ? "s" : ""}
              {totalDuration > 0 && ` · ${secondsToTime(totalDuration)}`}
            </p>
            {publishBadge && (
              <span
                className={cn(
                  "shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-medium leading-none",
                  publishBadge.className,
                )}
              >
                {publishBadge.label}
              </span>
            )}
          </div>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground"
              aria-label={`Actions for ${playlist.name}`}
              data-testid={`button-local-playlist-actions-${playlist.id}`}
            >
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => setPushOpen(true)}>
              <CloudUpload className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
              {playlist.publish.status === "published"
                ? "Published"
                : playlist.publish.status === "queued"
                  ? "Queued"
                  : playlist.publish.status === "uploading"
                    ? "Publishing…"
                    : "Push to MuseWave"}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditOpen(true)}>
              <Pencil className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
              Edit details
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="mr-2 h-3.5 w-3.5" />
              Delete playlist
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {playlist.description && (
        <p className="mt-3 line-clamp-2 text-xs text-muted-foreground">
          {playlist.description}
        </p>
      )}

      <div className="mt-4 flex gap-2">
        <Button
          variant="outline"
          size="sm"
          className="flex-1 border-white/10"
          disabled={playlistTracks.length === 0}
          onClick={handlePlay}
          data-testid={`button-play-local-playlist-${playlist.id}`}
        >
          <Play className="mr-1 h-3.5 w-3.5 fill-current" />
          Play
        </Button>
        <Link href={`/library/playlists/${playlist.id}`} className="flex-1">
          <Button variant="ghost" size="sm" className="w-full">
            Open
            <ArrowRight className="ml-1 h-3.5 w-3.5" />
          </Button>
        </Link>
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
      <DeleteLocalPlaylistDialog
        playlist={playlist}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
      />
    </div>
  );
}
