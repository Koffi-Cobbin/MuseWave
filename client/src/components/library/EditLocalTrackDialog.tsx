/**
 * EditLocalTrackDialog — edit metadata for a browser-imported track.
 *
 * The audio blob is immutable here; metadata and cover art can be patched in
 * IndexedDB.
 */

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { ImageIcon, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { useGenres } from "@/hooks/use-genres";
import { useToast } from "@/hooks/use-toast";
import type { LocalTrackMeta } from "@/lib/offlineDb";

interface EditLocalTrackDialogProps {
  track: LocalTrackMeta;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (track: LocalTrackMeta) => void;
}

const NO_GENRE_VALUE = "__no_genre__";
const NEW_GENRE_VALUE = "__new_genre__";
const MAX_COVER_BYTES = 10 * 1024 * 1024;
const IMAGE_FILE_PATTERN = /\.(avif|gif|jpe?g|png|webp)$/i;

function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || IMAGE_FILE_PATTERN.test(file.name);
}

function CoverField({
  coverBlob,
  onChange,
  onError,
}: {
  coverBlob: Blob | null;
  onChange: (blob: Blob | null) => void;
  onError: (description: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string>();

  useEffect(() => {
    if (!coverBlob) {
      setPreviewUrl(undefined);
      return;
    }

    const objectUrl = URL.createObjectURL(coverBlob);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [coverBlob]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!isImageFile(file)) {
      onError("Choose an image file such as JPG, PNG, or WebP.");
      return;
    }
    if (file.size > MAX_COVER_BYTES) {
      onError("Cover image must be 10 MB or smaller.");
      return;
    }

    onChange(file);
  };

  return (
    <div className="flex items-center gap-3">
      <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/5">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Track cover preview"
            className="h-full w-full object-cover"
            data-testid="img-local-edit-cover-preview"
          />
        ) : (
          <ImageIcon className="h-6 w-6 text-muted-foreground/50" />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-2">
        <Label htmlFor="local-edit-cover">Cover image</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => inputRef.current?.click()}
            data-testid="button-local-edit-cover-change"
          >
            {coverBlob ? "Change cover" : "Add cover"}
          </Button>
          {coverBlob && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange(null)}
              data-testid="button-local-edit-cover-remove"
            >
              <X className="mr-1 h-3.5 w-3.5" />
              Remove
            </Button>
          )}
        </div>
        <input
          ref={inputRef}
          id="local-edit-cover"
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
          data-testid="input-local-edit-cover"
        />
        <p className="text-[11px] text-muted-foreground">
          JPG, PNG, or WebP up to 10 MB.
        </p>
      </div>
    </div>
  );
}

function GenreField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { tracks } = useLocalLibrary();
  const { genres } = useGenres();
  const [isCustom, setIsCustom] = useState(false);

  const options = useMemo(() => {
    const byLower = new Map<string, string>();
    const add = (raw: string | undefined) => {
      const trimmed = raw?.trim();
      if (
        !trimmed ||
        trimmed === NO_GENRE_VALUE ||
        trimmed === NEW_GENRE_VALUE ||
        byLower.has(trimmed.toLowerCase())
      ) {
        return;
      }
      byLower.set(trimmed.toLowerCase(), trimmed);
    };

    for (const genre of genres) add(genre);
    for (const track of tracks) add(track.genre);
    add(value);

    return Array.from(byLower.values()).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" }),
    );
  }, [genres, tracks, value]);

  const handleChange = (next: string) => {
    if (next === NEW_GENRE_VALUE) {
      setIsCustom(true);
      onChange("");
      return;
    }
    if (next === NO_GENRE_VALUE) {
      setIsCustom(false);
      onChange("");
      return;
    }
    setIsCustom(false);
    onChange(next);
  };

  return (
    <div className="grid gap-1.5">
      <Label htmlFor="local-edit-genre">Genre</Label>
      <Select
        value={value || (isCustom ? NEW_GENRE_VALUE : NO_GENRE_VALUE)}
        onValueChange={handleChange}
      >
        <SelectTrigger
          id="local-edit-genre"
          data-testid="input-local-edit-genre"
        >
          <SelectValue placeholder="No genre" />
        </SelectTrigger>
        <SelectContent
          style={{
            maxHeight:
              "min(23.625rem, var(--radix-select-content-available-height))",
          }}
        >
          <SelectItem value={NO_GENRE_VALUE}>No genre</SelectItem>
          <SelectItem value={NEW_GENRE_VALUE}>Add new genre…</SelectItem>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {isCustom && (
        <Input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Type a new genre"
          autoFocus
          data-testid="input-local-edit-genre-custom"
        />
      )}
      <p className="text-[11px] text-muted-foreground">
        Choose an existing genre or add a new one.
      </p>
    </div>
  );
}

export function EditLocalTrackDialog({
  track,
  open,
  onOpenChange,
  onSaved,
}: EditLocalTrackDialogProps) {
  const { updateTrack } = useLocalLibrary();
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [title, setTitle] = useState(track.title);
  const [artist, setArtist] = useState(track.artist);
  const [album, setAlbum] = useState(track.album ?? "");
  const [genre, setGenre] = useState(track.genre ?? "");
  const [year, setYear] = useState(track.year ?? "");
  const [coverBlob, setCoverBlob] = useState<Blob | null>(
    track.coverBlob ?? null,
  );

  useEffect(() => {
    if (!open) return;
    setTitle(track.title);
    setArtist(track.artist);
    setAlbum(track.album ?? "");
    setGenre(track.genre ?? "");
    setYear(track.year ?? "");
    setCoverBlob(track.coverBlob ?? null);
  }, [
    open,
    track.id,
    track.title,
    track.artist,
    track.album,
    track.genre,
    track.year,
    track.coverBlob,
  ]);

  const handleCoverError = (description: string) => {
    toast({
      variant: "destructive",
      title: "Could not use cover image",
      description,
    });
  };

  const handleSave = async () => {
    if (!title.trim() || !artist.trim()) {
      toast({
        variant: "destructive",
        title: "Title and artist are required",
      });
      return;
    }

    setIsSaving(true);
    const coverChanged = coverBlob !== (track.coverBlob ?? null);
    try {
      const updated = await updateTrack(track.id, {
        title: title.trim(),
        artist: artist.trim(),
        album: album.trim() || undefined,
        genre: genre.trim() || undefined,
        year: year.trim() || undefined,
        ...(coverChanged ? { coverBlob } : {}),
      });
      if (!updated) throw new Error("Track not found.");
      toast({ title: "Track updated", description: updated.title });
      onSaved?.(updated);
      onOpenChange(false);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Could not update track",
        description:
          error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit local track</DialogTitle>
          <DialogDescription>
            Update the details shown in your library. The audio file stays on
            this device.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <CoverField
            coverBlob={coverBlob}
            onChange={setCoverBlob}
            onError={handleCoverError}
          />

          <div className="grid gap-1.5">
            <Label htmlFor="local-edit-title">Title</Label>
            <Input
              id="local-edit-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Track title"
              data-testid="input-local-edit-title"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="local-edit-artist">Artist</Label>
            <Input
              id="local-edit-artist"
              value={artist}
              onChange={(event) => setArtist(event.target.value)}
              placeholder="Artist name"
              data-testid="input-local-edit-artist"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="local-edit-album">Album</Label>
              <Input
                id="local-edit-album"
                value={album}
                onChange={(event) => setAlbum(event.target.value)}
                placeholder="Optional"
                data-testid="input-local-edit-album"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="local-edit-year">Year</Label>
              <Input
                id="local-edit-year"
                value={year}
                onChange={(event) => setYear(event.target.value)}
                placeholder="Optional"
                data-testid="input-local-edit-year"
              />
            </div>
          </div>

          <GenreField value={genre} onChange={setGenre} />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={isSaving}
            data-testid="button-save-local-track"
          >
            {isSaving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
