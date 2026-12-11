import { describe, expect, it } from "vitest";
import { type CheckInput, checkStrategy, checkSummary, findBuzzwords, strategyReviewInput } from "./strategy-check";

const empty: CheckInput = {
  year: "2026",
  quarter: "2026-Q4",
  today: "2026-12-11",
  strategy: null,
  elements: [],
  goals: [],
  notDoing: [],
  risks: [],
  premortemObjectiveIds: [],
};

const goal = (over: Partial<CheckInput["goals"][number]> = {}): CheckInput["goals"][number] => ({
  id: "g1",
  title: "Grow repeat bookings",
  level: "annual",
  period: "2026",
  choiceId: null,
  parentId: null,
  keyResultCount: 2,
  team: null,
  ...over,
});

const byId = (input: CheckInput) => new Map(checkStrategy(input).map((c) => [c.id, c]));

describe("findBuzzwords", () => {
  it("finds whole words and phrases, case ignored, once each", () => {
    expect(findBuzzwords("We will Leverage synergies and leverage our world-class team")).toEqual([
      "leverage",
      "synergies",
      "world-class",
    ]);
  });

  it("ignores parts of other words", () => {
    expect(findBuzzwords("Leveraged buyouts and excellent service")).toEqual([]);
  });
});

describe("checkStrategy", () => {
  it("flags an empty strategy as missing its diagnosis and policy", () => {
    const checks = byId(empty);
    expect(checks.get("diagnosis")?.ok).toBe(false);
    expect(checks.get("diagnosis")?.severity).toBe("problem");
    expect(checks.get("guiding-policy")?.ok).toBe(false);
    expect(checks.get("not-doing")?.ok).toBe(false);
    // Nothing to judge yet, so no risk checks.
    expect(checks.has("premortems")).toBe(false);
  });

  it("calls out goals with no guiding policy", () => {
    const checks = byId({ ...empty, goals: [goal()] });
    expect(checks.get("guiding-policy")?.title).toBe("1 annual goal but no guiding policy");
  });

  it("warns on a very short diagnosis and passes a full one", () => {
    const short = byId({ ...empty, strategy: { diagnosis: "Sales are down", crux: null, guidingPolicy: null, aspiration: null, economicEngine: null } });
    expect(short.get("diagnosis")?.ok).toBe(true);
    expect(short.get("diagnosis-depth")?.ok).toBe(false);
    const long = byId({
      ...empty,
      strategy: {
        diagnosis:
          "Repeat bookings fell by a third after the second shop opened because the workshop is now booked three weeks out and regulars go elsewhere.",
        crux: "Workshop capacity",
        guidingPolicy: "Serve regulars first",
        aspiration: null,
        economicEngine: null,
      },
    });
    expect(long.get("diagnosis-depth")?.ok).toBe(true);
    expect(long.get("crux")?.ok).toBe(true);
  });

  it("lists buzzwords with where they are", () => {
    const checks = byId({
      ...empty,
      strategy: { diagnosis: null, crux: null, guidingPolicy: "Leverage our brand", aspiration: null, economicEngine: null },
      elements: [{ id: "e1", kind: "how_to_win", text: "World-class service" }],
    });
    expect(checks.get("buzzwords")?.items?.map((i) => i.label)).toEqual([
      "“leverage” in the guiding policy",
      "“world-class” in “World-class service”",
    ]);
  });

  it("flags too many goals, goals without key results and objectives with no annual goal", () => {
    const annual = Array.from({ length: 6 }, (_, i) => goal({ id: `a${i}`, title: `Goal ${i}`, keyResultCount: 0 }));
    const checks = byId({
      ...empty,
      goals: [
        ...annual,
        goal({ id: "q1", title: "No KRs", level: "quarterly", period: "2026-Q4", keyResultCount: 0, parentId: "a0" }),
        goal({ id: "q2", title: "Orphan", level: "quarterly", period: "2026-Q4" }),
      ],
    });
    expect(checks.get("annual-count")?.ok).toBe(false);
    expect(checks.get("key-results")?.items?.map((i) => i.label)).toEqual(["No KRs"]);
    expect(checks.get("objectives-linked")?.items?.map((i) => i.label)).toEqual(["Orphan"]);
  });

  it("counts too many objectives per team in the quarter", () => {
    const team = { id: "t1", name: "Workshop" };
    const qs = Array.from({ length: 6 }, (_, i) => goal({ id: `q${i}`, level: "quarterly", period: "2026-Q4", team }));
    expect(byId({ ...empty, goals: qs }).get("quarter-count")?.items).toEqual([{ label: "Workshop: 6 objectives" }]);
  });

  it("checks choices against annual goals only when there are choices", () => {
    expect(byId(empty).has("choices-served")).toBe(false);
    const checks = byId({
      ...empty,
      elements: [{ id: "c1", kind: "where_to_play", text: "Commuters" }],
      goals: [goal({ choiceId: null })],
    });
    expect(checks.get("choices-served")?.items).toEqual([{ label: "Commuters" }]);
    expect(checks.get("goals-tied")?.ok).toBe(false);
  });

  it("passes the trade-off check when something was parked this year", () => {
    expect(byId({ ...empty, notDoing: [{ period: "2026-Q3" }] }).get("not-doing")?.ok).toBe(true);
    expect(byId({ ...empty, notDoing: [{ period: "2025" }] }).get("not-doing")?.ok).toBe(false);
  });

  it("asks for pre-mortems and owners on high risks", () => {
    const risk = {
      id: "r1",
      title: "Mechanic leaves",
      objectiveId: "g2",
      status: "open" as const,
      likelihood: 4,
      impact: 5,
      ownerId: null,
      mitigation: null,
      reviewOn: "2026-12-01",
    };
    const checks = byId({
      ...empty,
      goals: [goal(), goal({ id: "g2", title: "Second" }), goal({ id: "g3", title: "Third" })],
      risks: [risk],
      premortemObjectiveIds: ["g3"],
    });
    expect(checks.get("premortems")?.items).toEqual([{ label: "Grow repeat bookings", href: "/objectives/g1/premortem" }]);
    expect(checks.get("risks-owned")?.ok).toBe(false);
    expect(checks.get("risks-planned")?.ok).toBe(false);
    expect(checks.get("risks-reviewed")?.ok).toBe(false);
    expect(checks.get("risks-scored")?.ok).toBe(true);
  });

  it("summarises passes, problems and warnings", () => {
    const summary = checkSummary(checkStrategy(empty));
    expect(summary.passed + summary.problems + summary.warnings).toBe(summary.total);
    expect(summary.problems).toBe(2);
  });
});

describe("strategyReviewInput", () => {
  it("writes the strategy, choices and current goals as plain text", () => {
    const text = strategyReviewInput({
      ...empty,
      strategy: { diagnosis: "D", crux: null, guidingPolicy: "P", aspiration: null, economicEngine: null },
      elements: [{ id: "e", kind: "where_to_play", text: "Commuters" }],
      goals: [goal(), goal({ id: "q", title: "Fix bookings", level: "quarterly", period: "2026-Q4", team: { id: "t", name: "Workshop" } })],
    });
    expect(text).toContain("Diagnosis: D");
    expect(text).toContain("Where to play: Commuters");
    expect(text).toContain("Annual goal 2026: Grow repeat bookings");
    expect(text).toContain("Objective 2026-Q4 (Workshop): Fix bookings");
  });
});
