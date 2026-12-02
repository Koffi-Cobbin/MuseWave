import { useState, useEffect } from "react";
import { API_ENDPOINTS } from "@/lib/apiConfig";
import { apiRequestJson } from "@/lib/queryClient";

export interface Genre {
  id: string;
  name: string;
  slug: string;
  description?: string;
  cover_url?: string;
  is_active?: boolean;
  /** camelCase variant after toCamelCaseObject transform */
  isActive?: boolean;
}

const FALLBACK_GENRES = [
  "Afrobeats", "Indie", "Lo-fi", "Pop", "Hip-Hop",
  "R&B", "Electronic", "Folk", "Jazz", "Classical",
  "Rock", "Alternative", "Ambient", "Dancehall",
];

let cachedGenres: string[] | null = null;
let genresRequest: Promise<string[]> | null = null;

function loadGenres(): Promise<string[]> {
  if (cachedGenres) return Promise.resolve(cachedGenres);
  if (!genresRequest) {
    genresRequest = apiRequestJson<Genre[]>("GET", API_ENDPOINTS.genres.list)
      .then((data) => {
        const names = data
          // apiRequestJson converts snake_case → camelCase, so check both.
          .filter((g) => g.isActive ?? g.is_active)
          .map((g) => g.name)
          .filter(Boolean);
        cachedGenres = names.length > 0 ? names : FALLBACK_GENRES;
        return cachedGenres;
      })
      .catch(() => {
        cachedGenres = FALLBACK_GENRES;
        return cachedGenres;
      })
      .finally(() => {
        genresRequest = null;
      });
  }
  return genresRequest;
}

export function useGenres(): { genres: string[]; loading: boolean } {
  const [genres, setGenres] = useState<string[]>(
    cachedGenres ?? FALLBACK_GENRES,
  );
  const [loading, setLoading] = useState(!cachedGenres);

  useEffect(() => {
    let cancelled = false;
    if (cachedGenres) {
      setGenres(cachedGenres);
      setLoading(false);
      return;
    }

    setLoading(true);
    void loadGenres().then((names) => {
      if (cancelled) return;
      setGenres(names);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  return { genres, loading };
}
