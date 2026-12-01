import { describe, expect, it } from "vitest";
import type { LocalTrackMeta } from "./offlineDb";
import { slugifyArtistName, toPlayerTrack } from "./localTrackAdapter";

function makeRecord(
  overrides: Partial<LocalTrackMeta> = {},
): LocalTrackMeta {
  return {
    id: "local_123",
    title: "Song Title",
    artist: "The Artist",
    album: "Album",
    genre: "Indie",
    year: "2026",
    duration: 183,
    size: 4_200_000,
    mimeType: "audio/mpeg",
    format: "mp3",
    coverBlob: null,
    fileName: "song.mp3",
    lastModified: 1_700_000_000_000,
    fingerprint: "song.mp3:4200000:1700000000000",
    addedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    order: 0,
    publish: { status: "local", attempts: 0 },
    ...overrides,
  };
}

describe("toPlayerTrack", () => {
  it("maps a local record to the shared Track shape", () => {
    const track = toPlayerTrack(makeRecord());

    expect(track).toMatchObject({
      id: "local_123",
      userId: "local",
      title: "Song Title",
      artist: "The Artist",
      artistSlug: "the-artist",
      genre: "Indie",
      tags: [],
      audioUrl: "local://local_123",
      audioFileSize: 4_200_000,
      audioDuration: 183,
      audioFormat: "mp3",
      published: false,
      visibility: "private",
      isLocal: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    });
  });

  it("defaults optional metadata without leaking the local blob", () => {
    const track = toPlayerTrack(
      makeRecord({ album: undefined, genre: undefined }),
    );

    expect(track.genre).toBe("");
    expect(track).not.toHaveProperty("blob");
    expect(track).not.toHaveProperty("fileName");
    expect(track).not.toHaveProperty("publish");
  });
});

describe("slugifyArtistName", () => {
  it("normalizes punctuation, casing, and whitespace", () => {
    expect(slugifyArtistName("  The Artist's Band  ")).toBe("the-artists-band");
    expect(slugifyArtistName("AC/DC")).toBe("ac-dc");
    expect(slugifyArtistName("Daft Punk")).toBe("daft-punk");
  });

  it("returns an empty slug when there are no latin characters", () => {
    expect(slugifyArtistName("坂本龍一")).toBe("");
  });
});
