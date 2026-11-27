/**
 * muteIntent — single source of truth for "should this audio element be muted?"
 *
 * ## Why this exists
 *
 * The autoplay workarounds (`safePlay` in PlayerBar, `nonGesturePlay` /
 * `gesturePlay` fallbacks in the platform strategies) all follow the same
 * pattern: mute → play → restore.
 *
 * Previously each call site captured `const wasMuted = audio.muted` *before*
 * muting and restored that captured value when `play()` settled. That is
 * unsafe because two sequences can overlap on the same element — the classic
 * case being an auto-advance to an offline-saved track:
 *
 *   1. The watcher calls `nonGesturePlay(B)` → sets `audio.muted = true`,
 *      `play()` is now pending over the network.
 *   2. The IndexedDB blob resolves a few ms later; PlayerBar's offline-swap
 *      effect changes `audio.src` (aborting #1's pending `play()`) and calls
 *      `safePlay`, which captures `wasMuted` — reading **true** from #1's
 *      temporary mute — and restores that `true` when the blob playback
 *      starts.
 *
 * Result: the element plays while muted (UI shows "playing", no sound) until
 * the user happens to pause/play again.
 *
 * ## The fix
 *
 * Intent lives HERE, keyed per element, and is never derived from the
 * element's transient `muted` state. Temporary muted-play cycles always end
 * with `restoreMuteIntent()`, which applies the stored intent.
 *
 * The PlayerBar volume slider uses `audio.volume`, not `audio.muted`, so no
 * UI currently changes the intent — it defaults to `false` (audible). If a
 * mute button is ever added, it must call `setMuteIntent` instead of writing
 * `audio.muted` directly.
 */

const intents = new WeakMap<HTMLAudioElement, boolean>();

/** Read the stored mute intent (defaults to false = audible). */
export function getMuteIntent(audio: HTMLAudioElement): boolean {
  return intents.get(audio) ?? false;
}

/** Set the user's mute intent AND apply it to the element immediately. */
export function setMuteIntent(audio: HTMLAudioElement, muted: boolean): void {
  intents.set(audio, muted);
  audio.muted = muted;
}

/**
 * End a temporary muted-play cycle: re-apply the stored intent to
 * `audio.muted`. Always call this when a mute → play → unmute sequence
 * settles (success, failure, or abort) instead of restoring a value
 * captured from `audio.muted`.
 */
export function restoreMuteIntent(audio: HTMLAudioElement): void {
  const intent = getMuteIntent(audio);
  if (audio.muted !== intent) {
    audio.muted = intent;
  }
}
