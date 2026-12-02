import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import type { LocalTrackRecord, PublishState } from "./offlineDb";
import {
  buildPushTrackFormData,
  getPushBlockReason,
  MAX_PUSH_BYTES,
  pushLocalTrack,
  slugifyArtist,
  type PushTrackDeps,
} from "./pushOnline";

function makeRecord(
  overrides: Partial<LocalTrackRecord> = {},
): LocalTrackRecord {
  return {
    id: "local_test",
    title: "Test Track",
    artist: "Tag Artist",
    album: "Test Album",
    genre: "Hip Hop, Rap",
    year: "2026",
    duration: 123.4,
    size: 1024,
    mimeType: "audio/mpeg",
    format: "mp3",
    blob: new Blob(["audio-bytes"], { type: "audio/mpeg" }),
    coverBlob: null,
    fileName: "test-track.mp3",
    lastModified: 1_700_000_000_000,
    fingerprint: "test-track.mp3:11:1700000000000",
    addedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    order: 0,
    publish: { status: "local", attempts: 0 },
    ...overrides,
  };
}

const options = {
  userId: "user_1",
  artist: "Push Artist",
  visibility: "private" as const,
};

describe("buildPushTrackFormData", () => {
  it("builds the upload contract with local tags and private visibility", () => {
    const formData = buildPushTrackFormData(makeRecord(), options);

    expect(formData.get("user_id")).toBe("user_1");
    expect(formData.get("title")).toBe("Test Track");
    expect(formData.get("artist")).toBe("Push Artist");
    expect(formData.get("original_artist")).toBe("Tag Artist");
    expect(formData.get("artist_slug")).toBe("push-artist");
    expect(JSON.parse(String(formData.get("genre")))).toEqual([
      "Hip Hop",
      "Rap",
    ]);
    expect(JSON.parse(String(formData.get("tags")))).toContain(
      "local:local_test",
    );
    expect(formData.get("audio_file_size")).toBe("1024");
    expect(formData.get("audio_duration")).toBe("123");
    expect(formData.get("audio_format")).toBe("mp3");
    expect(formData.get("published")).toBe("true");
    expect(formData.get("visibility")).toBe("private");
    expect(formData.get("cover_file")).toBeNull();
    expect(formData.get("cover_gradient")).toBeTruthy();
  });

  it("includes the embedded cover when one exists", () => {
    const coverBlob = new Blob(["cover-bytes"], { type: "image/png" });
    const formData = buildPushTrackFormData(
      makeRecord({ coverBlob }),
      options,
    );

    const cover = formData.get("cover_file");
    expect(cover).toBeInstanceOf(Blob);
    expect((cover as File).name).toBe("cover.png");
  });

  it("falls back to Indie when the local genre is empty", () => {
    const formData = buildPushTrackFormData(
      makeRecord({ genre: "" }),
      options,
    );

    expect(JSON.parse(String(formData.get("genre")))).toEqual(["Indie"]);
  });

  it("slugifies the artist name and falls back safely", () => {
    expect(slugifyArtist("  Push Artist!  ")).toBe("push-artist");
    expect(slugifyArtist("!!!")).toBe("artist");
  });
});

describe("getPushBlockReason", () => {
  const ready = {
    isAuthenticated: true,
    isOnline: true,
    size: 1024,
    status: "local" as const,
  };

  it("allows a ready local track", () => {
    expect(getPushBlockReason(ready)).toBeNull();
  });

  it("blocks signed-out, offline, oversized, and published tracks", () => {
    expect(getPushBlockReason({ ...ready, isAuthenticated: false })).toBe(
      "Sign in to publish",
    );
    expect(getPushBlockReason({ ...ready, isOnline: false })).toBe(
      "Connect to publish",
    );
    expect(
      getPushBlockReason({ ...ready, size: MAX_PUSH_BYTES + 1 }),
    ).toBe("File exceeds 10 MB");
    expect(
      getPushBlockReason({ ...ready, status: "published" }),
    ).toBe("Published");
  });
});

describe("pushLocalTrack", () => {
  it("marks the track uploading then published and keeps the local blob", async () => {
    const record = makeRecord();
    const updates: Array<Partial<PublishState>> = [];
    const savePublish = vi.fn(
      async (_id: string, patch: Partial<PublishState>) => {
        updates.push(patch);
        return {
          ...record,
          publish: { ...record.publish, ...patch },
        };
      },
    );
    const upload = vi.fn(async () => ({ id: "remote_track_1" }));

    const result = await pushLocalTrack(record.id, options, {
      loadTrack: async () => record,
      savePublish,
      upload,
    });

    expect(result.remoteTrackId).toBe("remote_track_1");
    expect(updates.map((patch) => patch.status)).toEqual([
      "uploading",
      "published",
    ]);
    expect(updates[1].remoteTrackId).toBe("remote_track_1");
    expect(upload).toHaveBeenCalledOnce();
    expect(record.blob).toBeInstanceOf(Blob);
  });

  it("marks the track failed when the upload fails", async () => {
    const record = makeRecord();
    const savePublish = vi.fn(
      async (_id: string, patch: Partial<PublishState>) => ({
        ...record,
        publish: { ...record.publish, ...patch },
      }),
    );
    const upload = vi.fn(async () => {
      throw new Error("Network down");
    });

    await expect(
      pushLocalTrack(record.id, options, {
        loadTrack: async () => record,
        savePublish,
        upload,
      }),
    ).rejects.toThrow("Network down");

    const lastPatch =
      savePublish.mock.calls[savePublish.mock.calls.length - 1][1];
    expect(lastPatch).toMatchObject({
      status: "failed",
      error: "Network down",
    });
  });

  it("returns the existing remote ID instead of creating a duplicate", async () => {
    const record = makeRecord({
      publish: {
        status: "published",
        remoteTrackId: "remote_existing",
        attempts: 1,
      },
    });
    const upload = vi.fn(async () => ({ id: "remote_new" }));
    const deps: PushTrackDeps = {
      loadTrack: async () => record,
      savePublish: vi.fn(),
      upload,
    };

    const result = await pushLocalTrack(record.id, options, deps);

    expect(result.remoteTrackId).toBe("remote_existing");
    expect(upload).not.toHaveBeenCalled();
  });

  it("fails when the local track is missing", async () => {
    await expect(
      pushLocalTrack("missing", options, {
        loadTrack: async () => undefined,
        savePublish: vi.fn(),
        upload: vi.fn(async () => ({ id: "remote_new" })),
      }),
    ).rejects.toThrow("Track not found");
  });
});
