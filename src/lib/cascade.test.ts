import { describe, expect, it } from "vitest";
import { buildCascade, periodMatchesLevel, periodYear } from "./cascade";
import { isMidPeriod, periodEnd, periodStart } from "./focus";

describe("periods by level", () => {
  it("uses years for annual goals and quarters for objectives", () => {
    expect(periodMatchesLevel("annual", "2027")).toBe(true);
    expect(periodMatchesLevel("annual", "2027-Q1")).toBe(false);
    expect(periodMatchesLevel("quarterly", "2027-Q1")).toBe(true);
    expect(periodMatchesLevel("quarterly", "2027")).toBe(false);
    expect(periodYear("2027-Q3")).toBe("2027");
  });

  it("knows where a year starts and ends", () => {
    expect(periodStart("2027")).toEqual(new Date(2027, 0, 1));
    expect(periodEnd("2027")).toEqual(new Date(2028, 0, 1));
    expect(isMidPeriod("2027", new Date(2027, 6, 1))).toBe(true);
    expect(isMidPeriod("2027", new Date(2027, 0, 5))).toBe(false);
  });
});

describe("buildCascade", () => {
  const goals = [
    { id: "a", level: "annual" as const, period: "2027", parentId: null },
    { id: "b", level: "annual" as const, period: "2026", parentId: null },
    { id: "q2", level: "quarterly" as const, period: "2027-Q2", parentId: "a" },
    { id: "q1", level: "quarterly" as const, period: "2027-Q1", parentId: "a" },
    { id: "lost", level: "quarterly" as const, period: "2027-Q1", parentId: null },
    { id: "gone", level: "quarterly" as const, period: "2027-Q1", parentId: "parked-goal" },
  ];

  it("nests quarterly objectives under their annual goal, years in order", () => {
    const { cascade } = buildCascade(goals);
    expect(cascade.map((y) => y.year)).toEqual(["2026", "2027"]);
    expect(cascade[1].goals[0].children.map((c) => c.id)).toEqual(["q1", "q2"]);
  });

  it("flags objectives that link to nothing above them", () => {
    expect(buildCascade(goals).unlinked.map((g) => g.id)).toEqual(["lost", "gone"]);
  });
});
