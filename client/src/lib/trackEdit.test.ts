import { describe, expect, it } from "vitest";
import {
  buildOnlineTrackEditFormData,
  buildOnlineTrackEditJson,
  coverFileName,
  type OnlineTrackEditPayload,
} from "./trackEdit";

const payload: OnlineTrackEditPayload = {
  title: "Updated title",
  genre: "Afro-soul",
  description: "Updated description",
  visibility: "private",
};

describe("buildOnlineTrackEditFormData", () => {
  it("includes metadata and the replacement cover file", () => {
    const cover = new Blob(["cover-bytes"], { type: "image/png" });
    const formData = buildOnlineTrackEditFormData(payload, cover);

    expect(formData.get("title")).toBe("Updated title");
    expect(formData.get("genre")).toBe("Afro-soul");
    expect(formData.get("description")).toBe("Updated description");
    expect(formData.get("visibility")).toBe("private");

    const uploaded = formData.get("cover_file");
    expect(uploaded).toBeInstanceOf(Blob);
    expect((uploaded as File).name).toBe("cover.png");
  });
});

describe("buildOnlineTrackEditJson", () => {
  it("keeps metadata only when the cover is unchanged", () => {
    expect(buildOnlineTrackEditJson(payload, { kind: "keep" })).toEqual(payload);
  });

  it("clears cover_url when the cover is removed", () => {
    expect(buildOnlineTrackEditJson(payload, { kind: "remove" })).toEqual({
      ...payload,
      coverUrl: null,
    });
  });
});

describe("coverFileName", () => {
  it("uses the image type to choose a stable filename", () => {
    expect(coverFileName(new Blob(["x"], { type: "image/png" }))).toBe(
      "cover.png",
    );
    expect(coverFileName(new Blob(["x"], { type: "image/webp" }))).toBe(
      "cover.webp",
    );
    expect(
      coverFileName(new Blob(["x"], { type: "application/octet-stream" })),
    ).toBe("cover.jpg");
  });
});
