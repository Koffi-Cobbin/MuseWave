/**
 * PublishQueuePanel — compact controls for durable push jobs.
 *
 * Rendered on the library page so queued/retrying/failed pushes stay visible
 * without turning the local library into a separate queue screen.
 */

import {
  AlertCircle,
  CloudUpload,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { cn } from "@/lib/utils";
import type { PublishJob } from "@/lib/offlineDb";

function jobStatusLabel(job: PublishJob): string {
  if (job.status === "running") return "Publishing…";
  if (job.status === "failed") return "Needs attention";
  if (job.nextAttemptAt) return "Waiting to retry";
  return "Queued";
}

function jobStatusClass(job: PublishJob): string {
  if (job.status === "failed") {
    return "border-destructive/30 bg-destructive/10 text-destructive";
  }
  if (job.status === "running") {
    return "border-sky-400/20 bg-sky-400/10 text-sky-300";
  }
  return "border-amber-400/20 bg-amber-400/10 text-amber-300";
}

export function PublishQueuePanel() {
  const {
    publishJobs,
    tracks,
    playlists,
    isPublishQueuePaused,
    isPublishQueueRunning,
    retryPublishJob,
    cancelPublishJob,
    pausePublishQueue,
    resumePublishQueue,
  } = useLocalLibrary();

  if (publishJobs.length === 0 && !isPublishQueuePaused) return null;

  const trackNames = new Map(tracks.map((track) => [track.id, track.title]));
  const playlistNames = new Map(
    playlists.map((playlist) => [playlist.id, playlist.name]),
  );

  return (
    <div
      className="glass noise mb-5 rounded-2xl border border-white/10 p-4"
      data-testid="publish-queue-panel"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <CloudUpload className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">Publishing queue</p>
            <p className="truncate text-[10px] text-muted-foreground">
              {publishJobs.length} job{publishJobs.length !== 1 ? "s" : ""}
              {isPublishQueueRunning ? " · processing" : ""}
              {isPublishQueuePaused ? " · paused" : ""}
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 shrink-0 px-2 text-xs"
          onClick={
            isPublishQueuePaused ? resumePublishQueue : pausePublishQueue
          }
          data-testid="button-toggle-publish-queue"
        >
          {isPublishQueuePaused ? (
            <>
              <Play className="mr-1 h-3 w-3" />
              Resume
            </>
          ) : (
            <>
              <Pause className="mr-1 h-3 w-3" />
              Pause
            </>
          )}
        </Button>
      </div>

      <div className="space-y-2">
        {publishJobs.map((job) => {
          const name =
            job.kind === "track"
              ? trackNames.get(job.localId) ?? "Deleted track"
              : playlistNames.get(job.localId) ?? "Deleted playlist";
          const isRunning = job.status === "running";

          return (
            <div
              key={job.id}
              className="flex items-start gap-2 rounded-xl border border-white/8 bg-white/3 px-2.5 py-2"
              data-testid={`publish-job-${job.id}`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <p className="truncate text-xs font-medium">{name}</p>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-medium leading-none",
                      jobStatusClass(job),
                    )}
                  >
                    {jobStatusLabel(job)}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                  {job.kind === "track" ? "Track" : "Playlist"}
                  {job.attempts > 0 ? ` · attempt ${job.attempts}` : ""}
                  {job.lastError ? ` · ${job.lastError}` : ""}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                {job.status === "failed" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground"
                    onClick={() => void retryPublishJob(job.id)}
                    title="Retry"
                    aria-label={`Retry ${name}`}
                    data-testid={`button-retry-publish-${job.id}`}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                )}
                {isRunning && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                )}
                {!isRunning && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    onClick={() => void cancelPublishJob(job.id)}
                    title="Cancel"
                    aria-label={`Cancel ${name}`}
                    data-testid={`button-cancel-publish-${job.id}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {publishJobs.some((job) => job.status === "failed") && (
        <p className="mt-2 flex items-start gap-1.5 text-[10px] text-muted-foreground">
          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
          Failed jobs stay in the queue until you retry or cancel them.
        </p>
      )}
    </div>
  );
}
