/**
 * LocalPlaylistDialog — create or rename a browser-local playlist.
 *
 * Local playlists are stored in IndexedDB, so this dialog never touches the
 * server playlist context. Pass `playlist` to edit an existing record.
 */

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { useToast } from "@/hooks/use-toast";
import type { LocalPlaylistRecord } from "@/lib/offlineDb";

interface LocalPlaylistDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Existing playlist to edit. Omit to create a new one. */
  playlist?: LocalPlaylistRecord;
  onSaved?: (playlist: LocalPlaylistRecord) => void;
}

export function LocalPlaylistDialog({
  open,
  onOpenChange,
  playlist,
  onSaved,
}: LocalPlaylistDialogProps) {
  const { createPlaylist, updatePlaylist } = useLocalLibrary();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const isEditing = Boolean(playlist);

  useEffect(() => {
    if (!open) return;
    setName(playlist?.name ?? "");
    setDescription(playlist?.description ?? "");
  }, [open, playlist?.id]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      toast({ variant: "destructive", title: "Playlist name is required" });
      return;
    }

    setIsSaving(true);
    try {
      const trimmedDescription = description.trim();
      const saved = playlist
        ? await updatePlaylist(playlist.id, {
            name: trimmedName,
            description: trimmedDescription || undefined,
          })
        : await createPlaylist(
            trimmedName,
            trimmedDescription || undefined,
          );
      if (!saved) throw new Error("Playlist not found.");

      toast({
        title: isEditing ? "Playlist updated" : "Playlist created",
        description: saved.name,
      });
      onOpenChange(false);
      onSaved?.(saved);
    } catch (error) {
      toast({
        variant: "destructive",
        title: isEditing ? "Could not update playlist" : "Could not create playlist",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-sm:w-[calc(100%-1.5rem)] sm:mx-0">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Edit local playlist" : "New local playlist"}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Update the name or description. Tracks stay on this device."
              : "Group imported tracks for offline listening. Only this device sees this playlist."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-1.5">
            <Label htmlFor="local-playlist-name">Name</Label>
            <Input
              id="local-playlist-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Late night mix"
              disabled={isSaving}
              autoFocus
              data-testid="input-local-playlist-name"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="local-playlist-description">
              Description (optional)
            </Label>
            <Textarea
              id="local-playlist-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What is this playlist for?"
              rows={3}
              disabled={isSaving}
              data-testid="input-local-playlist-description"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSaving || !name.trim()}
              data-testid="button-save-local-playlist"
            >
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isEditing ? "Save changes" : "Create playlist"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
