/**
 * ImportButton — file and folder pickers for the local library.
 *
 * Renders one primary button plus an optional folder button. Both hidden
 * inputs use the shared `AUDIO_ACCEPT_ATTRIBUTE` and reset their value after
 * selection so the same file can be re-imported after being removed.
 */

import { useRef, type ChangeEvent } from "react";
import { FolderOpen, Upload } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { AUDIO_ACCEPT_ATTRIBUTE } from "@/lib/audioMetadata";

export interface ImportButtonProps
  extends Omit<ButtonProps, "onClick" | "children"> {
  onFiles: (files: File[]) => void;
  /** Show the "Import folder" button (defaults to true). */
  allowFolder?: boolean;
  label?: string;
  folderLabel?: string;
}

export function ImportButton({
  onFiles,
  allowFolder = true,
  label = "Import audio",
  folderLabel = "Import folder",
  variant = "default",
  size = "default",
  className,
  disabled,
  ...buttonProps
}: ImportButtonProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const handleSelection = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length > 0) onFiles(files);
  };

  return (
    <div className="flex w-full flex-nowrap items-center justify-center gap-1.5 sm:gap-2">
      <Button
        type="button"
        variant={variant}
        size={size}
        className={className}
        disabled={disabled}
        onClick={() => fileInputRef.current?.click()}
        data-testid="button-import-audio"
        {...buttonProps}
      >
        <Upload aria-hidden="true" />
        {label}
      </Button>

      {allowFolder && (
        <Button
          type="button"
          variant="outline"
          size={size}
          disabled={disabled}
          onClick={() => folderInputRef.current?.click()}
          data-testid="button-import-folder"
        >
          <FolderOpen aria-hidden="true" />
          {folderLabel}
        </Button>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept={AUDIO_ACCEPT_ATTRIBUTE}
        multiple
        hidden
        onChange={handleSelection}
        data-testid="input-import-audio"
      />

      <input
        ref={(element) => {
          folderInputRef.current = element;
          // React has no typed `webkitdirectory` prop; set it imperatively.
          element?.setAttribute("webkitdirectory", "");
        }}
        type="file"
        accept={AUDIO_ACCEPT_ATTRIBUTE}
        multiple
        hidden
        onChange={handleSelection}
        data-testid="input-import-folder"
      />
    </div>
  );
}
