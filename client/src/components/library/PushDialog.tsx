/**
 * PushDialog — confirm and publish one browser-imported track.
 *
 * The local copy stays in IndexedDB after publishing; this dialog only controls
 * the online copy's artist name and visibility.
 */

import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import {
  CheckCircle2,
  CloudUpload,
  Globe,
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
import type { LocalTrackMeta } from "@/lib/offlineDb";
import {
  getPushBlockReason,
  MAX_PUSH_BYTES,
  pushLocalTrack,
} from "@/lib/pushOnline";

interface PushDialogProps {
  track: LocalTrackMeta;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPublished?: (track: LocalTrackMeta) => void;
}

type Visibility = "public" | "private";

export function PushDialog({
  track,
  open,
  onOpenChange,
  onPublished,
}: PushDialogProps) {
  const { user, isAuthenticated } = useAuth();
  const { isOnline } = useOffline();
  const { refresh, queueTrackPush } = useLocalLibrary();
  const { toast } = useToast();

  const defaultArtist = useMemo(
    () =>
      user?.displayName ||
      user?.display_name ||
      user?.username ||
      track.artist,
    [track.artist, user?.displayName, user?.display_name, user?.username],
  );

  const [artist, setArtist] = useState(defaultArtist);
  const [visibility, setVisibility] = useState<Visibility>("private");
  const [isPushing, setIsPushing] = useState(false);
  const [isQueuing, setIsQueuing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishedId, setPublishedId] = useState<string | null>(
    track.publish.remoteTrackId ?? null,
  );

  useEffect(() => {
    if (!open) return;
    setArtist(defaultArtist);
    setVisibility("private");
    setError(track.publish.error ?? null);
    setPublishedId(track.publish.remoteTrackId ?? null);
  }, [
    defaultArtist,
    open,
    track.id,
    track.publish.error,
    track.publish.remoteTrackId,
  ]);

  const isPublished =
    !!publishedId || track.publish.status === "published";
  const pushBlockReason = getPushBlockReason({
    isAuthenticated,
    isOnline,
    size: track.size,
    status: track.publish.status,
  });
  const queueBlockReason = getPushBlockReason({
    isAuthenticated,
    isOnline: true,
    size: track.size,
    status: track.publish.status,
  });
  const formDisabled = isPushing || isQueuing || !!queueBlockReason;

  const handlePush = async () => {
    if (!user) {
      setError("Sign in to publish this track.");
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
      const result = await pushLocalTrack(track.id, {
        userId: user.id,
        artist: trimmedArtist,
        visibility,
      });
      setPublishedId(result.remoteTrackId);
      onPublished?.(result.track);
      await refresh();
      toast({
        title: "Track published",
        description: `"${track.title}" is now on MuseWave.`,
      });
    } catch (pushError) {
      setError(
        pushError instanceof Error
          ? pushError.message
          : "Could not publish this track. Please try again.",
      );
    } finally {
      setIsPushing(false);
    }
  };

  const handleQueue = async () => {
    if (!user) {
      setError("Sign in to publish this track.");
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
      await queueTrackPush(track.id, {
        artist: trimmedArtist,
        visibility,
      });
      toast({
        title: "Queued for publishing",
        description: "This track will publish when you're online.",
      });
      onOpenChange(false);
    } catch (queueError) {
      setError(
        queueError instanceof Error
          ? queueError.message
          : "Could not queue this track. Please try again.",
      );
    } finally {
      setIsQueuing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Push to MuseWave</DialogTitle>
          <DialogDescription>
            Publish a copy to your MuseWave artist page. The local file stays on
            this device for offline playback.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="rounded-xl border border-white/10 bg-white/4 px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{track.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {track.artist}
                </p>
              </div>
              <span className="shrink-0 text-[10px] text-muted-foreground">
                {formatBytes(track.size)} / {formatBytes(MAX_PUSH_BYTES)} max
              </span>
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
                    The local copy is still available in your library.
                  </p>
                  {publishedId && (
                    <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground/70">
                      Track ID: {publishedId}
                    </p>
                  )}
                </div>
              </div>
              <Link
                href="/tracks"
                className="inline-flex text-xs font-medium text-primary hover:underline"
              >
                View in My Tracks
              </Link>
            </div>
          ) : (
            <>
              {queueBlockReason ? (
                <p className="rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">
                  {queueBlockReason}
                </p>
              ) : !isOnline ? (
                <p className="rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">
                  You're offline. Queue this track and it will publish when you
                  reconnect.
                </p>
              ) : null}

              <div className="grid gap-1.5">
                <Label htmlFor="local-push-artist">Artist name</Label>
                <Input
                  id="local-push-artist"
                  value={artist}
                  onChange={(event) => setArtist(event.target.value)}
                  placeholder="Artist name"
                  disabled={formDisabled}
                  data-testid="input-local-push-artist"
                />
                <p className="text-[10px] text-muted-foreground">
                  This is the name shown on your MuseWave artist page.
                </p>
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
                    data-testid="button-local-push-private"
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
                    data-testid="button-local-push-public"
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

        <div className="flex justify-end gap-2 pt-2">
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
                data-testid="button-queue-local-push"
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
                data-testid="button-confirm-local-push"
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
