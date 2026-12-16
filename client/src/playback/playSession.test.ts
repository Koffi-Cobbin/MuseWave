import { describe, expect, it } from "vitest";
import {
  PlaySessionTracker,
  qualifiedThreshold,
  type PlaySnapshot,
} from "./playSession";

function harness() {
  let clock = 1_000;
  let ids = 0;
  const qualified: PlaySnapshot[] = [];
  const finalized: PlaySnapshot[] = [];
  const tracker = new PlaySessionTracker({
    now: () => clock,
    newId: () => `play-${++ids}`,
    onQualified: (snapshot) => qualified.push(snapshot),
    onFinalized: (snapshot) => finalized.push(snapshot),
  });
  const advance = (seconds: number) => {
    clock += seconds * 1000;
  };
  /** Simulate `seconds` of continuous playback in 250 ms ticks. */
  const play = (from: number, seconds: number, duration = 200) => {
    const step = 0.25;
    for (let offset = step; offset <= seconds + 1e-9; offset += step) {
      advance(step);
      tracker.tick(from + offset, { playing: true, seeking: false, duration });
    }
    return from + seconds;
  };
  return { tracker, qualified, finalized, advance, play };
}

describe("qualifiedThreshold", () => {
  it("uses 30s for long tracks", () => {
    expect(qualifiedThreshold(200)).toBe(30);
    expect(qualifiedThreshold(60)).toBe(30);
  });

  it("uses half the duration for short tracks", () => {
    expect(qualifiedThreshold(0)).toBe(30);
    expect(qualifiedThreshold(20)).toBe(10);
    expect(qualifiedThreshold(5)).toBe(2.5);
  });
});

describe("PlaySessionTracker", () => {
  it("qualifies once after 30s of continuous playback", () => {
    const { tracker, qualified, play } = harness();
    tracker.beginTrack("t1", 200, "manual");
    tracker.arm(0);
    play(0, 30);
    expect(qualified).toHaveLength(1);
    expect(qualified[0].listened).toBeCloseTo(30, 5);
    expect(qualified[0].instance).toBe(1);
  });

  it("does not credit a forward seek", () => {
    const { tracker, qualified, advance } = harness();
    tracker.beginTrack("t1", 200, "manual");
    tracker.arm(0);
    advance(0.25);
    tracker.tick(0.25, { playing: true, seeking: false, duration: 200 });
    // Jump from 0.25s to 60s within 250ms.
    advance(0.25);
    tracker.tick(60, { playing: true, seeking: false, duration: 200 });
    expect(qualified).toHaveLength(0);
    expect(tracker.snapshot?.listened).toBeCloseTo(0.25, 5);

    // Listening from the new position still qualifies, after 30s more.
    let position = 60;
    for (let i = 0; i < 120; i += 1) {
      position += 0.25;
      advance(0.25);
      tracker.tick(position, { playing: true, seeking: false, duration: 200 });
    }
    expect(qualified).toHaveLength(1);
  });

  it("does not credit paused or seeking time", () => {
    const h = harness();
    h.tracker.beginTrack("t1", 200, "manual");
    h.tracker.arm(0);
    // Paused for 10s: the media position does not move.
    h.advance(10);
    h.tracker.tick(0, { playing: false, seeking: false, duration: 200 });
    // Seeking for 10s: still no credit.
    h.advance(10);
    h.tracker.tick(0, { playing: true, seeking: true, duration: 200 });
    expect(h.tracker.snapshot?.listened).toBeCloseTo(0, 5);
    // Normal playback resumes.
    h.advance(0.25);
    h.tracker.tick(0.25, { playing: true, seeking: false, duration: 200 });
    expect(h.tracker.snapshot?.listened).toBeCloseTo(0.25, 5);
  });

  it("credits background playback when the media and wall clocks agree", () => {
    const h = harness();
    h.tracker.beginTrack("t1", 200, "manual");
    h.tracker.arm(0);
    // One tick after 10s of background playback.
    h.advance(10);
    h.tracker.tick(10, { playing: true, seeking: false, duration: 200 });
    expect(h.tracker.snapshot?.listened).toBeCloseTo(10, 5);
  });

  it("counts a loop as a new instance", () => {
    const h = harness();
    h.tracker.beginTrack("t1", 10, "manual");
    h.tracker.arm(0);
    let position = h.play(0, 9.75, 10);
    expect(position).toBeCloseTo(9.75, 5);
    // Wrap from 9.75s back to 0.1s.
    h.advance(0.25);
    h.tracker.tick(0.1, { playing: true, seeking: false, duration: 10 });
    expect(h.finalized).toHaveLength(1);
    expect(h.finalized[0].qualified).toBe(true);
    expect(h.tracker.snapshot?.instance).toBe(2);
    expect(h.tracker.snapshot?.source).toBe("repeat");

    // The second instance must earn its own qualification.
    h.play(0.1, 5, 10);
    expect(h.qualified.map((item) => item.instance)).toEqual([1, 2]);
  });

  it("counts a repeat after `ended` as a new instance", () => {
    const h = harness();
    h.tracker.beginTrack("t1", 200, "manual");
    h.tracker.arm(0);
    h.play(0, 31);
    h.tracker.endTrack();
    expect(h.finalized.at(-1)?.completed).toBe(true);
    expect(h.finalized.at(-1)?.qualified).toBe(true);

    h.tracker.arm(0);
    expect(h.tracker.snapshot?.instance).toBe(2);
    h.play(0, 30);
    expect(h.qualified).toHaveLength(2);
  });

  it("does not start a new instance on a backward seek", () => {
    const h = harness();
    h.tracker.beginTrack("t1", 200, "manual");
    h.tracker.arm(0);
    h.play(0, 40);
    // Scrub back to 10s mid-track.
    h.advance(0.25);
    h.tracker.tick(10, { playing: true, seeking: false, duration: 200 });
    expect(h.finalized).toHaveLength(0);
    expect(h.tracker.snapshot?.instance).toBe(1);
  });

  it("ignores ticks before the instance is armed", () => {
    const h = harness();
    h.tracker.beginTrack("t1", 200, "manual");
    h.play(0, 40);
    expect(h.qualified).toHaveLength(0);
    expect(h.tracker.snapshot).toBeNull();
  });

  it("finalizes an unqualified instance without qualifying it", () => {
    const h = harness();
    h.tracker.beginTrack("t1", 200, "manual");
    h.tracker.arm(0);
    h.play(0, 5);
    h.tracker.finalize("pagehide");
    expect(h.qualified).toHaveLength(0);
    expect(h.finalized).toHaveLength(1);
    expect(h.finalized[0].qualified).toBe(false);
    expect(h.finalized[0].listened).toBeCloseTo(5, 5);
  });
});
