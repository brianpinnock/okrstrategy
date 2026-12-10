import { describe, expect, it } from "vitest";
import { isWeekCode, isoWeek, needsCheckIn, shiftWeek, weekLabel, weekStart } from "./week";

describe("ISO weeks", () => {
  it("numbers weeks the ISO way, including across new year", () => {
    expect(isoWeek(new Date(2026, 11, 10))).toBe("2026-W50");
    expect(isoWeek(new Date(2027, 0, 1))).toBe("2026-W53");
    expect(isoWeek(new Date(2027, 0, 4))).toBe("2027-W01");
    expect(isoWeek(new Date(2024, 11, 30))).toBe("2025-W01");
  });

  it("finds the Monday and moves between weeks", () => {
    expect(weekStart("2026-W50")).toEqual(new Date(2026, 11, 7));
    expect(shiftWeek("2026-W53", 1)).toBe("2027-W01");
    expect(shiftWeek("2027-W01", -1)).toBe("2026-W53");
    expect(weekLabel("2026-W50")).toBe("7 Dec – 13 Dec 2026");
  });

  it("validates week codes", () => {
    expect(isWeekCode("2026-W50")).toBe(true);
    expect(isWeekCode("2026-W54")).toBe(false);
    expect(isWeekCode("2026-50")).toBe(false);
  });

  it("asks for a check-in once a week", () => {
    const thursday = new Date(2026, 11, 10);
    expect(needsCheckIn(new Date(2026, 11, 8), thursday)).toBe(false);
    expect(needsCheckIn(new Date(2026, 11, 5), thursday)).toBe(true);
    expect(needsCheckIn(null, thursday)).toBe(true);
  });
});
