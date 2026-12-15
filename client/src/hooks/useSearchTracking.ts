import { useEffect, useRef } from "react";
import { trackSearch } from "@/lib/analytics/events";

/**
 * Debounced search tracking. Fires one `search` event per distinct term after
 * the visitor stops typing, never for terms shorter than 2 characters.
 */
export function useSearchTracking(
  surface: "home" | "discover" | "tracks" | "playlists",
  value: string,
  delayMs = 900,
): void {
  const lastSent = useRef("");

  useEffect(() => {
    const term = value.trim();
    if (term.length < 2) {
      lastSent.current = "";
      return;
    }
    const timer = setTimeout(() => {
      if (lastSent.current === term) return;
      lastSent.current = term;
      trackSearch(term, surface);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [surface, value, delayMs]);
}
