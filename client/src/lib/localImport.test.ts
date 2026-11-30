import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDb, DB_NAME } from "./offlineDb";
import {
  addLocalTrack,
  getAllLocalTracks,
  getLocalTrackBlob,
} from "./localLibraryStorage";
import {
  importLocalFiles,
  makeFileFingerprint,
  type LocalImportProgress,
  type LocalImportSummary,
} from "./localImport";
import type { ParsedAudioMetadata } from "./audioMetadata";

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeFile(
  name: string,
  content = "audio-bytes",
  type = "audio/mpeg",
): File {
  return new File([content], name, {
    type,
    lastModified: 1_700_000_000_000,
  });
}

function fakeParse(file: File): Promise<ParsedAudioMetadata> {
  return Promise.resolve({
    title: file.name.replace(/\.[^.]+$/, ""),
    artist: "Test Artist",
    duration: 12,
    mimeType: file.type || "audio/mpeg",
    format: "mp3",
    coverBlob: null,
  });
}

const noQuota = async () => ({ used: 0, quota: null });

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

// ─── Tests ──────────────────────────────────────────────────────────────────

describe("importLocalFiles", () => {
  it("imports multiple files, reports progress, and persists blobs", async () => {
    const files = [
      makeFile("First Song.mp3", "first-bytes"),
      makeFile("Second Song.flac", "second-bytes", "audio/flac"),
    ];
    const progress: LocalImportProgress[] = [];

    const summary = await importLocalFiles(files, {
      parseFile: fakeParse,
      getStorage: noQuota,
      onProgress: (event) => progress.push(event),
    });

    expect(summary.total).toBe(2);
    expect(summary.imported).toHaveLength(2);
    expect(summary.skipped).toHaveLength(0);
    expect(summary.failed).toHaveLength(0);
    expect(summary.cancelled).toBe(false);

    expect(progress.filter((event) => event.status === "imported")).toHaveLength(
      2,
    );
    expect(progress.slice(0, 2).map((event) => event.status)).toEqual([
      "queued",
      "queued",
    ]);
    expect(progress.some((event) => event.status === "parsing")).toBe(true);
    expect(progress.some((event) => event.status === "saving")).toBe(true);

    const stored = await getAllLocalTracks();
    expect(stored.map((track) => track.title)).toEqual([
      "First Song",
      "Second Song",
    ]);

    const blob = await getLocalTrackBlob(stored[0].id);
    expect(await blob!.text()).toBe("first-bytes");
  });

  it("skips files that are already in the library by fingerprint", async () => {
    const file = makeFile("Duplicate.mp3", "duplicate-bytes");
    await addLocalTrack({
      title: "Duplicate",
      artist: "Test Artist",
      duration: 12,
      size: file.size,
      mimeType: file.type,
      format: "mp3",
      blob: file,
      fileName: file.name,
      lastModified: file.lastModified,
      fingerprint: makeFileFingerprint(file),
    });

    const summary = await importLocalFiles([file], {
      parseFile: fakeParse,
      getStorage: noQuota,
    });

    expect(summary.imported).toHaveLength(0);
    expect(summary.skipped).toHaveLength(1);
    expect(summary.skipped[0].reason).toMatch(/already/i);
    expect(await getAllLocalTracks()).toHaveLength(1);
  });

  it("reports unsupported, empty, and unreadable files without stopping the batch", async () => {
    const files = [
      makeFile("notes.txt", "text", "text/plain"),
      makeFile("empty.mp3", ""),
      makeFile("broken.mp3", "broken"),
      makeFile("good.mp3", "good"),
    ];

    const summary = await importLocalFiles(files, {
      parseFile: async (file) => {
        if (file.name === "broken.mp3") throw new Error("decode failed");
        return fakeParse(file);
      },
      getStorage: noQuota,
    });

    expect(summary.imported).toHaveLength(1);
    expect(summary.imported[0].title).toBe("good");
    expect(summary.failed).toHaveLength(3);
    expect(summary.failed.map((entry) => entry.reason)).toEqual(
      expect.arrayContaining([
        "Unsupported audio format.",
        "File is empty.",
        expect.stringContaining("Could not read this file"),
      ]),
    );
  });

  it("rejects files that exceed the available quota", async () => {
    const file = makeFile("Too Big.mp3", "0123456789"); // 10 bytes

    const summary = await importLocalFiles([file], {
      parseFile: fakeParse,
      getStorage: async () => ({ used: 0, quota: 5 }),
    });

    expect(summary.imported).toHaveLength(0);
    expect(summary.failed).toHaveLength(1);
    expect(summary.failed[0].reason).toMatch(/not enough storage/i);
    expect(await getAllLocalTracks()).toEqual([]);
  });

  it("reserves quota across multiple files in one batch", async () => {
    const files = [
      makeFile("one.mp3", "0123456789"), // 10 bytes
      makeFile("two.mp3", "0123456789"), // 10 bytes
    ];

    const summary = await importLocalFiles(files, {
      parseFile: fakeParse,
      getStorage: async () => ({ used: 0, quota: 15 }),
    });

    expect(summary.imported).toHaveLength(1);
    expect(summary.failed).toHaveLength(1);
    expect(summary.failed[0].file.name).toBe("two.mp3");
  });

  it("stops early when the signal is aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    const summary: LocalImportSummary = await importLocalFiles(
      [makeFile("one.mp3"), makeFile("two.mp3")],
      {
        parseFile: fakeParse,
        getStorage: noQuota,
        signal: controller.signal,
      },
    );

    expect(summary.cancelled).toBe(true);
    expect(summary.imported).toHaveLength(0);
    expect(await getAllLocalTracks()).toEqual([]);
  });

  it("returns an empty summary for an empty selection", async () => {
    const summary = await importLocalFiles([], {
      parseFile: fakeParse,
      getStorage: noQuota,
    });

    expect(summary).toEqual({
      total: 0,
      imported: [],
      skipped: [],
      failed: [],
      cancelled: false,
    });
  });
});

describe("makeFileFingerprint", () => {
  it("combines name, size, and lastModified", () => {
    const file = makeFile("Song.mp3", "abc");
    expect(makeFileFingerprint(file)).toBe(
      `Song.mp3:${file.size}:${file.lastModified}`,
    );
  });
});
