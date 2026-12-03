/**
 * LocalTrackActionsMenu — actions for browser-imported tracks.
 *
 * Server-only actions (like, share, download, add to server playlist) are
 * intentionally absent. Local playback, queueing, metadata editing, and
 * deletion are handled entirely on-device.
 */

import { useState } from "react";
import {
  CloudUpload,
  MoreVertical,
  ListEnd,
  ListOrdered,
  Pencil,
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { usePlayer } from "@/contexts/player-context";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { useAuth } from "@/contexts/auth-context";
import { useOffline } from "@/contexts/offline-context";
import { useToast } from "@/hooks/use-toast";
import { TrackEditDialog } from "@/components/tracks/TrackEditDialog";
import { PushDialog } from "@/components/library/PushDialog";
import { getPushBlockReason } from "@/lib/pushOnline";
import type { LocalTrackMeta } from "@/lib/offlineDb";

interface LocalTrackActionsMenuProps {
  track: LocalTrackMeta;
  size?: "default" | "sm" | "lg" | "icon";
  variant?: "default" | "outline" | "ghost" | "secondary" | "destructive";
  onTrackDeleted?: (trackId: string) => void;
  onTrackUpdated?: (track: LocalTrackMeta) => void;
}

export function LocalTrackActionsMenu({
  track,
  size = "sm",
  variant = "ghost",
  onTrackDeleted,
  onTrackUpdated,
}: LocalTrackActionsMenuProps) {
  const { insertNext, addToQueue } = usePlayer();
  const { deleteTrack, toPlayerTrack } = useLocalLibrary();
  const { isAuthenticated } = useAuth();
  const { isOnline } = useOffline();
  const { toast } = useToast();
  const playerTrack = toPlayerTrack(track);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pushOpen, setPushOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const pushBlockReason = getPushBlockReason({
    isAuthenticated,
    isOnline,
    size: track.size,
    status: track.publish.status,
  });
  const canOpenPushDialog =
    track.publish.status === "published" || !pushBlockReason;

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteTrack(track.id);
      toast({
        title: "Removed from library",
        description: `"${track.title}" was deleted from this device.`,
      });
      onTrackDeleted?.(track.id);
      setDeleteOpen(false);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Could not delete track",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant={variant}
            size={size}
            aria-label="Local track actions"
            className="border-transparent focus-visible:ring-0"
            data-testid={`button-local-track-actions-${track.id}`}
          >
            <MoreVertical className="h-3.5 w-3.5" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem
            onClick={() => {
              insertNext(playerTrack);
              toast({ title: "Playing next", description: track.title });
            }}
          >
            <ListEnd className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
            Play next
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              addToQueue(playerTrack);
              toast({ title: "Added to queue", description: track.title });
            }}
          >
            <ListOrdered className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
            Add to queue
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <DropdownMenuItem
            disabled={!canOpenPushDialog}
            onClick={() => setPushOpen(true)}
            data-testid={`menu-local-push-${track.id}`}
          >
            <CloudUpload className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
            {pushBlockReason ?? "Push to MuseWave"}
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <DropdownMenuItem
            onClick={() => setEditOpen(true)}
            data-testid={`menu-local-edit-${track.id}`}
          >
            <Pencil className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
            Edit details
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() => setDeleteOpen(true)}
            data-testid={`menu-local-delete-${track.id}`}
          >
            <Trash2 className="mr-2 h-3.5 w-3.5" />
            Delete from device
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <TrackEditDialog
        mode="local"
        track={track}
        open={editOpen}
        onOpenChange={setEditOpen}
        onSaved={onTrackUpdated}
      />

      <PushDialog
        track={track}
        open={pushOpen}
        onOpenChange={setPushOpen}
        onPublished={onTrackUpdated}
      />

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{track.title}"?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the file from your library and any local playlists.
              The original file on your computer is not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleDelete}
            disabled={isDeleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="button-confirm-local-delete"
          >
            {isDeleting ? "Deleting…" : "Delete"}
          </AlertDialogAction>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
