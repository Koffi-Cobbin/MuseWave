import { describe, expect, it, vi } from "vitest";
import type { PublishJob } from "./offlineDb";
import {
  classifyPublishError,
  MAX_PUBLISH_ATTEMPTS,
  recoverStalePublishJobs,
  retryDelayMs,
  runPublishQueue,
  type PublishQueueDeps,
} from "./publishQueue";

const NOW = new Date("2026-01-01T00:00:10.000Z");

function makeJob(overrides: Partial<PublishJob> = {}): PublishJob {
  return {
    id: "job_1",
    kind: "track",
    localId: "local_a",
    status: "pending",
    attempts: 0,
    options: { artist: "Queued Artist", visibility: "private" },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeDeps(jobs: PublishJob[]) {
  let currentJobs = [...jobs];

  const updateJob = vi.fn(
    async (
      id: string,
      patch: Partial<Omit<PublishJob, "id" | "createdAt" | "updatedAt">>,
    ) => {
      currentJobs = currentJobs.map((job) =>
        job.id === id ? { ...job, ...patch } : job,
      );
      return currentJobs.find((job) => job.id === id);
    },
  );
  const deleteJob = vi.fn(async (id: string) => {
    currentJobs = currentJobs.filter((job) => job.id !== id);
  });
  const pushTrack = vi.fn(async () => ({
    remoteTrackId: "remote_a",
    track: {} as never,
  }));
  const pushPlaylist = vi.fn(async () => ({
    remotePlaylistId: "remote_pl",
    playlist: {} as never,
  }));
  const markQueued = vi.fn(async () => undefined);
  const markNeedsVerification = vi.fn(async () => undefined);

  const deps: PublishQueueDeps = {
    getJobs: async () => currentJobs,
    updateJob,
    deleteJob,
    pushTrack,
    pushPlaylist,
    markQueued,
    markNeedsVerification,
    now: () => NOW,
  };

  return {
    deps,
    updateJob,
    deleteJob,
    pushTrack,
    pushPlaylist,
    markQueued,
    markNeedsVerification,
    getJobs: () => currentJobs,
  };
}

const context = {
  userId: "user_1",
  artist: "Account Artist",
  isOnline: true,
  isAuthenticated: true,
};

describe("publishQueue helpers", () => {
  it("classifies auth, permanent, and retryable failures", () => {
    expect(classifyPublishError({ status: 401 })).toBe("auth");
    expect(classifyPublishError({ status: 400 })).toBe("permanent");
    expect(classifyPublishError({ status: 404 })).toBe("permanent");
    expect(classifyPublishError({ status: 429 })).toBe("retry");
    expect(classifyPublishError({ status: 500 })).toBe("retry");
    expect(classifyPublishError(new Error("offline"))).toBe("retry");
  });

  it("uses the configured retry delays and caps at the last delay", () => {
    expect(retryDelayMs(1)).toBe(5_000);
    expect(retryDelayMs(2)).toBe(15_000);
    expect(retryDelayMs(3)).toBe(60_000);
    expect(retryDelayMs(4)).toBe(300_000);
    expect(retryDelayMs(5)).toBe(900_000);
    expect(retryDelayMs(99)).toBe(900_000);
  });
});

describe("runPublishQueue", () => {
  it("processes a track job, then removes it", async () => {
    const job = makeJob();
    const { deps, deleteJob, pushTrack } = makeDeps([job]);

    const summary = await runPublishQueue(context, deps);

    expect(pushTrack).toHaveBeenCalledWith("local_a", {
      userId: "user_1",
      artist: "Queued Artist",
      visibility: "private",
    });
    expect(deleteJob).toHaveBeenCalledWith("job_1");
    expect(summary).toMatchObject({
      processed: 1,
      succeeded: 1,
      failed: 0,
      retried: 0,
      nextAttemptAt: null,
    });
  });

  it("dispatches playlist jobs with their captured options", async () => {
    const job = makeJob({
      kind: "playlist",
      localId: "localpl_1",
      options: { artist: "Playlist Artist", public: true },
    });
    const { deps, pushPlaylist } = makeDeps([job]);

    await runPublishQueue(context, deps);

    expect(pushPlaylist).toHaveBeenCalledWith("localpl_1", {
      userId: "user_1",
      artist: "Playlist Artist",
      public: true,
    });
  });

  it("schedules a retry for a 5xx failure and marks the item queued", async () => {
    const job = makeJob();
    const { deps, updateJob, markQueued } = makeDeps([job]);
    const error = Object.assign(new Error("Server down"), { status: 500 });
    deps.pushTrack = vi.fn(async () => {
      throw error;
    });

    const summary = await runPublishQueue(context, deps);

    expect(updateJob).toHaveBeenCalledWith(
      "job_1",
      expect.objectContaining({
        status: "pending",
        lastError: "Server down",
        nextAttemptAt: "2026-01-01T00:00:15.000Z",
      }),
    );
    expect(markQueued).toHaveBeenCalledWith(job, "Server down");
    expect(summary).toMatchObject({ retried: 1, nextAttemptAt: Date.parse("2026-01-01T00:00:15.000Z") });
  });

  it("fails a 4xx job permanently without retrying", async () => {
    const job = makeJob();
    const { deps, updateJob, markQueued } = makeDeps([job]);
    deps.pushTrack = vi.fn(async () => {
      throw Object.assign(new Error("Bad request"), { status: 400 });
    });

    const summary = await runPublishQueue(context, deps);

    expect(updateJob).toHaveBeenCalledWith("job_1", {
      status: "failed",
      lastError: "Bad request",
    });
    expect(markQueued).not.toHaveBeenCalled();
    expect(summary).toMatchObject({ failed: 1, retried: 0 });
  });

  it("stops on 401 and asks the user to sign in", async () => {
    const job = makeJob();
    const { deps, updateJob } = makeDeps([job]);
    deps.pushTrack = vi.fn(async () => {
      throw Object.assign(new Error("401: Unauthorized"), { status: 401 });
    });

    const summary = await runPublishQueue(context, deps);

    expect(updateJob).toHaveBeenCalledWith("job_1", {
      status: "failed",
      lastError: "Sign in again to continue publishing.",
    });
    expect(summary).toMatchObject({ failed: 1 });
  });

  it("fails after the maximum number of attempts", async () => {
    const job = makeJob({ attempts: MAX_PUBLISH_ATTEMPTS - 1 });
    const { deps, updateJob } = makeDeps([job]);
    deps.pushTrack = vi.fn(async () => {
      throw Object.assign(new Error("Still down"), { status: 503 });
    });

    await runPublishQueue(context, deps);

    expect(updateJob).toHaveBeenCalledWith("job_1", {
      status: "failed",
      lastError: "Still down",
    });
  });

  it("does nothing while offline or signed out", async () => {
    const job = makeJob();
    const { deps, pushTrack } = makeDeps([job]);

    const offline = await runPublishQueue(
      { ...context, isOnline: false },
      deps,
    );
    const signedOut = await runPublishQueue(
      { ...context, isAuthenticated: false },
      deps,
    );

    expect(pushTrack).not.toHaveBeenCalled();
    expect(offline.processed).toBe(0);
    expect(signedOut.processed).toBe(0);
  });
});

describe("recoverStalePublishJobs", () => {
  it("turns interrupted running jobs into needs-verification failures", async () => {
    const job = makeJob({
      status: "running",
      attempts: 1,
      updatedAt: "2025-12-31T23:59:00.000Z",
    });
    const { deps, updateJob, markNeedsVerification } = makeDeps([job]);

    const recovered = await recoverStalePublishJobs(deps);

    expect(recovered).toBe(1);
    expect(updateJob).toHaveBeenCalledWith(
      "job_1",
      expect.objectContaining({
        status: "failed",
        lastError: expect.stringContaining("Needs verification"),
      }),
    );
    expect(markNeedsVerification).toHaveBeenCalledWith(job);
  });

  it("leaves a recently started running job alone", async () => {
    const job = makeJob({
      status: "running",
      attempts: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    const { deps, updateJob, markNeedsVerification } = makeDeps([job]);

    const recovered = await recoverStalePublishJobs(deps);

    expect(recovered).toBe(0);
    expect(updateJob).not.toHaveBeenCalled();
    expect(markNeedsVerification).not.toHaveBeenCalled();
  });
});
