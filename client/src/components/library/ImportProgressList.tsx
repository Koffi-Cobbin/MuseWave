/**
 * ImportProgressList — per-file import status and batch summary.
 *
 * Purely presentational; pair with `useLocalImport` for state and actions.
 */

import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Music2,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type {
  LocalImportProgress,
  LocalImportStatus,
  LocalImportSummary,
} from "@/lib/localImport";

export interface ImportProgressListProps {
  items: LocalImportProgress[];
  summary: LocalImportSummary | null;
  isImporting?: boolean;
  progressPercent?: number;
  onCancel?: () => void;
  onReset?: () => void;
  className?: string;
}

const STATUS_ICON: Record<LocalImportStatus, typeof Music2> = {
  queued: Music2,
  parsing: Loader2,
  saving: Loader2,
  imported: CheckCircle2,
  skipped: AlertTriangle,
  failed: XCircle,
};

const STATUS_COLOR: Record<LocalImportStatus, string> = {
  queued: "text-muted-foreground",
  parsing: "text-muted-foreground",
  saving: "text-muted-foreground",
  imported: "text-emerald-500",
  skipped: "text-amber-500",
  failed: "text-destructive",
};

function summaryText(summary: LocalImportSummary): string {
  const parts: string[] = [];
  if (summary.imported.length > 0) {
    parts.push(`${summary.imported.length} imported`);
  }
  if (summary.skipped.length > 0) {
    parts.push(`${summary.skipped.length} skipped`);
  }
  if (summary.failed.length > 0) {
    parts.push(`${summary.failed.length} failed`);
  }
  if (summary.cancelled) parts.push("cancelled");
  return parts.length > 0 ? parts.join(" · ") : "Nothing to import";
}

export function ImportProgressList({
  items,
  summary,
  isImporting = false,
  progressPercent = 0,
  onCancel,
  onReset,
  className,
}: ImportProgressListProps) {
  if (items.length === 0 && !summary) return null;

  const finished = items.filter(
    (item) =>
      item.status === "imported" ||
      item.status === "skipped" ||
      item.status === "failed",
  ).length;

  return (
    <section
      className={cn("space-y-3 rounded-xl border bg-card p-4", className)}
      aria-live="polite"
      data-testid="import-progress-list"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">
            {isImporting
              ? `Importing ${finished} of ${items.length}…`
              : summary
                ? summaryText(summary)
                : "Import queue"}
          </h3>
          {isImporting && (
            <p className="text-xs text-muted-foreground">
              Keep this tab open while files are saved to your device.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isImporting && onCancel && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onCancel}
              data-testid="button-cancel-import"
            >
              Cancel
            </Button>
          )}
          {!isImporting && summary && onReset && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onReset}
              data-testid="button-clear-import"
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      {isImporting && <Progress value={progressPercent} />}

      <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
        {items.map((item) => {
          const Icon = STATUS_ICON[item.status];
          const isSpinning =
            item.status === "parsing" || item.status === "saving";
          return (
            <li
              key={`${item.index}:${item.file.name}`}
              className="flex items-start gap-3 text-sm"
            >
              <Icon
                className={cn(
                  "mt-0.5 h-4 w-4 shrink-0",
                  STATUS_COLOR[item.status],
                  isSpinning && "animate-spin",
                )}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium" title={item.file.name}>
                  {item.file.name}
                </p>
                {item.message && (
                  <p className="truncate text-xs text-muted-foreground">
                    {item.message}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {summary && (summary.skipped.length > 0 || summary.failed.length > 0) && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none">
            Show skipped / failed files
          </summary>
          <ul className="mt-2 space-y-1">
            {summary.skipped.map((entry, index) => (
              <li
                key={`skipped:${index}:${entry.file.name}`}
                className="truncate"
              >
                <span className="font-medium text-foreground">
                  {entry.file.name}
                </span>{" "}
                — {entry.reason}
              </li>
            ))}
            {summary.failed.map((entry, index) => (
              <li
                key={`failed:${index}:${entry.file.name}`}
                className="truncate"
              >
                <span className="font-medium text-foreground">
                  {entry.file.name}
                </span>{" "}
                — {entry.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
