/**
 * Credible playback accounting.
 *
 * A "play" is not a media position and not wall-clock time since the track
 * started. It is an *instance* of playback whose verified listening time
 * crossed a threshold. Verification compares the media clock delta with the
 * wall-clock delta between ticks:
 *
 *   - normal playback:  mediaDelta ≈ wallDelta  → credit mediaDelta
 *   - buffering/stall:  mediaDelta <  wallDelta → credit mediaDelta (less than
 *                        wall time, which is correct — audio did not advance)
 *   - forward seek:     mediaDelta ≫ wallDelta  → credit nothing
 *   - loop/back seek:   mediaDelta < 0          → never credit
 *
 * An instance ends on track change, natural end, loop wrap, or pagehide. A new
 * loop/repeat mints a new instance, so genuine repeat listening counts as a
 * new play, while scrubbing to the beginning does not.
 */

export type PlaySource = "manual" | "autoplay" | "repeat";

export interface PlaySnapshot {
  clientPlayId: string;
  trackId: string;
  /** 1-based playback instance for this track run. */
  instance: number;
  /** Verified listening seconds for this instance. */
  listened: number;
  /** Last media position observed. */
  position: number;
  qualified: boolean;
  completed: boolean;
  source: PlaySource;
  thresholdSeconds: number;
  durationSeconds: number;
}

export interface PlaySessionOptions {
  newId?: () => string;
  now?: () => number;
  onQualified: (snapshot: PlaySnapshot) => void;
  onFinalized: (snapshot: PlaySnapshot) => void;
}

interface CurrentInstance {
  snapshot: PlaySnapshot;
  armed: boolean;
  lastPos: number;
  lastNow: number;
}

interface PendingTrack {
  trackId: string;
  durationSeconds: number;
  source: PlaySource;
  instance: number;
}

/**
 * 30 seconds, or half the track for tracks shorter than 60 seconds. Short
 * tracks can therefore qualify on a single loop instead of never qualifying.
 */
export function qualifiedThreshold(durationSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 30;
  if (durationSeconds <= 60) return Math.min(30, Math.max(1, durationSeconds / 2));
  return 30;
}

function defaultNewId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // fall through
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const value = Math.floor(Math.random() * 16);
    const digit = char === "x" ? value : (value & 0x3) | 0x8;
    return digit.toString(16);
  });
}

const SOURCES: PlaySource[] = ["manual", "autoplay", "repeat"];

function normaliseSource(source: PlaySource | undefined): PlaySource {
  return source && SOURCES.includes(source) ? source : "manual";
}

export class PlaySessionTracker {
  private readonly newId: () => string;
  private readonly now: () => number;
  private readonly onQualified: (snapshot: PlaySnapshot) => void;
  private readonly onFinalized: (snapshot: PlaySnapshot) => void;

  private current: CurrentInstance | null = null;
  private pending: PendingTrack | null = null;

  constructor(options: PlaySessionOptions) {
    this.newId = options.newId ?? defaultNewId;
    this.now = options.now ?? (() => performance.now());
    this.onQualified = options.onQualified;
    this.onFinalized = options.onFinalized;
  }

  /** Id of the instance currently being tracked, if any. */
  get instanceId(): string | null {
    return this.current?.snapshot.clientPlayId ?? null;
  }

  /** Immutable view of the current instance, for debugging/tests. */
  get snapshot(): PlaySnapshot | null {
    return this.current ? { ...this.current.snapshot } : null;
  }

  /**
   * Register a track change. Finalizes the previous instance and prepares the
   * first instance for the new track. Listening starts on the next `arm`.
   */
  beginTrack(trackId: string, durationSeconds: number, source: PlaySource): void {
    this.finalize("track_change");
    this.pending = {
      trackId,
      durationSeconds: this.safeDuration(durationSeconds),
      source: normaliseSource(source),
      instance: 1,
    };
    this.current = null;
  }

  /**
   * Called from the media `playing` event. Arms the instance (so stale ticks
   * from the previous source cannot be credited) and creates it lazily after a
   * `beginTrack` or a repeat.
   */
  arm(position: number, durationSeconds?: number): void {
    const now = this.now();
    const duration = this.safeDuration(durationSeconds);

    if (!this.current) {
      if (!this.pending) return;
      if (duration > 0) this.pending.durationSeconds = duration;
      this.current = this.createInstance(this.pending, position, now);
      return;
    }

    if (duration > 0) this.applyDuration(this.current, duration);
    this.current.armed = true;
    this.current.lastPos = Number.isFinite(position) ? position : this.current.lastPos;
    this.current.lastNow = now;
  }

  /** Called from the media `timeupdate` event. */
  tick(
    position: number,
    state: { playing: boolean; seeking: boolean; duration?: number },
  ): void {
    const current = this.current;
    if (!current || !current.armed || !Number.isFinite(position)) return;

    const now = this.now();
    if (state.duration && Number.isFinite(state.duration) && state.duration > 0) {
      this.applyDuration(current, state.duration);
    }

    const dt = (now - current.lastNow) / 1000;
    const dp = position - current.lastPos;
    const previousPos = current.lastPos;

    current.lastPos = position;
    current.lastNow = now;
    current.snapshot.position = position;

    // Pauses and seeks are not listening. Keep the clock honest, credit zero.
    if (!state.playing || state.seeking || dt <= 0) return;

    if (dp < -0.5) {
      const trackDuration = current.snapshot.durationSeconds;
      const wrapped =
        position <= 3 &&
        trackDuration > 0 &&
        previousPos >= Math.max(0, trackDuration - 3);
      if (wrapped) this.startNextInstance(position);
      return;
    }

    // A forward seek moves the media clock much faster than wall time.
    if (dp > dt + 1) return;

    current.snapshot.listened += Math.max(0, dp);

    if (
      !current.snapshot.qualified &&
      current.snapshot.listened >= current.snapshot.thresholdSeconds
    ) {
      current.snapshot.qualified = true;
      this.onQualified({ ...current.snapshot });
    }
  }

  /**
   * `ended` event. Marks the instance complete and prepares the same track for
   * a repeat instance. A `playing` event (repeat-one) calls `arm` again.
   */
  endTrack(): void {
    const previous = this.current?.snapshot;
    if (!previous) return;
    this.finalizeCurrent(true);
    this.pending = {
      trackId: previous.trackId,
      durationSeconds: previous.durationSeconds,
      source: "repeat",
      instance: previous.instance + 1,
    };
  }

  /** Finalize the current instance without marking it complete. */
  finalize(_reason: string): void {
    this.finalizeCurrent(false);
  }

  private startNextInstance(position: number): void {
    const previous = this.current?.snapshot;
    if (!previous) return;
    this.finalizeCurrent(false);
    this.pending = {
      trackId: previous.trackId,
      durationSeconds: previous.durationSeconds,
      source: "repeat",
      instance: previous.instance + 1,
    };
    this.current = this.createInstance(this.pending, position, this.now());
  }

  private finalizeCurrent(completed: boolean): void {
    const current = this.current;
    if (!current) return;
    if (completed) current.snapshot.completed = true;
    current.snapshot.position = current.lastPos;
    this.current = null;
    this.onFinalized({ ...current.snapshot });
  }

  private createInstance(
    pending: PendingTrack,
    position: number,
    now: number,
  ): CurrentInstance {
    return {
      snapshot: {
        clientPlayId: this.newId(),
        trackId: pending.trackId,
        instance: pending.instance,
        listened: 0,
        position: Number.isFinite(position) ? position : 0,
        qualified: false,
        completed: false,
        source: pending.source,
        thresholdSeconds: qualifiedThreshold(pending.durationSeconds),
        durationSeconds: pending.durationSeconds,
      },
      armed: true,
      lastPos: Number.isFinite(position) ? position : 0,
      lastNow: now,
    };
  }

  private applyDuration(current: CurrentInstance, duration: number): void {
    current.snapshot.durationSeconds = duration;
    if (!current.snapshot.qualified) {
      current.snapshot.thresholdSeconds = qualifiedThreshold(duration);
    }
  }

  private safeDuration(duration: number | undefined): number {
    return typeof duration === "number" && Number.isFinite(duration) && duration > 0
      ? duration
      : 0;
  }
}
