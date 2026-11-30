import { describe, expect, it } from "vitest";
import {
  AUDIO_ACCEPT_ATTRIBUTE,
  getFileExtension,
  isSupportedAudioFileName,
  parseAudioFile,
  parseFilenameMetadata,
  UnsupportedAudioFileError,
} from "./audioMetadata";

function makeFile(
  name: string,
  content = "audio-bytes",
  type = "audio/mpeg",
): File {
  return new File([content], name, { type, lastModified: 1_700_000_000_000 });
}

describe("filename metadata fallback", () => {
  it("parses track-number, artist, and title", () => {
    expect(parseFilenameMetadata("01 - Artist - Song.mp3")).toEqual({
      artist: "Artist",
      title: "Song",
    });
  });

  it("handles en/em dash separators", () => {
    expect(parseFilenameMetadata("Artist – Song.flac")).toEqual({
      artist: "Artist",
      title: "Song",
    });
    expect(parseFilenameMetadata("Artist — Song.ogg")).toEqual({
      artist: "Artist",
      title: "Song",
    });
  });

  it("falls back to the filename as the title", () => {
    expect(parseFilenameMetadata("Just A Song.mp3")).toEqual({
      artist: "Unknown Artist",
      title: "Just A Song",
    });
    expect(parseFilenameMetadata("no-extension")).toEqual({
      artist: "Unknown Artist",
      title: "no-extension",
    });
  });
});

describe("file validation", () => {
  it("recognises supported extensions case-insensitively", () => {
    expect(isSupportedAudioFileName("song.mp3")).toBe(true);
    expect(isSupportedAudioFileName("song.MP3")).toBe(true);
    expect(isSupportedAudioFileName("song.flac")).toBe(true);
    expect(isSupportedAudioFileName("song.opus")).toBe(true);
    expect(isSupportedAudioFileName("cover.jpg")).toBe(false);
    expect(isSupportedAudioFileName("notes.txt")).toBe(false);
    expect(isSupportedAudioFileName("no-extension")).toBe(false);
  });

  it("exposes an accept attribute containing every supported extension", () => {
    for (const extension of ["mp3", "m4a", "flac", "ogg", "opus", "wav"]) {
      expect(AUDIO_ACCEPT_ATTRIBUTE).toContain(`.${extension}`);
    }
  });

  it("normalises extensions", () => {
    expect(getFileExtension("Song.MP3")).toBe("mp3");
    expect(getFileExtension("no-extension")).toBe("");
  });
});

describe("parseAudioFile", () => {
  it("uses embedded tags, cover art, and tag duration", async () => {
    const file = makeFile("Artist - Song.mp3");

    const result = await parseAudioFile(file, {
      readTags: async () => ({
        common: {
          title: "Tagged Title",
          artist: "Tagged Artist",
          album: "Tagged Album",
          genre: ["Rock"],
          year: 2020,
          picture: [
            {
              data: new Uint8Array([1, 2, 3]),
              format: "image/png",
            },
          ],
        },
        format: { duration: 180.5 },
      }),
      readDuration: async () => 0,
    });

    expect(result).toMatchObject({
      title: "Tagged Title",
      artist: "Tagged Artist",
      album: "Tagged Album",
      genre: "Rock",
      year: "2020",
      duration: 180.5,
      mimeType: "audio/mpeg",
      format: "mp3",
    });
    expect(result.coverBlob).toBeInstanceOf(Blob);
    expect(result.coverBlob?.type).toBe("image/png");
    expect(result.coverBlob?.size).toBe(3);
  });

  it("falls back to filename metadata when tags cannot be read", async () => {
    const file = makeFile("Artist - Song.mp3");

    const result = await parseAudioFile(file, {
      readTags: async () => {
        throw new Error("corrupt tags");
      },
      readDuration: async () => 42,
    });

    expect(result).toMatchObject({
      title: "Song",
      artist: "Artist",
      duration: 42,
      coverBlob: null,
    });
  });

  it("falls back to the audio element duration when tags omit it", async () => {
    const result = await parseAudioFile(makeFile("Song.mp3"), {
      readTags: async () => ({ common: { title: "Song" } }),
      readDuration: async () => 99,
    });

    expect(result.duration).toBe(99);
  });

  it("uses the extension-derived MIME type when the browser reports none", async () => {
    const file = makeFile("Song.flac", "audio-bytes", "");

    const result = await parseAudioFile(file, {
      readTags: async () => ({}),
      readDuration: async () => 10,
    });

    expect(result.mimeType).toBe("audio/flac");
    expect(result.format).toBe("flac");
  });

  it("rejects unsupported extensions before reading tags", async () => {
    let readTagsCalled = false;

    await expect(
      parseAudioFile(makeFile("notes.txt", "text", "text/plain"), {
        readTags: async () => {
          readTagsCalled = true;
          return {};
        },
        readDuration: async () => 0,
      }),
    ).rejects.toBeInstanceOf(UnsupportedAudioFileError);

    expect(readTagsCalled).toBe(false);
  });
});
