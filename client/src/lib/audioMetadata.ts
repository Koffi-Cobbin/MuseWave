/**
 * audioMetadata — extract title/artist/album/genre/year, cover art, and
 * duration from a user-selected audio file.
 *
 * Uses `music-metadata` (the browser-compatible `parseBlob` API) via a
 * dynamic import so the parser is only downloaded when the user actually
 * imports music.
 */

// ─── Supported formats ──────────────────────────────────────────────────────

export const SUPPORTED_AUDIO_EXTENSIONS = [
  "mp3",
  "m4a",
  "mp4",
  "aac",
  "flac",
  "ogg",
  "oga",
  "opus",
  "wav",
  "webm",
  "weba",
] as const;

const SUPPORTED_EXTENSION_SET = new Set<string>(SUPPORTED_AUDIO_EXTENSIONS);

const MIME_BY_EXTENSION: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/opus",
  wav: "audio/wav",
  webm: "audio/webm",
  weba: "audio/webm",
};

/** `accept` attribute for file inputs. */
export const AUDIO_ACCEPT_ATTRIBUTE =
  "audio/*," +
  SUPPORTED_AUDIO_EXTENSIONS.map((extension) => `.${extension}`).join(",");

// ─── Types ──────────────────────────────────────────────────────────────────

export interface AudioTagPicture {
  data: Uint8Array | ArrayBuffer;
  format?: string;
}

/**
 * Minimal shape of the metadata we care about. Kept intentionally small so
 * tests can inject a fake reader without importing `music-metadata`.
 */
export interface AudioTagResult {
  common?: {
    title?: string;
    artist?: string;
    album?: string;
    genre?: string[];
    year?: number;
    picture?: AudioTagPicture[];
  };
  format?: {
    duration?: number;
  };
}

export interface ParsedAudioMetadata {
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  year?: string;
  duration: number;
  mimeType: string;
  format: string;
  coverBlob: Blob | null;
}

export interface AudioMetadataDeps {
  /** Override the tag reader (tests / custom parsing). */
  readTags?: (file: Blob) => Promise<AudioTagResult>;
  /** Override the duration fallback (tests / custom decoding). */
  readDuration?: (file: Blob) => Promise<number>;
}

export class UnsupportedAudioFileError extends Error {
  readonly fileName: string;

  constructor(fileName: string) {
    super(
      `Unsupported audio format: "${fileName}". Supported formats: ${SUPPORTED_AUDIO_EXTENSIONS.join(", ")}.`,
    );
    this.name = "UnsupportedAudioFileError";
    this.fileName = fileName;
  }
}

// ─── File helpers ───────────────────────────────────────────────────────────

export function getFileExtension(fileName: string): string {
  const match = /\.([^.]+)$/.exec(fileName);
  return match ? match[1].toLowerCase() : "";
}

export function isSupportedAudioFileName(fileName: string): boolean {
  return SUPPORTED_EXTENSION_SET.has(getFileExtension(fileName));
}

export function isSupportedAudioFile(file: File): boolean {
  return isSupportedAudioFileName(file.name);
}

export function getMimeTypeForFile(file: File): string {
  if (file.type && file.type.startsWith("audio/")) return file.type;
  return MIME_BY_EXTENSION[getFileExtension(file.name)] ?? "application/octet-stream";
}

/**
 * Best-effort metadata from a filename:
 *   "01 - Artist - Song.mp3"  → artist "Artist", title "Song"
 *   "Artist - Song.flac"      → artist "Artist", title "Song"
 *   "Song.mp3"                → artist "Unknown Artist", title "Song"
 */
export function parseFilenameMetadata(fileName: string): {
  title: string;
  artist: string;
} {
  const withoutExtension = fileName.replace(/\.[^.]+$/, "").trim();
  const cleaned = withoutExtension
    .replace(/^\d{1,3}\s*[-._)]\s*/, "")
    .trim();

  for (const separator of [" - ", " – ", " — ", " _ "]) {
    const index = cleaned.indexOf(separator);
    if (index > 0) {
      const artist = cleaned.slice(0, index).trim();
      const title = cleaned.slice(index + separator.length).trim();
      if (artist && title) return { artist, title };
    }
  }

  return {
    title: cleaned || withoutExtension || "Untitled",
    artist: "Unknown Artist",
  };
}

// ─── Duration ───────────────────────────────────────────────────────────────

/**
 * Read duration with an HTMLAudioElement. Returns 0 when the browser cannot
 * decode the file (the track is still importable; the UI shows "--:--").
 */
export function getAudioDuration(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    if (
      typeof Audio === "undefined" ||
      typeof URL === "undefined" ||
      typeof URL.createObjectURL !== "function"
    ) {
      resolve(0);
      return;
    }

    const url = URL.createObjectURL(file);
    const audio = new Audio();
    let settled = false;

    const finish = (duration: number) => {
      if (settled) return;
      settled = true;
      audio.onloadedmetadata = null;
      audio.onerror = null;
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(duration) && duration > 0 ? duration : 0);
    };

    audio.preload = "metadata";
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(0);
    audio.src = url;
  });
}

// ─── Tag reading ────────────────────────────────────────────────────────────

async function defaultReadTags(file: Blob): Promise<AudioTagResult> {
  const { parseBlob } = await import("music-metadata");
  const metadata = await parseBlob(file);
  return metadata as unknown as AudioTagResult;
}

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function extractCoverBlob(tags: AudioTagResult | undefined): Blob | null {
  const picture = tags?.common?.picture?.[0];
  if (!picture?.data) return null;

  try {
    const data = picture.data as unknown as BlobPart;
    return new Blob([data], { type: picture.format || "image/jpeg" });
  } catch {
    return null;
  }
}

/**
 * Parse a local audio file into the metadata stored in `local_tracks`.
 *
 * Tag failures never block an import: filename fallbacks are used instead.
 * Unsupported extensions throw `UnsupportedAudioFileError`.
 */
export async function parseAudioFile(
  file: File,
  deps: AudioMetadataDeps = {},
): Promise<ParsedAudioMetadata> {
  if (!isSupportedAudioFile(file)) {
    throw new UnsupportedAudioFileError(file.name);
  }

  const fallback = parseFilenameMetadata(file.name);

  let tags: AudioTagResult | undefined;
  try {
    tags = await (deps.readTags ?? defaultReadTags)(file);
  } catch {
    tags = undefined;
  }

  const common = tags?.common;
  const durationFromTags = tags?.format?.duration;
  const duration =
    Number.isFinite(durationFromTags) && (durationFromTags ?? 0) > 0
      ? (durationFromTags as number)
      : await (deps.readDuration ?? getAudioDuration)(file);

  return {
    title: clean(common?.title) ?? fallback.title,
    artist: clean(common?.artist) ?? fallback.artist,
    album: clean(common?.album),
    genre: clean(common?.genre?.[0]),
    year: common?.year ? String(common.year) : undefined,
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    mimeType: getMimeTypeForFile(file),
    format: getFileExtension(file.name) || "audio",
    coverBlob: extractCoverBlob(tags),
  };
}
