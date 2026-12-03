import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDB } from "idb";
import type { Track } from "@shared/schema";
import {
  closeDb,
  DB_NAME,
  getDb,
  type StoredTrack,
} from "./offlineDb";
import {
  addLocalTrack,
  addTracksToLocalPlaylist,
  clearAllLocal,
  createLocalPlaylist,
  createPublishJob,
  deleteLocalPlaylist,
  deleteLocalTrack,
  deletePublishJob,
  getAllLocalPlaylists,
  getAllLocalTracks,
  getLocalPlaylist,
  getLocalTrack,
  getLocalTrackBlob,
  getLocalTrackByFingerprint,
  getPublishJob,
  getPublishJobs,
  getPublishJobsForLocal,
  isLocalTrack,
  isLocalTrackId,
  removeTrackFromLocalPlaylist,
  reorderLocalPlaylist,
  reorderLocalTracks,
  resolvePlayableBlob,
  updateLocalPlaylist,
  updateLocalTrack,
  updateLocalTrackPublish,
  updatePublishJob,
  type AddLocalTrackInput,
} from "./localLibraryStorage";
import { getAllDownloadedTracks, saveTrack } from "./offlineStorage";

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeBlob(text = "audio-bytes", type = "audio/mpeg"): Blob {
  return new Blob([text], { type });
}

function makeInput(
  overrides: Partial<AddLocalTrackInput> = {},
): AddLocalTrackInput {
  return {
    title: "Song",
    artist: "Artist",
    duration: 123,
    size: 11,
    mimeType: "audio/mpeg",
    format: "mp3",
    blob: makeBlob(),
    fileName: "song.mp3",
    lastModified: 1_700_000_000_000,
    fingerprint: "song.mp3:11:1700000000000",
    ...overrides,
  };
}

function makeRemoteTrack(id = "remote-1"): Track {
  return {
    id,
    userId: "user-1",
    title: "Remote Song",
    artist: "Remote Artist",
    artistSlug: "remote-artist",
    genre: "",
    tags: [],
    audioUrl: "https://example.com/audio.mp3",
    audioFileSize: 5,
    audioDuration: 10,
    audioFormat: "mp3",
    published: true,
    visibility: "public",
    plays: 0,
    likes: 0,
    downloads: 0,
    shares: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

async function deleteDatabase(): Promise<void> {
  await closeDb();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  await deleteDatabase();
});

afterEach(async () => {
  await closeDb();
});

// ─── Local tracks ───────────────────────────────────────────────────────────

describe("local tracks", () => {
  it("adds a track with defaults and retrieves its blob", async () => {
    const record = await addLocalTrack(
      makeInput({ coverBlob: makeBlob("cover", "image/jpeg") }),
    );

    expect(record.id.startsWith("local_")).toBe(true);
    expect(record.order).toBe(0);
    expect(record.publish).toEqual({ status: "local", attempts: 0 });

    const blob = await getLocalTrackBlob(record.id);
    expect(blob).toBeInstanceOf(Blob);
    expect(await blob!.text()).toBe("audio-bytes");

    const meta = await getLocalTrack(record.id);
    expect(meta?.title).toBe("Song");
  });

  it("lists tracks without audio blobs, sorted by order then addedAt", async () => {
    const first = await addLocalTrack(
      makeInput({ title: "First", fingerprint: "first" }),
    );
    const second = await addLocalTrack(
      makeInput({ title: "Second", fingerprint: "second" }),
    );

    const all = await getAllLocalTracks();
    expect(all.map((track) => track.title)).toEqual(["First", "Second"]);
    expect(all[0]).not.toHaveProperty("blob");
    expect(all[0].id).toBe(first.id);
    expect(all[1].id).toBe(second.id);
  });

  it("increments order and reorders tracks", async () => {
    const a = await addLocalTrack(
      makeInput({ title: "A", fingerprint: "a" }),
    );
    const b = await addLocalTrack(
      makeInput({ title: "B", fingerprint: "b" }),
    );
    const c = await addLocalTrack(
      makeInput({ title: "C", fingerprint: "c" }),
    );

    expect([a.order, b.order, c.order]).toEqual([0, 1, 2]);

    await reorderLocalTracks([c.id, a.id]);
    const all = await getAllLocalTracks();
    expect(all.map((track) => track.title)).toEqual(["C", "A", "B"]);
  });

  it("finds a track by fingerprint for duplicate detection", async () => {
    const record = await addLocalTrack(makeInput({ fingerprint: "unique" }));

    const found = await getLocalTrackByFingerprint("unique");
    expect(found?.id).toBe(record.id);
    expect(found).not.toHaveProperty("blob");

    expect(await getLocalTrackByFingerprint("missing")).toBeUndefined();
  });

  it("updates metadata and publish state", async () => {
    const record = await addLocalTrack(makeInput());

    const updated = await updateLocalTrack(record.id, {
      title: "Renamed",
      genre: "Rock",
    });
    expect(updated?.title).toBe("Renamed");
    expect(updated?.genre).toBe("Rock");
    expect(updated?.addedAt).toBe(record.addedAt);

    const published = await updateLocalTrackPublish(record.id, {
      status: "published",
      remoteTrackId: "server-track-1",
    });
    expect(published?.publish).toMatchObject({
      status: "published",
      remoteTrackId: "server-track-1",
      attempts: 0,
    });
  });

  it("updates and clears cover art", async () => {
    const record = await addLocalTrack(makeInput());
    const cover = makeBlob("cover-bytes", "image/png");

    const updated = await updateLocalTrack(record.id, { coverBlob: cover });
    expect(updated?.coverBlob).toBe(cover);

    const stored = await getLocalTrack(record.id);
    expect(stored?.coverBlob?.type).toBe("image/png");
    expect(await stored?.coverBlob?.text()).toBe("cover-bytes");

    const cleared = await updateLocalTrack(record.id, { coverBlob: null });
    expect(cleared?.coverBlob).toBeNull();

    const storedAfterClear = await getLocalTrack(record.id);
    expect(storedAfterClear?.coverBlob).toBeNull();
  });

  it("deletes a track and cleans playlist/job references", async () => {
    const a = await addLocalTrack(
      makeInput({ title: "A", fingerprint: "a" }),
    );
    const b = await addLocalTrack(
      makeInput({ title: "B", fingerprint: "b" }),
    );

    const playlist = await createLocalPlaylist({
      name: "Mix",
      trackIds: [a.id, b.id],
    });
    const job = await createPublishJob({ kind: "track", localId: a.id });

    await deleteLocalTrack(a.id);

    expect(await getLocalTrack(a.id)).toBeUndefined();

    const updatedPlaylist = await getLocalPlaylist(playlist.id);
    expect(updatedPlaylist?.trackIds).toEqual([b.id]);

    expect(await getPublishJob(job.id)).toBeUndefined();
    expect(await getPublishJobsForLocal(a.id)).toEqual([]);
  });
});

// ─── Playback resolution ────────────────────────────────────────────────────

describe("resolvePlayableBlob", () => {
  it("resolves local imports", async () => {
    const record = await addLocalTrack(makeInput({ blob: makeBlob("local") }));

    const blob = await resolvePlayableBlob(record.id);
    expect(await blob!.text()).toBe("local");
  });

  it("resolves downloaded server tracks", async () => {
    await saveTrack(makeRemoteTrack("remote-1"), makeBlob("remote"));

    const blob = await resolvePlayableBlob("remote-1");
    expect(await blob!.text()).toBe("remote");
  });

  it("prefers a local import when both stores share an id", async () => {
    const local = await addLocalTrack(
      makeInput({ blob: makeBlob("local-wins") }),
    );
    await saveTrack(
      { ...makeRemoteTrack(local.id) },
      makeBlob("downloaded-loses"),
    );

    const blob = await resolvePlayableBlob(local.id);
    expect(await blob!.text()).toBe("local-wins");
  });

  it("returns undefined for unknown ids", async () => {
    expect(await resolvePlayableBlob("missing")).toBeUndefined();
  });
});

// ─── Local playlists ────────────────────────────────────────────────────────

describe("local playlists", () => {
  it("creates, lists, and updates playlists", async () => {
    const first = await createLocalPlaylist({
      name: "First",
      description: "One",
    });
    // Timestamps have millisecond precision; ensure the second playlist is
    // strictly newer so the "most recently updated first" sort is stable.
    await new Promise((resolve) => setTimeout(resolve, 2));
    const second = await createLocalPlaylist({ name: "Second" });

    expect(first.id.startsWith("localpl_")).toBe(true);
    expect(first.publish).toEqual({ status: "local", attempts: 0 });

    const all = await getAllLocalPlaylists();
    expect(all.map((playlist) => playlist.name)).toEqual(["Second", "First"]);

    const renamed = await updateLocalPlaylist(first.id, { name: "Renamed" });
    expect(renamed?.name).toBe("Renamed");
    expect(renamed?.description).toBe("One");
    expect(second.id).not.toBe(first.id);
  });

  it("adds, deduplicates, reorders, and removes tracks", async () => {
    const a = await addLocalTrack(
      makeInput({ title: "A", fingerprint: "a" }),
    );
    const b = await addLocalTrack(
      makeInput({ title: "B", fingerprint: "b" }),
    );
    const playlist = await createLocalPlaylist({ name: "Mix" });

    await addTracksToLocalPlaylist(playlist.id, [a.id, b.id, a.id]);
    let current = await getLocalPlaylist(playlist.id);
    expect(current?.trackIds).toEqual([a.id, b.id]);

    await reorderLocalPlaylist(playlist.id, [b.id, a.id]);
    current = await getLocalPlaylist(playlist.id);
    expect(current?.trackIds).toEqual([b.id, a.id]);

    await removeTrackFromLocalPlaylist(playlist.id, b.id);
    current = await getLocalPlaylist(playlist.id);
    expect(current?.trackIds).toEqual([a.id]);
  });

  it("deletes a playlist without deleting its tracks", async () => {
    const track = await addLocalTrack(makeInput());
    const playlist = await createLocalPlaylist({
      name: "Mix",
      trackIds: [track.id],
    });

    await deleteLocalPlaylist(playlist.id);

    expect(await getLocalPlaylist(playlist.id)).toBeUndefined();
    expect(await getLocalTrack(track.id)).toBeDefined();
  });
});

// ─── Publish jobs ───────────────────────────────────────────────────────────

describe("publish jobs", () => {
  it("creates, updates, filters, and deletes jobs", async () => {
    const track = await addLocalTrack(makeInput());
    const job = await createPublishJob({ kind: "track", localId: track.id });

    expect(job.id.startsWith("job_")).toBe(true);
    expect(job.status).toBe("pending");

    const running = await updatePublishJob(job.id, { status: "running" });
    expect(running?.status).toBe("running");

    expect(await getPublishJobs("running")).toHaveLength(1);
    expect(await getPublishJobs("failed")).toHaveLength(0);
    expect(await getPublishJobsForLocal(track.id)).toHaveLength(1);

    await deletePublishJob(job.id);
    expect(await getPublishJob(job.id)).toBeUndefined();
  });
});

// ─── Bulk cleanup / isolation ───────────────────────────────────────────────

describe("clearAllLocal", () => {
  it("wipes local data but preserves downloaded server tracks", async () => {
    const track = await addLocalTrack(makeInput());
    await createLocalPlaylist({ name: "Mix", trackIds: [track.id] });
    await createPublishJob({ kind: "track", localId: track.id });
    await saveTrack(makeRemoteTrack("remote-keep"), makeBlob("keep"));

    await clearAllLocal();

    expect(await getAllLocalTracks()).toEqual([]);
    expect(await getAllLocalPlaylists()).toEqual([]);
    expect(await getPublishJobs()).toEqual([]);

    const downloads = await getAllDownloadedTracks();
    expect(downloads.map((entry) => entry.id)).toEqual(["remote-keep"]);
  });
});

// ─── Migration ──────────────────────────────────────────────────────────────

describe("database migration", () => {
  it("upgrades a v1 database without losing downloads", async () => {
    await closeDb();

    const stored: StoredTrack = {
      id: "legacy-download",
      track: makeRemoteTrack("legacy-download"),
      blob: makeBlob("legacy"),
      coverBlob: null,
      savedAt: "2026-01-01T00:00:00.000Z",
      audioUrl: "https://example.com/legacy.mp3",
      order: 0,
    };

    const v1 = await openDB(DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore("tracks", { keyPath: "id" });
        db.createObjectStore("downloads_meta", { keyPath: "trackId" });
      },
    });
    await v1.put("tracks", stored);
    v1.close();

    const db = await getDb();
    expect(db.version).toBe(2);
    expect(db.objectStoreNames.contains("local_tracks")).toBe(true);
    expect(db.objectStoreNames.contains("local_playlists")).toBe(true);
    expect(db.objectStoreNames.contains("publish_jobs")).toBe(true);

    const downloads = await getAllDownloadedTracks();
    expect(downloads.map((entry) => entry.id)).toEqual(["legacy-download"]);

    // The new stores are usable after the upgrade.
    const local = await addLocalTrack(makeInput());
    expect(await getLocalTrack(local.id)).toBeDefined();
  });
});

// ─── ID helpers ─────────────────────────────────────────────────────────────

describe("local ID helpers", () => {
  it("recognises local track ids and objects", () => {
    expect(isLocalTrackId("local_123")).toBe(true);
    expect(isLocalTrackId("localpl_123")).toBe(false);
    expect(isLocalTrackId("remote-123")).toBe(false);

    expect(isLocalTrack({ id: "local_123" })).toBe(true);
    expect(isLocalTrack({ id: "remote-123" })).toBe(false);
  });
});
