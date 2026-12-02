/**
 * Durable publish queue.
 *
 * Jobs are stored in IndexedDB and processed one at a time. The runner is
 * deliberately framework-free so the retry/backoff state machine can be tested
 * without React or network access.
 */

import {
  deletePublishJob,
  getPublishJobs,
  updateLocalPlaylistPublish,
  updateLocalTrackPublish,
  updatePublishJob,
} from "@/lib/localLibraryStorage";
import type { PublishJob } from "@/lib/offlineDb";
import {
  pushLocalPlaylist,
  pushLocalTrack,
  type PushPlaylistResult,
  type PushTrackResult,
} from "@/lib/pushOnline";

export const MAX_PUBLISH_ATTEMPTS = 5;
export const RETRY_DELAYS_MS = [5_000, 15_000, 60_000, 300_000, 900_000];
/** A running job younger than this may still be active in another tab. */
export const STALE_RUNNING_MS = 30_000;
const RUNNING_HEARTBEAT_MS = 10_000;

export type PublishErrorKind = "retry" | "permanent" | "auth";

export function classifyPublishError(error: unknown): PublishErrorKind {
  const status = (error as { status?: number } | null)?.status;
  if (status === 401) return "auth";
  if (
    typeof status === "number" &&
    status >= 400 &&
    status < 500 &&
    status !== 429
  ) {
    return "permanent";
  }
  return "retry";
}

export function retryDelayMs(attempts: number): number {
  const index = Math.min(
    Math.max(attempts - 1, 0),
    RETRY_DELAYS_MS.length - 1,
  );
  return RETRY_DELAYS_MS[index];
}

export interface PublishQueueContext {
  userId: string;
  artist: string;
  isOnline: boolean;
  isAuthenticated: boolean;
  shouldContinue?: () => boolean;
}

export interface PublishQueueDeps {
  getJobs: () => Promise<PublishJob[]>;
  updateJob: typeof updatePublishJob;
  deleteJob: typeof deletePublishJob;
  pushTrack: (
    id: string,
    options: Parameters<typeof pushLocalTrack>[1],
  ) => Promise<PushTrackResult>;
  pushPlaylist: (
    id: string,
    options: Parameters<typeof pushLocalPlaylist>[1],
  ) => Promise<PushPlaylistResult>;
  markQueued: (job: PublishJob, error: string) => Promise<void>;
  markNeedsVerification: (job: PublishJob) => Promise<void>;
  now: () => Date;
}

async function markLocalQueued(
  job: PublishJob,
  error: string,
): Promise<void> {
  if (job.kind === "track") {
    await updateLocalTrackPublish(job.localId, {
      status: "queued",
      error,
    });
  } else {
    await updateLocalPlaylistPublish(job.localId, {
      status: "queued",
      error,
    });
  }
}

async function markLocalNeedsVerification(job: PublishJob): Promise<void> {
  const error =
    "Needs verification — the upload may have completed before it was interrupted.";
  if (job.kind === "track") {
    await updateLocalTrackPublish(job.localId, {
      status: "failed",
      error,
    });
  } else {
    await updateLocalPlaylistPublish(job.localId, {
      status: "failed",
      error,
    });
  }
}

const DEFAULT_DEPS: PublishQueueDeps = {
  getJobs: () => getPublishJobs(),
  updateJob: updatePublishJob,
  deleteJob: deletePublishJob,
  pushTrack: pushLocalTrack,
  pushPlaylist: pushLocalPlaylist,
  markQueued: markLocalQueued,
  markNeedsVerification: markLocalNeedsVerification,
  now: () => new Date(),
};

/** Convert interrupted `running` jobs into explicit verification failures. */
export async function recoverStalePublishJobs(
  deps: Pick<
    PublishQueueDeps,
    "getJobs" | "updateJob" | "markNeedsVerification" | "now"
  > = DEFAULT_DEPS,
): Promise<number> {
  const jobs = await deps.getJobs();
  const now = deps.now().getTime();
  const stale = jobs.filter(
    (job) =>
      job.status === "running" &&
      now - Date.parse(job.updatedAt) > STALE_RUNNING_MS,
  );
  for (const job of stale) {
    await deps.updateJob(job.id, {
      status: "failed",
      lastError:
        "Needs verification — the upload may have completed before it was interrupted.",
    });
    await deps.markNeedsVerification(job);
  }
  return stale.length;
}

export type PublishJobResult = "success" | "retry" | "failed" | "auth";

async function processPublishJob(
  job: PublishJob,
  context: PublishQueueContext,
  deps: PublishQueueDeps,
): Promise<PublishJobResult> {
  const attempts = job.attempts + 1;
  await deps.updateJob(job.id, {
    status: "running",
    attempts,
    lastError: undefined,
    nextAttemptAt: undefined,
  });

  // Keep `updatedAt` fresh so another tab does not mistake a slow upload for
  // an interrupted job and mark it for verification.
  const heartbeat = setInterval(() => {
    void deps.updateJob(job.id, {}).catch(() => undefined);
  }, RUNNING_HEARTBEAT_MS);

  try {
    if (job.kind === "track") {
      await deps.pushTrack(job.localId, {
        userId: context.userId,
        artist: job.options?.artist || context.artist,
        visibility: job.options?.visibility ?? "private",
      });
    } else {
      await deps.pushPlaylist(job.localId, {
        userId: context.userId,
        artist: job.options?.artist || context.artist,
        public: job.options?.public ?? false,
      });
    }
  } catch (error) {
    clearInterval(heartbeat);
    const message =
      error instanceof Error ? error.message : "Publishing failed.";
    const kind = classifyPublishError(error);

    if (kind === "auth") {
      await deps.updateJob(job.id, {
        status: "failed",
        lastError: "Sign in again to continue publishing.",
      });
      return "auth";
    }

    if (kind === "permanent" || attempts >= MAX_PUBLISH_ATTEMPTS) {
      await deps.updateJob(job.id, {
        status: "failed",
        lastError: message,
      });
      return "failed";
    }

    const nextAttemptAt = new Date(
      deps.now().getTime() + retryDelayMs(attempts),
    ).toISOString();
    await deps.updateJob(job.id, {
      status: "pending",
      lastError: message,
      nextAttemptAt,
    });
    await deps.markQueued(job, message);
    return "retry";
  }

  clearInterval(heartbeat);
  // A failed cleanup should not turn a successful publish into a retry.
  await deps.deleteJob(job.id).catch(() => undefined);
  return "success";
}

export interface PublishQueueSummary {
  processed: number;
  succeeded: number;
  failed: number;
  retried: number;
  /** Earliest future retry timestamp, or `null` when nothing is scheduled. */
  nextAttemptAt: number | null;
}

function findNextAttemptAt(jobs: PublishJob[], now: number): number | null {
  const next = jobs
    .filter(
      (job) =>
        job.status === "pending" &&
        job.nextAttemptAt &&
        Date.parse(job.nextAttemptAt) > now,
    )
    .map((job) => Date.parse(job.nextAttemptAt as string))
    .sort((a, b) => a - b)[0];
  return next ?? null;
}

/**
 * Process every due pending job, one at a time.
 *
 * Returns the retry timestamp of the next scheduled job so the caller can set
 * a timer without polling.
 */
export async function runPublishQueue(
  context: PublishQueueContext,
  deps: PublishQueueDeps = DEFAULT_DEPS,
): Promise<PublishQueueSummary> {
  const summary: PublishQueueSummary = {
    processed: 0,
    succeeded: 0,
    failed: 0,
    retried: 0,
    nextAttemptAt: null,
  };

  if (!context.isOnline || !context.isAuthenticated || !context.userId) {
    return summary;
  }

  const now = deps.now().getTime();
  const jobs = await deps.getJobs();
  const due = jobs
    .filter(
      (job) =>
        job.status === "pending" &&
        (!job.nextAttemptAt || Date.parse(job.nextAttemptAt) <= now),
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  for (const job of due) {
    if (context.shouldContinue && !context.shouldContinue()) break;

    const result = await processPublishJob(job, context, deps);
    summary.processed += 1;
    if (result === "success") summary.succeeded += 1;
    else if (result === "retry") summary.retried += 1;
    else summary.failed += 1;
  }

  const remaining = await deps.getJobs();
  summary.nextAttemptAt = findNextAttemptAt(remaining, deps.now().getTime());
  return summary;
}
