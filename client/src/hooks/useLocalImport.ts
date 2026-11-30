/**
 * useLocalImport — React wrapper around `importLocalFiles`.
 *
 * Owns the per-file progress list, the batch summary, and cancellation for a
 * single import session. Phase 3's library page can call `importFiles` from a
 * button, drop zone, or folder picker and render `items`/`summary` directly.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import {
  importLocalFiles,
  type LocalImportProgress,
  type LocalImportSummary,
} from "@/lib/localImport";

export interface UseLocalImportOptions {
  /** Called after a batch finishes (imported, skipped, failed, or cancelled). */
  onComplete?: (summary: LocalImportSummary) => void;
}

export interface UseLocalImportResult {
  items: LocalImportProgress[];
  summary: LocalImportSummary | null;
  isImporting: boolean;
  /** 0–100 based on terminal items (imported / skipped / failed). */
  progressPercent: number;
  importFiles: (files: File[] | FileList) => Promise<LocalImportSummary | null>;
  cancel: () => void;
  reset: () => void;
}

export function useLocalImport(
  options: UseLocalImportOptions = {},
): UseLocalImportResult {
  const [items, setItems] = useState<LocalImportProgress[]>([]);
  const [summary, setSummary] = useState<LocalImportSummary | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const importingRef = useRef(false);
  const onCompleteRef = useRef(options.onComplete);
  onCompleteRef.current = options.onComplete;

  const importFiles = useCallback(
    async (files: File[] | FileList): Promise<LocalImportSummary | null> => {
      // Ref guard covers two calls in the same event before React re-renders.
      if (importingRef.current) return null;

      const list = Array.from(files);
      if (list.length === 0) return null;

      importingRef.current = true;
      const controller = new AbortController();
      abortRef.current = controller;
      setIsImporting(true);
      setSummary(null);
      setItems(
        list.map((file, index) => ({
          file,
          index,
          total: list.length,
          status: "queued",
        })),
      );

      try {
        const result = await importLocalFiles(list, {
          signal: controller.signal,
          onProgress: (progress) => {
            setItems((previous) => {
              const next = [...previous];
              next[progress.index] = progress;
              return next;
            });
          },
        });

        if (result.cancelled) {
          setItems((previous) =>
            previous.map((item) =>
              item.status === "queued" ||
              item.status === "parsing" ||
              item.status === "saving"
                ? { ...item, status: "failed", message: "Cancelled." }
                : item,
            ),
          );
        }

        setSummary(result);
        onCompleteRef.current?.(result);
        return result;
      } finally {
        importingRef.current = false;
        setIsImporting(false);
        abortRef.current = null;
      }
    },
    [],
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const reset = useCallback(() => {
    if (isImporting) return;
    setItems([]);
    setSummary(null);
  }, [isImporting]);

  const progressPercent = useMemo(() => {
    if (items.length === 0) return 0;
    const finished = items.filter(
      (item) =>
        item.status === "imported" ||
        item.status === "skipped" ||
        item.status === "failed",
    ).length;
    return Math.round((finished / items.length) * 100);
  }, [items]);

  return {
    items,
    summary,
    isImporting,
    progressPercent,
    importFiles,
    cancel,
    reset,
  };
}
