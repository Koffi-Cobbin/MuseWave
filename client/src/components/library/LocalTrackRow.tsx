/**
 * LocalTrackRow — one imported track in the `/library` track list.
 *
 * Cover art is resolved from IndexedDB by `useTrackCover`, so imported
 * embedded artwork appears without a server URL.
 */

import { Play, Music2 } from "lucide-react";
import { usePlayer } from "@/contexts/player-context";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { useTrackCover } from "@/hooks/useTrackCover";
import { LocalTrackActionsMenu } from "@/components/library/LocalTrackActionsMenu";
import { cn, formatBytes, secondsToTime } from "@/lib/utils";
import type { LocalTrackMeta } from "@/lib/offlineDb";

interface LocalTrackRowProps {
  track: LocalTrackMeta;
  index: number;
  onPlay: (index: number) => void;
  onTrackDeleted?: (trackId: string) => void;
  onTrackUpdated?: (track: LocalTrackMeta) => void;
}

export function LocalTrackRow({
  track,
  index,
  onPlay,
  onTrackDeleted,
  onTrackUpdated,
}: LocalTrackRowProps) {
  const { active } = usePlayer();
  const { toPlayerTrack } = useLocalLibrary();
  const playerTrack = toPlayerTrack(track);
  const coverUrl = useTrackCover(playerTrack);
  const isActive = active?.id === track.id;

  return (
    <div
      className={cn(
        "group flex items-center gap-2 px-3 py-3 transition-colors",
        isActive ? "bg-primary/8" : "hover:bg-white/5",
      )}
      data-testid={`card-local-track-${track.id}`}
    >
      {/* Cover */}
      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-white/10">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={`${track.title} cover`}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-500/15 to-fuchsia-500/10">
            <Music2 className="h-5 w-5 text-muted-foreground/50" />
          </div>
        )}
        {isActive && (
          <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/40">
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
      </div>

      {/* Info */}
      <div className="min-w-0 flex-1">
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
      </div>

      {/* Duration + size */}
      <div className="hidden shrink-0 flex-col items-end gap-0.5 sm:flex">
        <span className="text-xs tabular-nums text-muted-foreground">
          {secondsToTime(track.duration)}
        </span>
        <span className="text-[10px] text-muted-foreground/60">
          {formatBytes(track.size)}
        </span>
      </div>

      {/* Actions */}
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => onPlay(index)}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary transition hover:bg-primary/25"
          title="Play"
          aria-label={`Play ${track.title}`}
          data-testid={`button-local-play-${track.id}`}
        >
          <Play className="h-3.5 w-3.5 fill-current" />
        </button>
        <LocalTrackActionsMenu
          track={track}
          onTrackDeleted={onTrackDeleted}
          onTrackUpdated={onTrackUpdated}
        />
      </div>
    </div>
  );
}
