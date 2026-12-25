import { describe, expect, it } from "vitest";
import { getTrackDisplayArtist } from "./trackDisplay";

describe("getTrackDisplayArtist", () => {
  it("prefers the original artist when available", () => {
    expect(
      getTrackDisplayArtist({
        artist: "Uploader",
        originalArtist: "Original Performer",
      }),
    ).toBe("Original Performer");
  });

  it("falls back to the normal artist when original artist is missing or blank", () => {
    expect(getTrackDisplayArtist({ artist: "Uploader" })).toBe("Uploader");
    expect(getTrackDisplayArtist({ artist: "Uploader", originalArtist: "   " })).toBe(
      "Uploader",
    );
    expect(getTrackDisplayArtist({ artist: "Uploader", originalArtist: null })).toBe(
      "Uploader",
    );
  });

  it("accepts a raw snake_case original_artist field", () => {
    expect(
      getTrackDisplayArtist({
        artist: "Uploader",
        original_artist: "Raw Original",
      }),
    ).toBe("Raw Original");
  });
});
