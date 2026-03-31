import { describe, expect, it } from "vitest";
import { clamp, formatDuration, formatRelativeTime } from "./index.ts";

describe("formatDuration", () => {
  it("formats milliseconds", () => {
    expect(formatDuration(500)).toBe("500ms");
  });

  it("formats seconds", () => {
    expect(formatDuration(5000)).toBe("5s");
  });

  it("formats minutes and seconds", () => {
    expect(formatDuration(125000)).toBe("2m 5s");
  });

  it("formats hours and minutes", () => {
    expect(formatDuration(7500000)).toBe("2h 5m");
  });

  it("formats days and hours", () => {
    expect(formatDuration(90000000)).toBe("1d 1h");
  });

  it("handles negative values", () => {
    expect(formatDuration(-5000)).toBe("5s");
  });
});

describe("formatRelativeTime", () => {
  const now = new Date("2026-03-30T12:00:00Z");

  it("formats past times", () => {
    const twoHoursAgo = new Date("2026-03-30T10:00:00Z");
    expect(formatRelativeTime(twoHoursAgo, now)).toBe("2 hours ago");
  });

  it("formats future times", () => {
    const inThreeDays = new Date("2026-04-02T12:00:00Z");
    expect(formatRelativeTime(inThreeDays, now)).toBe("in 3 days");
  });

  it("formats just now", () => {
    const justNow = new Date("2026-03-30T11:59:50Z");
    expect(formatRelativeTime(justNow, now)).toBe("just now");
  });
});

describe("clamp", () => {
  it("clamps below min", () => {
    expect(clamp(-5, 0, 10)).toBe(0);
  });

  it("clamps above max", () => {
    expect(clamp(15, 0, 10)).toBe(10);
  });

  it("returns value within range", () => {
    expect(clamp(5, 0, 10)).toBe(5);
  });
});
