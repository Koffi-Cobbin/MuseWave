/**
 * ImportDropZone — drag-and-drop target for audio files.
 *
 * Accepts files only; validation (extension, size, duplicates) happens in
 * `importLocalFiles`. The drag counter avoids the flicker caused by
 * `dragleave` firing when the pointer crosses child elements.
 */

import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ImportDropZoneProps {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  className?: string;
  children?: ReactNode;
}

export function ImportDropZone({
  onFiles,
  disabled = false,
  className,
  children,
}: ImportDropZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragDepth = useRef(0);

  const resetDrag = () => {
    dragDepth.current = 0;
    setIsDragging(false);
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled) return;
    dragDepth.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled) return;
    event.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled) return;
    const files = Array.from(event.dataTransfer.files ?? []);
    resetDrag();
    if (files.length > 0) onFiles(files);
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      aria-disabled={disabled}
      className={cn(
        "flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border bg-muted/30 p-6 text-center transition-colors",
        isDragging && "border-primary bg-primary/10",
        disabled && "pointer-events-none opacity-50",
        className,
      )}
      data-testid="import-drop-zone"
    >
      {children ?? (
        <>
          <UploadCloud
            className={cn(
              "h-8 w-8 text-muted-foreground",
              isDragging && "text-primary",
            )}
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="text-sm font-medium">
              {isDragging ? "Drop audio files here" : "Drag audio files here"}
            </p>
            <p className="text-xs text-muted-foreground">
              MP3, M4A, AAC, FLAC, OGG, Opus, WAV, or WebM
            </p>
          </div>
        </>
      )}
    </div>
  );
}
