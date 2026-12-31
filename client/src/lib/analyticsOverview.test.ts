import { describe, expect, it } from "vitest";
import {
  computeDelta,
  computePointDelta,
  formatCompactNumber,
  formatDayShort,
  formatHours,
  formatPercent,
  formatRouteLabel,
  formatSeconds,
} from "./analyticsOverview";

describe("formatCompactNumber", () => {
  it("leaves small numbers alone", () => {
    expect(formatCompactNumber(0)).toBe("0");
    expect(formatCompactNumber(42)).toBe("42");
    expect(formatCompactNumber(999)).toBe("999");
  });

  it("uses compact suffixes with up to one decimal", () => {
    expect(formatCompactNumber(1000)).toBe("1K");
    expect(formatCompactNumber(1200)).toBe("1.2K");
    expect(formatCompactNumber(12345)).toBe("12.3K");
    expect(formatCompactNumber(123456)).toBe("123K");
    expect(formatCompactNumber(3_400_000)).toBe("3.4M");
    expect(formatCompactNumber(1_100_000_000)).toBe("1.1B");
  });

  it("handles negative and non-finite values", () => {
    expect(formatCompactNumber(-1500)).toBe("-1.5K");
    expect(formatCompactNumber(Number.NaN)).toBe("0");
  });
});

describe("formatPercent", () => {
  it("formats rates with one decimal by default", () => {
    expect(formatPercent(66.7)).toBe("66.7%");
    expect(formatPercent(0)).toBe("0.0%");
    expect(formatPercent(100)).toBe("100.0%");
  });

  it("supports custom precision and non-finite input", () => {
    expect(formatPercent(66.66, 0)).toBe("67%");
    expect(formatPercent(Number.POSITIVE_INFINITY)).toBe("0.0%");
  });
});

describe("formatHours", () => {
  it("keeps one decimal below 1000 hours", () => {
    expect(formatHours(0)).toBe("0.0h");
    expect(formatHours(1.7)).toBe("1.7h");
    expect(formatHours(42)).toBe("42.0h");
  });

  it("compacts large hour totals", () => {
    expect(formatHours(1200)).toBe("1.2K h");
  });

  it("clamps negative values to zero", () => {
    expect(formatHours(-5)).toBe("0.0h");
  });
});

describe("formatSeconds", () => {
  it("formats seconds, minutes, and hours", () => {
    expect(formatSeconds(0)).toBe("0s");
    expect(formatSeconds(45)).toBe("45s");
    expect(formatSeconds(600)).toBe("10m");
    expect(formatSeconds(2700)).toBe("45m");
    expect(formatSeconds(3660)).toBe("1h 1m");
    expect(formatSeconds(7200)).toBe("2h");
  });
});

describe("computeDelta", () => {
  it("computes signed percentage changes", () => {
    expect(computeDelta(150, 100)).toEqual({ direction: "up", percent: 50, label: "+50.0%" });
    expect(computeDelta(80, 100)).toEqual({ direction: "down", percent: -20, label: "-20.0%" });
    expect(computeDelta(100, 100)).toEqual({ direction: "flat", percent: 0, label: "0.0%" });
  });

  it("marks growth from zero as New and zero-to-zero as flat", () => {
    expect(computeDelta(5, 0)).toEqual({ direction: "up", percent: null, label: "New" });
    expect(computeDelta(0, 0)).toEqual({ direction: "flat", percent: 0, label: "0.0%" });
    expect(computeDelta(0, 5)).toEqual({ direction: "down", percent: -100, label: "-100.0%" });
  });
});

describe("computePointDelta", () => {
  it("reports differences in percentage points", () => {
    expect(computePointDelta(66.7, 50)).toEqual({
      direction: "up",
      points: 16.7,
      label: "+16.7 pts",
    });
    expect(computePointDelta(40, 50)).toEqual({
      direction: "down",
      points: -10,
      label: "-10.0 pts",
    });
    expect(computePointDelta(50, 50)).toEqual({
      direction: "flat",
      points: 0,
      label: "0.0 pts",
    });
  });
});

describe("formatDayShort", () => {
  it("converts ISO days to MM/DD", () => {
    expect(formatDayShort("2026-12-31")).toBe("12/31");
    expect(formatDayShort("not-a-day")).toBe("not-a-day");
  });
});

describe("formatRouteLabel", () => {
  it("maps known usage metric keys to friendly labels", () => {
    expect(formatRouteLabel("api.post.tracks-create")).toBe("Upload track");
    expect(formatRouteLabel("api.get.search")).toBe("Search");
    expect(formatRouteLabel("api.post.playlists_list_or_create")).toBe("Create playlist");
    expect(formatRouteLabel("api.post.add_track_to_playlist")).toBe("Playlists: add track");
    expect(formatRouteLabel("api.post.track_shares")).toBe("Share track");
  });

  it("falls back to the server label, then a humanized metric", () => {
    expect(formatRouteLabel("api.get.custom-thing", "Custom view")).toBe("Custom view");
    expect(formatRouteLabel("api.get.unmapped_route")).toBe("Unmapped route");
    expect(formatRouteLabel("api.post.unmapped_route")).toBe("Create unmapped route");
    expect(formatRouteLabel("")).toBe("Unknown route");
  });
});
