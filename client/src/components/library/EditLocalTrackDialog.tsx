/**
 * EditLocalTrackDialog — edit metadata for a browser-imported track.
 *
 * The audio and cover blobs are immutable here; only the user-facing fields
 * are patched in IndexedDB.
 */

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { useToast } from "@/hooks/use-toast";
import type { LocalTrackMeta } from "@/lib/offlineDb";

interface EditLocalTrackDialogProps {
  track: LocalTrackMeta;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (track: LocalTrackMeta) => void;
}

export function EditLocalTrackDialog({
  track,
  open,
  onOpenChange,
  onSaved,
}: EditLocalTrackDialogProps) {
  const { updateTrack } = useLocalLibrary();
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [title, setTitle] = useState(track.title);
  const [artist, setArtist] = useState(track.artist);
  const [album, setAlbum] = useState(track.album ?? "");
  const [genre, setGenre] = useState(track.genre ?? "");
  const [year, setYear] = useState(track.year ?? "");

  useEffect(() => {
    if (!open) return;
    setTitle(track.title);
    setArtist(track.artist);
    setAlbum(track.album ?? "");
    setGenre(track.genre ?? "");
    setYear(track.year ?? "");
  }, [open, track.id, track.title, track.artist, track.album, track.genre, track.year]);

  const handleSave = async () => {
    if (!title.trim() || !artist.trim()) {
      toast({
        variant: "destructive",
        title: "Title and artist are required",
      });
      return;
    }

    setIsSaving(true);
    try {
      const updated = await updateTrack(track.id, {
        title: title.trim(),
        artist: artist.trim(),
        album: album.trim() || undefined,
        genre: genre.trim() || undefined,
        year: year.trim() || undefined,
      });
      if (!updated) throw new Error("Track not found.");
      toast({ title: "Track updated", description: updated.title });
      onSaved?.(updated);
      onOpenChange(false);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Could not update track",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit local track</DialogTitle>
          <DialogDescription>
            Update the details shown in your library. The audio file stays on
            this device.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-1.5">
            <Label htmlFor="local-edit-title">Title</Label>
            <Input
              id="local-edit-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Track title"
              data-testid="input-local-edit-title"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="local-edit-artist">Artist</Label>
            <Input
              id="local-edit-artist"
              value={artist}
              onChange={(event) => setArtist(event.target.value)}
              placeholder="Artist name"
              data-testid="input-local-edit-artist"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="local-edit-album">Album</Label>
              <Input
                id="local-edit-album"
                value={album}
                onChange={(event) => setAlbum(event.target.value)}
                placeholder="Optional"
                data-testid="input-local-edit-album"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="local-edit-year">Year</Label>
              <Input
                id="local-edit-year"
                value={year}
                onChange={(event) => setYear(event.target.value)}
                placeholder="Optional"
                data-testid="input-local-edit-year"
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="local-edit-genre">Genre</Label>
            <Input
              id="local-edit-genre"
              value={genre}
              onChange={(event) => setGenre(event.target.value)}
              placeholder="Optional"
              data-testid="input-local-edit-genre"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={isSaving}
            data-testid="button-save-local-track"
          >
            {isSaving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
