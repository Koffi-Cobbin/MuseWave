/**
 * TrackEditDialog — one editor for local and server tracks.
 *
 * Local tracks persist metadata and cover art in IndexedDB. Server tracks use
 * the JSON PATCH endpoint for metadata and multipart PATCH when a new cover is
 * uploaded. The form fields are shared so both flows stay in sync.
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { Globe, ImageIcon, Lock, X } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { useLocalLibrary } from "@/contexts/local-library-context";
import { useGenres } from "@/hooks/use-genres";
import { useToast } from "@/hooks/use-toast";
import { API_ENDPOINTS } from "@/lib/apiConfig";
import { toCamelCaseObject } from "@/lib/caseTransform";
import {
  apiRequestFormData,
  apiRequestJson,
  queryClient,
} from "@/lib/queryClient";
import {
  buildOnlineTrackEditFormData,
  buildOnlineTrackEditJson,
  type OnlineTrackEditPayload,
  type TrackCoverChange,
} from "@/lib/trackEdit";
import { cn } from "@/lib/utils";
import type { LocalTrackMeta } from "@/lib/offlineDb";
import type { Track } from "@shared/schema";

interface BaseProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface LocalTrackEditDialogProps extends BaseProps {
  mode: "local";
  track: LocalTrackMeta;
  onSaved?: (track: LocalTrackMeta) => void;
}

interface OnlineTrackEditDialogProps extends BaseProps {
  mode: "online";
  track: Track;
  onSaved?: (track: Track) => void;
}

export type TrackEditDialogProps =
  | LocalTrackEditDialogProps
  | OnlineTrackEditDialogProps;

type CoverAction = "keep" | "replace" | "remove";

interface FormValues {
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  description: string;
  visibility: "public" | "private";
}

interface CoverTestIds {
  input: string;
  change: string;
  remove: string;
  preview: string;
}

interface GenreTestIds {
  trigger: string;
  custom: string;
}

const NO_GENRE_VALUE = "__no_genre__";
const NEW_GENRE_VALUE = "__new_genre__";
const MAX_COVER_BYTES = 10 * 1024 * 1024;
const IMAGE_FILE_PATTERN = /\.(avif|gif|jpe?g|png|webp)$/i;

function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || IMAGE_FILE_PATTERN.test(file.name);
}

function initialValues(props: TrackEditDialogProps): FormValues {
  if (props.mode === "local") {
    return {
      title: props.track.title,
      artist: props.track.artist,
      album: props.track.album ?? "",
      year: props.track.year ?? "",
      genre: props.track.genre ?? "",
      description: "",
      visibility: "public",
    };
  }

  return {
    title: props.track.title,
    artist: props.track.artist,
    album: "",
    year: "",
    genre: Array.isArray(props.track.genre)
      ? (props.track.genre[0] ?? "")
      : (props.track.genre ?? ""),
    description: props.track.description ?? "",
    visibility: props.track.visibility ?? "public",
  };
}

function trackResetKey(props: TrackEditDialogProps): string {
  if (props.mode === "local") {
    const track = props.track;
    return [
      track.id,
      track.updatedAt,
      track.title,
      track.artist,
      track.album ?? "",
      track.genre ?? "",
      track.year ?? "",
      track.coverBlob ? "cover" : "",
    ].join("|");
  }

  const track = props.track;
  return [
    track.id,
    track.updatedAt,
    track.title,
    track.artist,
    track.description ?? "",
    track.visibility ?? "public",
    track.coverUrl ?? "",
  ].join("|");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Please try again.";
}

function requireTrack(track: Track | undefined): Track {
  if (!track) throw new Error("The server did not return the updated track.");
  return track;
}

function CoverField({
  coverBlob,
  coverUrl,
  onChange,
  onRemove,
  onError,
  testIds,
}: {
  coverBlob: Blob | null;
  coverUrl?: string;
  onChange: (file: File) => void;
  onRemove: () => void;
  onError: (description: string) => void;
  testIds: CoverTestIds;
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

  const preview = coverBlob ? previewUrl : coverUrl;
  const hasCover = Boolean(coverBlob || coverUrl);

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
        {preview ? (
          <img
            src={preview}
            alt="Track cover preview"
            className="h-full w-full object-cover"
            data-testid={testIds.preview}
          />
        ) : (
          <ImageIcon className="h-6 w-6 text-muted-foreground/50" />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-2">
        <Label htmlFor={testIds.input}>Cover image</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => inputRef.current?.click()}
            data-testid={testIds.change}
          >
            {hasCover ? "Change cover" : "Add cover"}
          </Button>
          {hasCover && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRemove}
              data-testid={testIds.remove}
            >
              <X className="mr-1 h-3.5 w-3.5" />
              Remove
            </Button>
          )}
        </div>
        <input
          ref={inputRef}
          id={testIds.input}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
          data-testid={testIds.input}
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
  testIds,
}: {
  value: string;
  onChange: (value: string) => void;
  testIds: GenreTestIds;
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
      <Label htmlFor={testIds.trigger}>Genre</Label>
      <Select
        value={value || (isCustom ? NEW_GENRE_VALUE : NO_GENRE_VALUE)}
        onValueChange={handleChange}
      >
        <SelectTrigger
          id={testIds.trigger}
          data-testid={testIds.trigger}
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
          data-testid={testIds.custom}
        />
      )}
      <p className="text-[11px] text-muted-foreground">
        Choose an existing genre or add a new one.
      </p>
    </div>
  );
}

async function saveOnlineTrack(
  track: Track,
  payload: OnlineTrackEditPayload,
  coverChange: TrackCoverChange,
): Promise<{ track: Track; warning?: string }> {
  const endpoint = API_ENDPOINTS.tracks.update(track.id);

  if (coverChange.kind === "replace") {
    try {
      const raw = await apiRequestFormData<Record<string, unknown>>(
        "PATCH",
        endpoint,
        buildOnlineTrackEditFormData(payload, coverChange.blob),
      );
      return { track: requireTrack(toCamelCaseObject<Track>(raw)) };
    } catch (coverError) {
      const updated = requireTrack(
        await apiRequestJson<Track>(
          "PATCH",
          endpoint,
          buildOnlineTrackEditJson(payload, { kind: "keep" }),
        ),
      );
      return {
        track: updated,
        warning: `Track details were saved, but the cover image could not be uploaded. ${errorMessage(
          coverError,
        )}`,
      };
    }
  }

  if (coverChange.kind === "remove") {
    try {
      const updated = requireTrack(
        await apiRequestJson<Track>(
          "PATCH",
          endpoint,
          buildOnlineTrackEditJson(payload, coverChange),
        ),
      );
      if (updated.coverUrl) {
        return {
          track: updated,
          warning:
            "Track details were saved, but the server did not remove the cover image.",
        };
      }
      return { track: updated };
    } catch (removeError) {
      const updated = requireTrack(
        await apiRequestJson<Track>(
          "PATCH",
          endpoint,
          buildOnlineTrackEditJson(payload, { kind: "keep" }),
        ),
      );
      return {
        track: updated,
        warning: `Track details were saved, but the cover image could not be removed. ${errorMessage(
          removeError,
        )}`,
      };
    }
  }

  const updated = requireTrack(
    await apiRequestJson<Track>(
      "PATCH",
      endpoint,
      buildOnlineTrackEditJson(payload, coverChange),
    ),
  );
  return { track: updated };
}

export function TrackEditDialog(props: TrackEditDialogProps) {
  const { open, onOpenChange } = props;
  const isLocal = props.mode === "local";
  const { updateTrack } = useLocalLibrary();
  const { toast } = useToast();

  const initial = initialValues(props);
  const [title, setTitle] = useState(initial.title);
  const [artist, setArtist] = useState(initial.artist);
  const [album, setAlbum] = useState(initial.album);
  const [year, setYear] = useState(initial.year);
  const [genre, setGenre] = useState(initial.genre);
  const [description, setDescription] = useState(initial.description);
  const [visibility, setVisibility] = useState<"public" | "private">(
    initial.visibility,
  );
  const [coverBlob, setCoverBlob] = useState<Blob | null>(
    props.mode === "local" ? props.track.coverBlob ?? null : null,
  );
  const [coverAction, setCoverAction] = useState<CoverAction>("keep");
  const [isSaving, setIsSaving] = useState(false);

  const resetKey = trackResetKey(props);

  useEffect(() => {
    if (!open) return;

    const next = initialValues(props);
    setTitle(next.title);
    setArtist(next.artist);
    setAlbum(next.album);
    setYear(next.year);
    setGenre(next.genre);
    setDescription(next.description);
    setVisibility(next.visibility);
    setCoverBlob(
      props.mode === "local" ? props.track.coverBlob ?? null : null,
    );
    setCoverAction("keep");
  }, [open, resetKey]);

  const coverTestIds: CoverTestIds = isLocal
    ? {
        input: "input-local-edit-cover",
        change: "button-local-edit-cover-change",
        remove: "button-local-edit-cover-remove",
        preview: "img-local-edit-cover-preview",
      }
    : {
        input: "input-edit-track-cover",
        change: "button-edit-track-cover-change",
        remove: "button-edit-track-cover-remove",
        preview: "img-edit-track-cover-preview",
      };

  const genreTestIds: GenreTestIds = isLocal
    ? {
        trigger: "input-local-edit-genre",
        custom: "input-local-edit-genre-custom",
      }
    : {
        trigger: "input-edit-track-genre",
        custom: "input-edit-track-genre-custom",
      };

  const previewBlob = coverAction === "remove" ? null : coverBlob;
  const previewUrl =
    !isLocal && coverAction !== "remove" ? props.track.coverUrl : undefined;

  const handleCoverError = (message: string) => {
    toast({
      variant: "destructive",
      title: "Could not use cover image",
      description: message,
    });
  };

  const handleSave = async () => {
    if (!title.trim()) {
      toast({ variant: "destructive", title: "Title is required" });
      return;
    }
    if (isLocal && !artist.trim()) {
      toast({ variant: "destructive", title: "Artist is required" });
      return;
    }

    setIsSaving(true);
    try {
      if (props.mode === "local") {
        const patch: {
          title: string;
          artist: string;
          album?: string;
          genre?: string;
          year?: string;
          coverBlob?: Blob | null;
        } = {
          title: title.trim(),
          artist: artist.trim(),
          album: album.trim() || undefined,
          genre: genre.trim() || undefined,
          year: year.trim() || undefined,
        };

        if (coverAction === "replace" && coverBlob) {
          patch.coverBlob = coverBlob;
        } else if (coverAction === "remove") {
          patch.coverBlob = null;
        }

        const updated = await updateTrack(props.track.id, patch);
        if (!updated) throw new Error("Track not found.");
        toast({ title: "Track updated", description: updated.title });
        props.onSaved?.(updated);
      } else {
        const payload: OnlineTrackEditPayload = {
          title: title.trim(),
          genre: genre.trim(),
          description: description.trim(),
          visibility,
        };
        const coverChange: TrackCoverChange =
          coverAction === "replace" && coverBlob
            ? { kind: "replace", blob: coverBlob }
            : coverAction === "remove"
              ? { kind: "remove" }
              : { kind: "keep" };

        const result = await saveOnlineTrack(
          props.track,
          payload,
          coverChange,
        );

        if (result.warning) {
          toast({
            variant: "destructive",
            title: "Track updated with a warning",
            description: result.warning,
          });
        } else {
          toast({ title: "Track updated", description: result.track.title });
        }

        props.onSaved?.(result.track);
        void queryClient.invalidateQueries();
      }

      onOpenChange(false);
    } catch (error) {
      toast({
        variant: "destructive",
        title: isLocal ? "Could not update track" : "Update failed",
        description: errorMessage(error),
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isLocal ? "Edit local track" : "Edit track"}</DialogTitle>
          <DialogDescription>
            {isLocal
              ? "Update the details shown in your library. The audio file stays on this device."
              : `Update the details for "${props.track.title}".`}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <CoverField
            coverBlob={previewBlob}
            coverUrl={previewUrl}
            onChange={(file) => {
              setCoverBlob(file);
              setCoverAction("replace");
            }}
            onRemove={() => {
              setCoverBlob(null);
              setCoverAction("remove");
            }}
            onError={handleCoverError}
            testIds={coverTestIds}
          />

          <div className="grid gap-1.5">
            <Label htmlFor={isLocal ? "local-edit-title" : "edit-title"}>
              Title
            </Label>
            <Input
              id={isLocal ? "local-edit-title" : "edit-title"}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Track title"
              data-testid={
                isLocal ? "input-local-edit-title" : "input-edit-track-title"
              }
            />
          </div>

          {isLocal && (
            <>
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
            </>
          )}

          <GenreField
            value={genre}
            onChange={setGenre}
            testIds={genreTestIds}
          />

          {!isLocal && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-description">Description</Label>
                <Textarea
                  id="edit-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Tell listeners about this track…"
                  rows={3}
                  data-testid="input-edit-track-description"
                />
              </div>

              <div className="grid gap-1.5">
                <Label className="text-xs">Visibility</Label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibility("public")}
                    className={cn(
                      "flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs transition-all",
                      visibility === "public"
                        ? "border-primary/50 bg-primary/15 text-primary"
                        : "border-white/10 bg-white/4 text-muted-foreground",
                    )}
                    data-testid="button-edit-visibility-public"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    Public
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility("private")}
                    className={cn(
                      "flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs transition-all",
                      visibility === "private"
                        ? "border-fuchsia-500/50 bg-fuchsia-500/15 text-fuchsia-300"
                        : "border-white/10 bg-white/4 text-muted-foreground",
                    )}
                    data-testid="button-edit-visibility-private"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Private
                  </button>
                </div>
              </div>
            </>
          )}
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
            data-testid={
              isLocal ? "button-save-local-track" : "button-save-track-edit"
            }
          >
            {isSaving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
