/**
 * DeleteLocalPlaylistDialog — confirm removing a local playlist.
 *
 * Only the playlist record is deleted. Its imported tracks and audio blobs
 * remain in the local library.
 */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { useToast } from "@/hooks/use-toast";
import type { LocalPlaylistRecord } from "@/lib/offlineDb";

interface DeleteLocalPlaylistDialogProps {
  playlist: LocalPlaylistRecord;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}

export function DeleteLocalPlaylistDialog({
  playlist,
  open,
  onOpenChange,
  onDeleted,
}: DeleteLocalPlaylistDialogProps) {
  const { deletePlaylist } = useLocalLibrary();
  const { toast } = useToast();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deletePlaylist(playlist.id);
      toast({
        title: "Playlist deleted",
        description: `"${playlist.name}" was removed from this device.`,
      });
      onOpenChange(false);
      onDeleted?.();
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Could not delete playlist",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete "{playlist.name}"?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes the playlist from this device. The{" "}
            {playlist.trackIds.length} track
            {playlist.trackIds.length !== 1 ? "s" : ""} in it stay in your
            library.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
        <Button
          variant="destructive"
          onClick={handleDelete}
          disabled={isDeleting}
          data-testid="button-confirm-delete-local-playlist"
        >
          {isDeleting ? "Deleting…" : "Delete playlist"}
        </Button>
      </AlertDialogContent>
    </AlertDialog>
  );
}
