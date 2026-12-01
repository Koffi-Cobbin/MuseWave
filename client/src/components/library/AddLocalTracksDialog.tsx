/**
 * AddLocalTracksDialog — pick imported tracks to append to a local playlist.
 *
 * The dialog only offers tracks that are not already in the playlist. Storage
 * still deduplicates defensively.
 */

import { useEffect, useMemo, useState } from "react";
import { Loader2, Music2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { useTrackCover } from "@/hooks/useTrackCover";
import { useToast } from "@/hooks/use-toast";
import { cn, secondsToTime } from "@/lib/utils";
import type { Track } from "@shared/schema";
import type { LocalPlaylistRecord, LocalTrackMeta } from "@/lib/offlineDb";

interface AddLocalTracksDialogProps {
  playlist: LocalPlaylistRecord;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded?: (playlist: LocalPlaylistRecord) => void;
}

interface CandidateRowProps {
  track: LocalTrackMeta;
  checked: boolean;
  onToggle: (trackId: string) => void;
  toPlayerTrack: (track: LocalTrackMeta) => Track;
}

function CandidateRow({
  track,
  checked,
  onToggle,
  toPlayerTrack,
}: CandidateRowProps) {
  const coverUrl = useTrackCover(toPlayerTrack(track));

  return (
    <label
      className={cn(
        "flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition",
        checked
          ? "border-primary/40 bg-primary/10"
          : "border-white/8 bg-white/[0.02] hover:bg-white/5",
      )}
      data-testid={`row-add-local-track-${track.id}`}
    >
      <Checkbox
        checked={checked}
        onCheckedChange={() => onToggle(track.id)}
        aria-label={`Select ${track.title}`}
      />
      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-white/10">
        {coverUrl ? (
          <img src={coverUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-500/15 to-fuchsia-500/10">
            <Music2 className="h-4 w-4 text-muted-foreground/60" />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{track.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {track.artist}
          {track.album ? ` · ${track.album}` : ""}
        </p>
      </div>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
        {secondsToTime(track.duration)}
      </span>
    </label>
  );
}

export function AddLocalTracksDialog({
  playlist,
  open,
  onOpenChange,
  onAdded,
}: AddLocalTracksDialogProps) {
  const { tracks, addTracksToPlaylist, toPlayerTrack } = useLocalLibrary();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [isAdding, setIsAdding] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSearch("");
    setSelected(new Set());
  }, [open, playlist.id]);

  const candidates = useMemo(() => {
    const existing = new Set(playlist.trackIds);
    return tracks.filter((track) => !existing.has(track.id));
  }, [playlist.trackIds, tracks]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return candidates;
    return candidates.filter(
      (track) =>
        track.title.toLowerCase().includes(query) ||
        track.artist.toLowerCase().includes(query) ||
        (track.album ?? "").toLowerCase().includes(query),
    );
  }, [candidates, search]);

  const toggle = (trackId: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected((previous) => {
      const allSelected =
        filtered.length > 0 && filtered.every((track) => previous.has(track.id));
      if (allSelected) {
        const next = new Set(previous);
        filtered.forEach((track) => next.delete(track.id));
        return next;
      }
      return new Set([
        ...Array.from(previous),
        ...filtered.map((track) => track.id),
      ]);
    });
  };

  const handleAdd = async () => {
    if (selected.size === 0) return;
    setIsAdding(true);
    try {
      const trackIds = Array.from(selected);
      const updated = await addTracksToPlaylist(playlist.id, trackIds);
      if (!updated) throw new Error("Playlist not found.");
      toast({
        title: "Tracks added",
        description: `${trackIds.length} track${trackIds.length !== 1 ? "s" : ""} added to ${updated.name}.`,
      });
      onOpenChange(false);
      onAdded?.(updated);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Could not add tracks",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setIsAdding(false);
    }
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((track) => selected.has(track.id));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-sm:w-[calc(100%-1.5rem)] sm:mx-0 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add tracks</DialogTitle>
          <DialogDescription>
            Choose imported tracks for "{playlist.name}".
          </DialogDescription>
        </DialogHeader>

        {candidates.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-10 text-center">
            <Music2 className="mx-auto mb-3 h-8 w-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              {tracks.length === 0
                ? "Import some audio first, then come back to build this playlist."
                : "Every track in your library is already in this playlist."}
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search your library…"
                  className="pl-9"
                  data-testid="input-search-add-local-tracks"
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={toggleAll}
                disabled={filtered.length === 0}
              >
                {allFilteredSelected ? "Clear" : "Select all"}
              </Button>
            </div>

            <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {filtered.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No tracks match "{search}".
                </p>
              ) : (
                filtered.map((track) => (
                  <CandidateRow
                    key={track.id}
                    track={track}
                    checked={selected.has(track.id)}
                    onToggle={toggle}
                    toPlayerTrack={toPlayerTrack}
                  />
                ))
              )}
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <p className="text-xs text-muted-foreground">
                {selected.size} selected
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={isAdding}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleAdd}
                  disabled={isAdding || selected.size === 0}
                  data-testid="button-confirm-add-local-tracks"
                >
                  {isAdding && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Add {selected.size > 0 ? selected.size : ""}
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
