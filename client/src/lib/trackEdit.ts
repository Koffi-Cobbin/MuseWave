/**
 * Shared helpers for editing server tracks.
 *
 * The track update endpoint accepts JSON for metadata and multipart/form-data
 * when a replacement cover is being uploaded.
 */

export type TrackCoverChange =
  | { kind: "keep" }
  | { kind: "replace"; blob: Blob }
  | { kind: "remove" };

export interface OnlineTrackEditPayload {
  title: string;
  genre: string;
  description: string;
  visibility: "public" | "private";
}

export function coverFileName(blob: Blob): string {
  const type = blob.type.toLowerCase();
  if (type.includes("png")) return "cover.png";
  if (type.includes("webp")) return "cover.webp";
  return "cover.jpg";
}

export function buildOnlineTrackEditFormData(
  payload: OnlineTrackEditPayload,
  cover: Blob,
): FormData {
  const formData = new FormData();
  formData.append("title", payload.title);
  formData.append("genre", payload.genre);
  formData.append("description", payload.description);
  formData.append("visibility", payload.visibility);
  formData.append("cover_file", cover, coverFileName(cover));
  return formData;
}

export function buildOnlineTrackEditJson(
  payload: OnlineTrackEditPayload,
  coverChange: TrackCoverChange,
): Record<string, unknown> {
  const body: Record<string, unknown> = { ...payload };
  if (coverChange.kind === "remove") {
    body.coverUrl = null;
  }
  return body;
}
