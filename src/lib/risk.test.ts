import { describe, expect, it } from "vitest";
import { heatMap, parseReasons, premortemInput, reviewDue, riskAlerts, riskLevel, riskScore, sortRisks } from "./risk";

describe("riskScore and riskLevel", () => {
  it("is null and unscored until both parts are scored", () => {
    expect(riskScore({ likelihood: 3, impact: null })).toBeNull();
    expect(riskLevel({ likelihood: null, impact: 4 })).toBe("unscored");
  });

  it("bands the product of likelihood and impact", () => {
    expect(riskLevel({ likelihood: 2, impact: 2 })).toBe("low");
    expect(riskLevel({ likelihood: 1, impact: 5 })).toBe("medium");
    expect(riskLevel({ likelihood: 3, impact: 4 })).toBe("medium");
    expect(riskLevel({ likelihood: 3, impact: 5 })).toBe("high");
    expect(riskScore({ likelihood: 5, impact: 5 })).toBe(25);
  });
});

describe("parseReasons", () => {
  it("splits lines, strips bullets and numbers, drops repeats and blanks", () => {
    const text = "- The hire started late\n2) Customers ignored the email\n\n• the hire started late\n  ok\n*   Pricing was wrong";
    expect(parseReasons(text)).toEqual(["The hire started late", "Customers ignored the email", "Pricing was wrong"]);
  });

  it("cuts very long reasons", () => {
    expect(parseReasons("x".repeat(500))[0]).toHaveLength(200);
  });
});

describe("sorting, review dates and the heat map", () => {
  const at = (d: string) => new Date(`2026-12-${d}T00:00:00Z`);
  const risks = [
    { id: "a", likelihood: null, impact: null, createdAt: at("01") },
    { id: "b", likelihood: 2, impact: 2, createdAt: at("02") },
    { id: "c", likelihood: 5, impact: 4, createdAt: at("03") },
    { id: "d", likelihood: 4, impact: 5, createdAt: at("01") },
  ];

  it("puts the highest scores first, ties oldest first, unscored last", () => {
    expect(sortRisks(risks).map((r) => r.id)).toEqual(["d", "c", "b", "a"]);
  });

  it("counts scored risks per cell", () => {
    const grid = heatMap(risks);
    expect(grid[4][3]).toBe(1);
    expect(grid[3][4]).toBe(1);
    expect(grid.flat().reduce((a, b) => a + b, 0)).toBe(3);
  });

  it("is due for review on or after the date, only while open", () => {
    expect(reviewDue({ status: "open", reviewOn: "2026-12-11" }, "2026-12-11")).toBe(true);
    expect(reviewDue({ status: "open", reviewOn: "2026-12-12" }, "2026-12-11")).toBe(false);
    expect(reviewDue({ status: "closed", reviewOn: "2026-12-01" }, "2026-12-11")).toBe(false);
  });

  it("flags high risks with no owner or plan", () => {
    const base = { status: "open" as const, reviewOn: null, mitigation: null, ownerId: null };
    const alerts = riskAlerts(
      [
        { ...base, likelihood: 5, impact: 5 },
        { ...base, likelihood: 5, impact: 5, ownerId: "u", mitigation: "Plan" },
        { ...base, likelihood: 1, impact: 1 },
        { ...base, likelihood: 5, impact: 5, status: "closed" as const },
      ],
      "2026-12-11",
    );
    expect(alerts.high).toHaveLength(2);
    expect(alerts.highWithoutOwner).toHaveLength(1);
    expect(alerts.highWithoutPlan).toHaveLength(1);
  });
});

describe("premortemInput", () => {
  it("lists the objective, key results and what the team already wrote", () => {
    const text = premortemInput(
      {
        title: "Win the north",
        description: null,
        period: "2027-Q1",
        keyResults: [{ title: "Sign stores", startValue: 0, targetValue: 10, unit: "stores" }],
      },
      ["The rep left"],
    );
    expect(text).toContain("Objective: Win the north");
    expect(text).toContain("Key result 1: Sign stores (from 0 to 10 stores)");
    expect(text).toContain("- The rep left");
  });
});
