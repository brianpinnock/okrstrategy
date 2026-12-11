import { describe, expect, it } from "vitest";
import {
  formatKpiValue,
  isDateCode,
  kpiStatus,
  kpiTrend,
  limitsProblem,
  readingDue,
  readingPeriod,
} from "./kpi";

describe("kpiStatus", () => {
  const up = { direction: "up" as const, target: 100, threshold: 80 };
  const down = { direction: "down" as const, target: 3, threshold: 5 };

  it("reads values against the target and threshold when higher is better", () => {
    expect(kpiStatus(up, 100)).toBe("on_target");
    expect(kpiStatus(up, 120)).toBe("on_target");
    expect(kpiStatus(up, 90)).toBe("watch");
    expect(kpiStatus(up, 80)).toBe("watch");
    expect(kpiStatus(up, 79)).toBe("off_target");
  });

  it("reads values the other way round when lower is better", () => {
    expect(kpiStatus(down, 2)).toBe("on_target");
    expect(kpiStatus(down, 4)).toBe("watch");
    expect(kpiStatus(down, 6)).toBe("off_target");
  });

  it("treats a miss with no threshold as off target", () => {
    expect(kpiStatus({ ...up, threshold: null }, 99)).toBe("off_target");
  });

  it("handles missing readings and missing targets", () => {
    expect(kpiStatus(up, null)).toBe("no_data");
    expect(kpiStatus({ ...up, target: null, threshold: null }, 5)).toBe("no_target");
  });
});

describe("limitsProblem", () => {
  it("accepts a threshold on the right side of the target", () => {
    expect(limitsProblem({ direction: "up", target: 100, threshold: 80 })).toBeNull();
    expect(limitsProblem({ direction: "down", target: 3, threshold: 5 })).toBeNull();
    expect(limitsProblem({ direction: "up", target: 100, threshold: null })).toBeNull();
  });

  it("rejects a threshold on the wrong side, equal to, or without a target", () => {
    expect(limitsProblem({ direction: "up", target: 100, threshold: 120 })).toMatch(/below/);
    expect(limitsProblem({ direction: "down", target: 3, threshold: 1 })).toMatch(/above/);
    expect(limitsProblem({ direction: "up", target: 100, threshold: 100 })).toMatch(/differ/);
    expect(limitsProblem({ direction: "up", target: null, threshold: 5 })).toMatch(/target/);
  });
});

describe("kpiTrend", () => {
  it("compares the last two readings in the KPI's direction", () => {
    expect(kpiTrend([1, 5, 7], "up")).toBe("improving");
    expect(kpiTrend([1, 7, 5], "up")).toBe("worsening");
    expect(kpiTrend([7, 5], "down")).toBe("improving");
    expect(kpiTrend([5, 5], "up")).toBe("flat");
    expect(kpiTrend([5], "up")).toBe("none");
  });
});

describe("readingDue", () => {
  const today = new Date(2026, 11, 11); // Friday 11 December 2026, ISO week 50

  it("is due with no readings at all", () => {
    expect(readingDue("monthly", null, today)).toBe(true);
  });

  it("is not due once the current period has a reading", () => {
    expect(readingDue("weekly", "2026-12-07", today)).toBe(false);
    expect(readingDue("monthly", "2026-12-01", today)).toBe(false);
    expect(readingDue("quarterly", "2026-10-01", today)).toBe(false);
  });

  it("is due when the last reading is from an earlier period", () => {
    expect(readingDue("weekly", "2026-12-06", today)).toBe(true);
    expect(readingDue("monthly", "2026-11-30", today)).toBe(true);
    expect(readingDue("quarterly", "2026-09-30", today)).toBe(true);
  });

  it("names the period a date falls in", () => {
    expect(readingPeriod("weekly", today)).toBe("2026-W50");
    expect(readingPeriod("monthly", today)).toBe("2026-12");
    expect(readingPeriod("quarterly", today)).toBe("2026-Q4");
  });
});

describe("helpers", () => {
  it("checks date codes", () => {
    expect(isDateCode("2026-12-11")).toBe(true);
    expect(isDateCode("2026-02-30")).toBe(false);
    expect(isDateCode("11/12/2026")).toBe(false);
  });

  it("formats values with their unit", () => {
    expect(formatKpiValue(42.5, "%")).toBe("42.5%");
    expect(formatKpiValue(1200, "clients")).toBe("1,200 clients");
    expect(formatKpiValue(3, null)).toBe("3");
    expect(formatKpiValue(44, "$")).toBe("$44");
    expect(formatKpiValue(-1500, "R")).toBe("-R1,500");
  });
});
