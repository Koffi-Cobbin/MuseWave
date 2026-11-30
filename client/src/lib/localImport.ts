/**
 * localImport — orchestration for importing user-selected audio files into
 * the local library.
 *
 * Responsibilities:
 *   - validate extension / non-empty file
 *   - skip duplicates via the fingerprint index
 *   - reserve storage against the browser quota
 *   - parse tags + duration (with filename fallbacks)
 *   - persist a `LocalTrackRecord`
 *   - report per-file progress and a batch summary
 *
 * Kept framework-free so it can be tested without React and reused by the
 * import button, drop zone, and any future folder-scan UI.
 */

import {
  addLocalTrack,
  getLocalTrackByFingerprint,
  type AddLocalTrackInput,
} from "./localLibraryStorage";
import type { LocalTrackMeta, LocalTrackRecord } from "./offlineDb";
import { getStorageInfo } from "./offlineStorage";
import {
  isSupportedAudioFile,
  parseAudioFile,
  type ParsedAudioMetadata,
} from "./audioMetadata";

// ─── Types ──────────────────────────────────────────────────────────────────

export type LocalImportStatus =
  | "queued"
  | "parsing"
  | "saving"
  | "imported"
  | "skipped"
  | "failed";

export interface LocalImportProgress {
  file: File;
  /** 0-based position in the batch. */
  index: number;
  total: number;
  status: LocalImportStatus;
  message?: string;
}

export interface LocalImportFailure {
  file: File;
  reason: string;
}

export interface LocalImportSummary {
  total: number;
  imported: LocalTrackMeta[];
  skipped: LocalImportFailure[];
  failed: LocalImportFailure[];
  cancelled: boolean;
}

export interface LocalImportDeps {
  parseFile?: (file: File) => Promise<ParsedAudioMetadata>;
  addTrack?: (input: AddLocalTrackInput) => Promise<LocalTrackRecord>;
  findByFingerprint?: (fingerprint: string) => Promise<LocalTrackMeta | undefined>;
  getStorage?: () => Promise<{ used: number; quota: number | null }>;
}

export interface ImportLocalFilesOptions extends LocalImportDeps {
  onProgress?: (progress: LocalImportProgress) => void;
  signal?: AbortSignal;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Cheap duplicate key — no full-file hashing during import. */
export function makeFileFingerprint(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function toMeta(record: LocalTrackRecord): LocalTrackMeta {
  const { blob: _blob, ...meta } = record;
  return meta;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatMb(bytes: number): string {
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

// ─── Import ─────────────────────────────────────────────────────────────────

export async function importLocalFiles(
  files: File[] | FileList,
  options: ImportLocalFilesOptions = {},
): Promise<LocalImportSummary> {
  const list = Array.from(files);
  const total = list.length;
  const summary: LocalImportSummary = {
    total,
    imported: [],
    skipped: [],
    failed: [],
    cancelled: false,
  };

  if (total === 0) return summary;

  const parseFile = options.parseFile ?? parseAudioFile;
  const addTrack = options.addTrack ?? addLocalTrack;
  const findByFingerprint =
    options.findByFingerprint ?? getLocalTrackByFingerprint;
  const getStorage = options.getStorage ?? getStorageInfo;
  const emit = (index: number, status: LocalImportStatus, message?: string) => {
    options.onProgress?.({
      file: list[index],
      index,
      total,
      status,
      message,
    });
  };

  for (let index = 0; index < total; index++) {
    emit(index, "queued");
  }

  const storage = await getStorage().catch(() => ({ used: 0, quota: null }));
  let reservedBytes = 0;

  for (let index = 0; index < total; index++) {
    if (options.signal?.aborted) {
      summary.cancelled = true;
      break;
    }

    const file = list[index];

    const fail = (reason: string) => {
      summary.failed.push({ file, reason });
      emit(index, "failed", reason);
    };

    if (file.size <= 0) {
      fail("File is empty.");
      continue;
    }

    if (!isSupportedAudioFile(file)) {
      fail("Unsupported audio format.");
      continue;
    }

    const fingerprint = makeFileFingerprint(file);
    let duplicate: LocalTrackMeta | undefined;
    try {
      duplicate = await findByFingerprint(fingerprint);
    } catch {
      // Duplicate check is best-effort — a read failure should not block import.
      duplicate = undefined;
    }
    if (duplicate) {
      summary.skipped.push({ file, reason: "Already in your library." });
      emit(index, "skipped", "Already in your library.");
      continue;
    }

    if (storage.quota !== null) {
      const available = storage.quota - storage.used - reservedBytes;
      if (file.size > Math.max(0, available)) {
        fail(
          `Not enough storage. Need ${formatMb(file.size)} but only ${formatMb(
            Math.max(0, available),
          )} is available.`,
        );
        continue;
      }
    }

    emit(index, "parsing");
    let parsed: ParsedAudioMetadata;
    try {
      parsed = await parseFile(file);
    } catch (error) {
      fail(`Could not read this file: ${errorMessage(error)}`);
      continue;
    }

    if (options.signal?.aborted) {
      summary.cancelled = true;
      break;
    }

    emit(index, "saving");
    try {
      const record = await addTrack({
        title: parsed.title,
        artist: parsed.artist,
        album: parsed.album,
        genre: parsed.genre,
        year: parsed.year,
        duration: parsed.duration,
        size: file.size,
        mimeType: parsed.mimeType,
        format: parsed.format,
        blob: file,
        coverBlob: parsed.coverBlob,
        fileName: file.name,
        lastModified: file.lastModified,
        fingerprint,
      });

      reservedBytes += file.size;
      summary.imported.push(toMeta(record));
      emit(index, "imported", "Imported.");
    } catch (error) {
      fail(`Could not save this file: ${errorMessage(error)}`);
    }
  }

  if (options.signal?.aborted) {
    summary.cancelled = true;
  }

  return summary;
}
