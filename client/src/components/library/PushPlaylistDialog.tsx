/**
 * PushPlaylistDialog — publish a local playlist and its tracks to MuseWave.
 *
 * Tracks are pushed first, then the playlist is created. The local playlist and
 * audio blobs stay in IndexedDB after publishing.
 */

import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import {
  CheckCircle2,
  CloudUpload,
  Globe,
  ListMusic,
  Loader2,
  Lock,
} from "lucide-react";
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
import { useAuth } from "@/contexts/auth-context";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { useOffline } from "@/contexts/offline-context";
import { useToast } from "@/hooks/use-toast";
import { cn, formatBytes } from "@/lib/utils";
import type { LocalPlaylistRecord } from "@/lib/offlineDb";
import {
  getPushBlockReason,
  MAX_PUSH_BYTES,
  pushLocalPlaylist,
} from "@/lib/pushOnline";

interface PushPlaylistDialogProps {
  playlist: LocalPlaylistRecord;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPublished?: (playlist: LocalPlaylistRecord) => void;
}

type Visibility = "public" | "private";

export function PushPlaylistDialog({
  playlist,
  open,
  onOpenChange,
  onPublished,
}: PushPlaylistDialogProps) {
  const { user, isAuthenticated } = useAuth();
  const { isOnline } = useOffline();
  const { tracks, refresh, queuePlaylistPush } = useLocalLibrary();
  const { toast } = useToast();

  const defaultArtist = useMemo(
    () =>
      user?.displayName ||
      user?.display_name ||
      user?.username ||
      "Artist",
    [user?.displayName, user?.display_name, user?.username],
  );

  const [artist, setArtist] = useState(defaultArtist);
  const [visibility, setVisibility] = useState<Visibility>("private");
  const [isPushing, setIsPushing] = useState(false);
  const [isQueuing, setIsQueuing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishedId, setPublishedId] = useState<string | null>(
    playlist.publish.remotePlaylistId ?? null,
  );

  useEffect(() => {
    if (!open) return;
    setArtist(defaultArtist);
    setVisibility("private");
    setError(playlist.publish.error ?? null);
    setPublishedId(playlist.publish.remotePlaylistId ?? null);
  }, [
    defaultArtist,
    open,
    playlist.id,
    playlist.publish.error,
    playlist.publish.remotePlaylistId,
  ]);

  const playlistTracks = useMemo(() => {
    const byId = new Map(tracks.map((track) => [track.id, track]));
    return playlist.trackIds
      .map((id) => byId.get(id))
      .filter((track): track is NonNullable<typeof track> => Boolean(track));
  }, [playlist.trackIds, tracks]);

  const totalBytes = useMemo(
    () => playlistTracks.reduce((sum, track) => sum + track.size, 0),
    [playlistTracks],
  );
  const maxTrackSize = useMemo(
    () => playlistTracks.reduce((max, track) => Math.max(max, track.size), 0),
    [playlistTracks],
  );
  const missingCount = playlist.trackIds.length - playlistTracks.length;
  const oversized = maxTrackSize > MAX_PUSH_BYTES;

  const isPublished =
    !!publishedId || playlist.publish.status === "published";
  const queueBlockReason =
    playlist.trackIds.length === 0
      ? "Add at least one track before publishing."
      : missingCount > 0
        ? "Some tracks are missing from this device."
        : oversized
          ? "One or more tracks exceed the 10 MB upload limit."
          : getPushBlockReason({
              isAuthenticated,
              isOnline: true,
              size: maxTrackSize,
              status: playlist.publish.status,
            });
  const pushBlockReason =
    queueBlockReason ||
    getPushBlockReason({
      isAuthenticated,
      isOnline,
      size: maxTrackSize,
      status: playlist.publish.status,
    });
  const formDisabled = isPushing || isQueuing || !!queueBlockReason;

  const handlePush = async () => {
    if (!user) {
      setError("Sign in to publish this playlist.");
      return;
    }
    if (pushBlockReason) return;

    const trimmedArtist = artist.trim();
    if (!trimmedArtist) {
      setError("Artist name is required.");
      return;
    }

    setIsPushing(true);
    setError(null);
    try {
      const result = await pushLocalPlaylist(playlist.id, {
        userId: user.id,
        artist: trimmedArtist,
        public: visibility === "public",
      });
      setPublishedId(result.remotePlaylistId);
      onPublished?.(result.playlist);
      await refresh();
      toast({
        title: "Playlist published",
        description: `"${playlist.name}" is now on MuseWave.`,
      });
    } catch (pushError) {
      setError(
        pushError instanceof Error
          ? pushError.message
          : "Could not publish this playlist. Please try again.",
      );
    } finally {
      setIsPushing(false);
    }
  };

  const handleQueue = async () => {
    if (!user) {
      setError("Sign in to publish this playlist.");
      return;
    }
    if (queueBlockReason) return;

    const trimmedArtist = artist.trim();
    if (!trimmedArtist) {
      setError("Artist name is required.");
      return;
    }

    setIsQueuing(true);
    setError(null);
    try {
      await queuePlaylistPush(playlist.id, {
        artist: trimmedArtist,
        public: visibility === "public",
      });
      toast({
        title: "Playlist queued",
        description: "It will publish when you're online.",
      });
      onOpenChange(false);
    } catch (queueError) {
      setError(
        queueError instanceof Error
          ? queueError.message
          : "Could not queue this playlist. Please try again.",
      );
    } finally {
      setIsQueuing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Push playlist to MuseWave</DialogTitle>
          <DialogDescription>
            Publish this playlist and its tracks to your artist page. Local
            copies stay on this device.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="rounded-xl border border-white/10 bg-white/4 px-3 py-2.5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-fuchsia-500/30 to-emerald-500/20">
                <ListMusic className="h-4 w-4 text-white/70" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{playlist.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {playlist.trackIds.length} track
                  {playlist.trackIds.length !== 1 ? "s" : ""}
                  {totalBytes > 0 && ` · ${formatBytes(totalBytes)}`}
                </p>
              </div>
            </div>
          </div>

          {isPublished ? (
            <div className="space-y-3 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-3">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-emerald-300">
                    Published to MuseWave
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    The local playlist and tracks are still available offline.
                  </p>
                  {publishedId && (
                    <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground/70">
                      Playlist ID: {publishedId}
                    </p>
                  )}
                </div>
              </div>
              {publishedId && (
                <Link
                  href={`/playlists/${publishedId}`}
                  className="inline-flex text-xs font-medium text-primary hover:underline"
                >
                  View published playlist
                </Link>
              )}
            </div>
          ) : (
            <>
              {queueBlockReason ? (
                <p className="rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">
                  {queueBlockReason}
                </p>
              ) : !isOnline ? (
                <p className="rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">
                  You're offline. Queue this playlist and it will publish when
                  you reconnect.
                </p>
              ) : null}

              <div className="grid gap-1.5">
                <Label htmlFor="local-push-playlist-artist">Artist name</Label>
                <Input
                  id="local-push-playlist-artist"
                  value={artist}
                  onChange={(event) => setArtist(event.target.value)}
                  placeholder="Artist name"
                  disabled={formDisabled}
                  data-testid="input-local-push-playlist-artist"
                />
              </div>

              <div className="grid gap-1.5">
                <Label>Visibility</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibility("private")}
                    aria-pressed={visibility === "private"}
                    disabled={formDisabled}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition",
                      visibility === "private"
                        ? "border-primary/50 bg-primary/10 text-foreground"
                        : "border-white/10 bg-white/4 text-muted-foreground hover:bg-white/8",
                    )}
                    data-testid="button-local-push-playlist-private"
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      <span className="block font-medium">Private</span>
                      <span className="block text-[10px] text-muted-foreground">
                        Only you
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility("public")}
                    aria-pressed={visibility === "public"}
                    disabled={formDisabled}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition",
                      visibility === "public"
                        ? "border-primary/50 bg-primary/10 text-foreground"
                        : "border-white/10 bg-white/4 text-muted-foreground hover:bg-white/8",
                    )}
                    data-testid="button-local-push-playlist-public"
                  >
                    <Globe className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      <span className="block font-medium">Public</span>
                      <span className="block text-[10px] text-muted-foreground">
                        Everyone
                      </span>
                    </span>
                  </button>
                </div>
              </div>

              {error && (
                <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {error}
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPushing || isQueuing}
          >
            {isPublished ? "Close" : "Cancel"}
          </Button>
          {!isPublished && (
            <>
              <Button
                variant="outline"
                onClick={handleQueue}
                disabled={isPushing || isQueuing || !!queueBlockReason}
                data-testid="button-queue-local-playlist-push"
              >
                {isQueuing ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Queuing…
                  </>
                ) : (
                  "Queue for later"
                )}
              </Button>
              <Button
                onClick={handlePush}
                disabled={isPushing || isQueuing || !!pushBlockReason}
                data-testid="button-confirm-local-playlist-push"
              >
                {isPushing ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Publishing…
                  </>
                ) : (
                  <>
                    <CloudUpload className="mr-2 h-4 w-4" />
                    Push now
                  </>
                )}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
