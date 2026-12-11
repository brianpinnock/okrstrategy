import { describe, expect, it } from "vitest";
import { type GoalInput, type OnePageInput, buildOnePage, onePageCsv } from "./one-page";

const goal = (over: Partial<GoalInput>): GoalInput => ({
  id: "g",
  title: "Goal",
  level: "quarterly",
  period: "2026-Q4",
  status: "active",
  isTopPriority: false,
  kind: "committed",
  parentId: null,
  choiceId: null,
  parkedReason: null,
  owner: { name: "Sam" },
  team: null,
  keyResults: [{ startValue: 0, targetValue: 10, currentValue: 5, checkIns: [{ confidence: 3 }, { confidence: 7 }] }],
  ...over,
});

const input = (over: Partial<OnePageInput> = {}): OnePageInput => ({
  workspaceName: "Acme",
  year: "2026",
  quarter: "2026-Q4",
  identity: { purpose: "Help small firms grow", longTermGoal: "1,000 clients", longTermYear: 2035 },
  values: [{ name: "Candour", behaviours: null }],
  strategy: { diagnosis: "Churn is high.", crux: "Onboarding is slow.", guidingPolicy: "Fix onboarding first.", aspiration: null, economicEngine: "Profit per client" },
  elements: [
    { id: "c1", kind: "where_to_play", text: "Firms of 20 to 200 people" },
    { id: "m1", kind: "momentum_step", text: "Happy clients" },
    { id: "m2", kind: "momentum_step", text: "Referrals" },
  ],
  goals: [
    goal({ id: "a1", title: "Double revenue", level: "annual", period: "2026", choiceId: "c1" }),
    goal({ id: "q1", title: "Ship onboarding", parentId: "a1" }),
    goal({ id: "q2", title: "Win mid-size firms", isTopPriority: true, team: { id: "t1", name: "Sales" } }),
    goal({ id: "q3", title: "Last quarter", period: "2026-Q3" }),
    goal({ id: "p1", title: "Enter Europe", status: "parked", parkedReason: "Not before we fix churn" }),
  ],
  kpis: [
    { id: "k1", name: "Churn", unit: "%", target: 2, isEngine: false, owner: { name: "Sam" }, team: null, summary: { status: "off_target", trend: "worsening", latest: { value: 4 } } },
    { id: "k2", name: "Profit per client", unit: "R", target: null, isEngine: true, owner: { name: "Lee" }, team: null, summary: { status: "no_target", trend: "none", latest: null } },
  ],
  ...over,
});

describe("buildOnePage", () => {
  it("assembles the page from why down to not doing", () => {
    const page = buildOnePage(input());
    expect(page.empty).toBe(false);
    expect(page.strategy.challenge).toBe("Churn is high. Onboarding is slow.");
    expect(page.strategy.lists).toEqual([{ kind: "where_to_play", label: "Where to play", items: ["Firms of 20 to 200 people"] }]);
    expect(page.strategy.momentum).toEqual(["Happy clients", "Referrals"]);
    expect(page.annualGoals).toEqual([
      { id: "a1", title: "Double revenue", progress: 0.5, choice: "Firms of 20 to 200 people", quarterly: 1, horizon: null },
    ]);
    // Whole workspace first, then teams; last quarter's objective left out.
    expect(page.byTeam.map((g) => [g.team, g.objectives.map((o) => o.id)])).toEqual([
      [null, ["q1"]],
      ["Sales", ["q2"]],
    ]);
    expect(page.byTeam[0].objectives[0]).toMatchObject({ serves: "Double revenue", flag: "low", progress: 0.5 });
    // The economic engine KPI comes first.
    expect(page.kpis.map((k) => k.id)).toEqual(["k2", "k1"]);
    expect(page.kpis[1]).toMatchObject({ value: "4%", target: "2%" });
    expect(page.notDoing).toEqual([{ id: "p1", title: "Enter Europe", reason: "Not before we fix churn" }]);
  });

  it("shows each goal's horizon and the mix in one line", () => {
    expect(buildOnePage(input()).horizonMix).toBeNull();
    const page = buildOnePage(
      input({
        goals: [
          goal({ id: "a1", title: "Double revenue", level: "annual", period: "2026", horizon: "core" }),
          goal({ id: "q1", title: "Ship onboarding", horizon: "core" }),
          goal({ id: "q2", title: "Try a new market", horizon: "options" }),
          goal({ id: "q3", title: "Untagged" }),
          goal({ id: "q4", title: "Last quarter", period: "2026-Q3", horizon: "emerging" }),
        ],
      }),
    );
    expect(page.annualGoals[0].horizon).toBe("core");
    expect(page.byTeam[0].objectives.find((o) => o.id === "q2")?.horizon).toBe("options");
    expect(page.horizonMix).toEqual({
      line: "Core 2 · Emerging 0 · Options 1 · 1 untagged",
      verdict: "Heavy on options: 33% against a 10% target",
    });
    expect(onePageCsv(page)).toContain("Horizons,Core 2 · Emerging 0 · Options 1 · 1 untagged,Heavy on options: 33% against a 10% target");
  });

  it("knows when nothing has been written", () => {
    const page = buildOnePage(
      input({ identity: null, values: [], strategy: null, elements: [], goals: [], kpis: [] }),
    );
    expect(page.empty).toBe(true);
  });
});

describe("onePageCsv", () => {
  it("writes one item per row, quoting commas and defusing formulas", () => {
    const page = buildOnePage(input());
    page.notDoing.push({ id: "p2", title: "=HYPERLINK(\"x\")", reason: null });
    const csv = onePageCsv(page);
    expect(csv.startsWith("﻿Section,Item,Detail,Status,Progress,Owner,Team\r\n")).toBe(true);
    expect(csv).toContain('Long-term goal,"1,000 clients",By 2035');
    expect(csv).toContain("Objectives 2026-Q4,Win mid-size firms,Top priority,Low confidence,50%,Sam,Sales");
    expect(csv).toContain("KPIs,Churn,Now 4%; target 2%,Off target,,Sam,");
    expect(csv).toContain(`Not doing,"'=HYPERLINK(""x"")",`);
  });
});
