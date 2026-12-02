/**
 * Deterministic cover gradients for tracks without uploaded artwork.
 *
 * Shared by the upload flow and the local-library push flow so a track keeps
 * the same fallback look before and after it is published.
 */

const GRADIENTS = [
  "from-emerald-500/40 to-cyan-500/30",
  "from-fuchsia-500/40 to-purple-500/30",
  "from-amber-500/40 to-orange-500/30",
  "from-sky-500/40 to-indigo-500/30",
  "from-rose-500/40 to-pink-500/30",
  "from-teal-500/40 to-emerald-500/30",
] as const;

export function gradientFromTitle(title: string): string {
  const index = title.length % GRADIENTS.length;
  return GRADIENTS[index];
}
