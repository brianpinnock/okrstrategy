import { describe, expect, it } from "vitest";
import { currentPeriod, keyResultProgress, objectiveProgress } from "./progress";

describe("keyResultProgress", () => {
  it("measures an increasing target", () => {
    expect(keyResultProgress({ startValue: 10, targetValue: 50, currentValue: 30 })).toBe(0.5);
  });

  it("measures a decreasing target", () => {
    expect(keyResultProgress({ startValue: 8, targetValue: 3, currentValue: 4 })).toBeCloseTo(0.8);
  });

  it("caps at 100% and floors at 0%", () => {
    expect(keyResultProgress({ startValue: 0, targetValue: 10, currentValue: 15 })).toBe(1);
    expect(keyResultProgress({ startValue: 0, targetValue: 10, currentValue: -5 })).toBe(0);
  });

  it("handles a target equal to the start", () => {
    expect(keyResultProgress({ startValue: 5, targetValue: 5, currentValue: 5 })).toBe(1);
    expect(keyResultProgress({ startValue: 5, targetValue: 5, currentValue: 4 })).toBe(0);
  });
});

describe("objectiveProgress", () => {
  it("averages key results", () => {
    expect(
      objectiveProgress([
        { startValue: 0, targetValue: 10, currentValue: 10 },
        { startValue: 0, targetValue: 10, currentValue: 0 },
      ]),
    ).toBe(0.5);
  });

  it("is 0 with no key results", () => {
    expect(objectiveProgress([])).toBe(0);
  });
});

describe("currentPeriod", () => {
  it("returns the quarter code", () => {
    expect(currentPeriod(new Date(2027, 0, 15))).toBe("2027-Q1");
    expect(currentPeriod(new Date(2026, 11, 10))).toBe("2026-Q4");
  });
});
