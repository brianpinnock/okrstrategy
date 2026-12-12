import { describe, expect, it } from "vitest";
import {
  type AttentionInput,
  commitmentSummary,
  completionRate,
  issueLink,
  issueTitleFor,
  linkColumns,
  meetingBriefInput,
  moveIssue,
  needsAttention,
  nextRank,
  parseLinkKey,
  lowChanceWords,
  reasonWeight,
  sortIssues,
} from "./meeting";
import { expectedProgress } from "./checkin-brief";
import { LOW_CHANCE, forecastKeyResult } from "./forecast";

// Thursday 10 December 2026; that week's Monday is 7 December.
const today = new Date(2026, 11, 10, 12);
const thisWeek = new Date(2026, 11, 8, 9);
const lastWeek = new Date(2026, 11, 4, 9);

const empty: AttentionInput = { objectives: [], kpis: [], risks: [], openLinks: [] };

describe("needsAttention", () => {
  it("is empty when everything is fine", () => {
    const items = needsAttention(
      {
        ...empty,
        objectives: [
          {
            id: "o1",
            title: "Grow",
            status: { tone: "on_track", reasons: ["on pace"] },
            keyResults: [{ id: "k1", title: "Sales", checkIns: [{ confidence: 8, createdAt: thisWeek }] }],
          },
        ],
        kpis: [{ id: "p1", name: "NPS", status: "on_target" }],
      },
      today,
    );
    expect(items).toEqual([]);
  });

  it("flags key results with no check-in since Monday, or never checked in", () => {
    const items = needsAttention(
      {
        ...empty,
        objectives: [
          {
            id: "o1",
            title: "Grow",
            status: { tone: "on_track", reasons: [] },
            keyResults: [
              { id: "k1", title: "Stale", checkIns: [{ confidence: 8, createdAt: lastWeek }] },
              { id: "k2", title: "New", checkIns: [] },
              { id: "k3", title: "Fresh", checkIns: [{ confidence: 8, createdAt: thisWeek }] },
            ],
          },
        ],
      },
      today,
    );
    expect(items.map((i) => [i.title, i.reasons.map((r) => r.words)])).toEqual([
      ["Stale", ["No check-in since Monday"]],
      ["New", ["Never checked in"]],
    ]);
    expect(items[0].context).toBe("Grow");
    expect(items[0].href).toBe("/objectives/o1");
  });

  it("puts every reason for one key result in one item, ranked by the worst", () => {
    const [item] = needsAttention(
      {
        ...empty,
        objectives: [
          {
            id: "o1",
            title: "Grow",
            status: { tone: "on_track", reasons: [] },
            keyResults: [
              {
                id: "k1",
                title: "Sales",
                checkIns: [
                  { confidence: 3, createdAt: lastWeek },
                  { confidence: 7, createdAt: new Date(2026, 10, 27) },
                ],
              },
            ],
          },
        ],
      },
      today,
    );
    expect(item.reasons.map((r) => r.reason)).toEqual(["low_confidence", "no_checkin"]);
    expect(item.weight).toBe(2);
  });

  it("says by how much confidence fell", () => {
    const [item] = needsAttention(
      {
        ...empty,
        objectives: [
          {
            id: "o1",
            title: "Grow",
            status: { tone: "on_track", reasons: [] },
            keyResults: [
              {
                id: "k1",
                title: "Sales",
                checkIns: [
                  { confidence: 6, createdAt: thisWeek },
                  { confidence: 8, createdAt: lastWeek },
                ],
              },
            ],
          },
        ],
      },
      today,
    );
    expect(item.reasons).toEqual([{ reason: "falling_confidence", words: "Confidence fell by 2 points to 6/10" }]);
  });

  it("orders off-track objectives, then high risks and KPIs off target, then the rest", () => {
    const items = needsAttention(
      {
        objectives: [
          {
            id: "o1",
            title: "Slipping",
            status: { tone: "at_risk", reasons: ["behind pace by 12 points"] },
            keyResults: [{ id: "k1", title: "Stale", checkIns: [{ confidence: 7, createdAt: lastWeek }] }],
          },
          {
            id: "o2",
            title: "Failing",
            status: { tone: "off_track", reasons: ["behind pace by 30 points"] },
            keyResults: [],
          },
        ],
        kpis: [
          { id: "p1", name: "Churn", status: "off_target" },
          { id: "p2", name: "NPS", status: "watch" },
        ],
        risks: [
          { id: "r1", title: "Supplier fails", status: "open", likelihood: 4, impact: 5, objectiveTitle: "Failing" },
          { id: "r2", title: "Small thing", status: "open", likelihood: 2, impact: 2, objectiveTitle: null },
          { id: "r3", title: "Closed one", status: "closed", likelihood: 5, impact: 5, objectiveTitle: null },
        ],
        openLinks: [{ kind: "kpi", id: "p1" }],
      },
      today,
    );
    expect(items.map((i) => i.title)).toEqual(["Failing", "Churn", "Supplier fails", "Slipping", "Stale"]);
    expect(items.find((i) => i.title === "Churn")?.onList).toBe(true);
    expect(items.find((i) => i.title === "Supplier fails")?.reasons[0].words).toBe("High risk (20 of 25)");
    expect(items.find((i) => i.title === "Failing")?.reasons[0].words).toBe("Off track: behind pace by 30 points");
  });
});

describe("issueTitleFor", () => {
  it("joins the subject and its first reason", () => {
    expect(issueTitleFor({ title: "Sales", reasons: [{ reason: "low_confidence", words: "Low confidence (3/10)" }] })).toBe(
      "Sales: low confidence (3/10)",
    );
  });
});

describe("ranking issues", () => {
  const issues = [
    { id: "a", rank: 2, createdAt: new Date(1) },
    { id: "b", rank: 0, createdAt: new Date(2) },
    { id: "c", rank: 0, createdAt: new Date(1) },
  ];

  it("sorts by rank, then oldest first", () => {
    expect(sortIssues(issues).map((i) => i.id)).toEqual(["c", "b", "a"]);
  });

  it("moves an issue up, down or to the top and renumbers from 0", () => {
    expect(moveIssue(issues, "a", "up")).toEqual([
      { id: "c", rank: 0 },
      { id: "a", rank: 1 },
      { id: "b", rank: 2 },
    ]);
    expect(moveIssue(issues, "c", "down").map((i) => i.id)).toEqual(["b", "c", "a"]);
    expect(moveIssue(issues, "a", "top").map((i) => i.id)).toEqual(["a", "c", "b"]);
  });

  it("leaves the ends where they are", () => {
    expect(moveIssue(issues, "c", "up").map((i) => i.id)).toEqual(["c", "b", "a"]);
    expect(moveIssue(issues, "a", "down").map((i) => i.id)).toEqual(["c", "b", "a"]);
  });

  it("puts new issues last", () => {
    expect(nextRank([])).toBe(0);
    expect(nextRank(issues)).toBe(3);
  });
});

describe("issue links", () => {
  it("round-trips through the four columns and a key", () => {
    const cols = linkColumns({ kind: "kpi", id: "p1" });
    expect(cols).toEqual({ objectiveId: null, keyResultId: null, kpiId: "p1", riskId: null });
    expect(issueLink(cols)).toEqual({ kind: "kpi", id: "p1" });
    expect(parseLinkKey("key_result:k1")).toEqual({ kind: "key_result", id: "k1" });
    expect(parseLinkKey("team:x")).toBeNull();
    expect(parseLinkKey("")).toBeNull();
  });
});

describe("commitmentSummary", () => {
  const people = [
    { id: "u1", name: "Ama" },
    { id: "u2", name: "Leo" },
  ];
  it("counts done, moved on and carried in per person", () => {
    const rows = commitmentSummary(
      people,
      [
        { id: "1", ownerId: "u1", text: "A", done: true, carriedOver: 0 },
        { id: "2", ownerId: "u1", text: "B", done: false, carriedOver: 1 },
        { id: "3", ownerId: "u2", text: "C", done: true, carriedOver: 0 },
      ],
      [{ id: "4", ownerId: "u1", text: "D", done: false, carriedOver: 1 }],
    );
    expect(rows[0]).toMatchObject({ done: 1, total: 3, movedOn: 1, carriedIn: 1 });
    expect(rows[0].actions.map((a) => a.id)).toEqual(["2", "1"]);
    expect(rows[1]).toMatchObject({ done: 1, total: 1, movedOn: 0 });
    expect(completionRate(rows)).toBe(0.5);
    expect(completionRate(commitmentSummary(people, [], []))).toBeNull();
  });
});

describe("meetingBriefInput", () => {
  it("passes the app's statuses and marks items already on the list", () => {
    const attention = needsAttention(
      { ...empty, kpis: [{ id: "p1", name: "Churn", status: "off_target" }], openLinks: [{ kind: "kpi", id: "p1" }] },
      today,
    );
    const text = meetingBriefInput({
      teamName: "Growth",
      week: "2026-W50",
      period: "2026-Q4",
      completion: { done: 3, total: 4 },
      objectives: [{ title: "Grow", progress: 0.5, tone: "at_risk", reasons: ["behind pace by 12 points"] }],
      kpis: [{ name: "Churn", status: "off_target" }],
      attention,
      issues: [{ title: "Hire faster" }],
    });
    expect(text).toContain("3 of 4 done");
    expect(text).toContain('Objective "Grow": 50% progress; At risk – behind pace by 12 points');
    expect(text).toContain('KPI "Churn": KPI off target [already on the issues list]');
    expect(text).toContain("1. Hire faster");
  });
});

describe("needsAttention with forecasts", () => {
  const weekly = (values: number[]) =>
    values.map((value, i) => ({ value, confidence: 7, createdAt: new Date(thisWeek.getTime() - (values.length - 1 - i) * 7 * 86_400_000) }));
  const withForecast = (values: number[], kind: "committed" | "stretch" = "committed") => {
    const checkIns = weekly(values);
    return {
      id: "k1",
      title: "Repairs finished the same day",
      checkIns: [...checkIns].reverse(),
      forecast: forecastKeyResult({
        startValue: 52,
        targetValue: 80,
        checkIns,
        period: "2026-Q4",
        successFraction: expectedProgress(kind, 1),
      }),
    };
  };
  const input = (kr: ReturnType<typeof withForecast>): AttentionInput => ({
    ...empty,
    objectives: [{ id: "o1", title: "Fix bikes fast", status: { tone: "on_track", reasons: [] }, keyResults: [kr] }],
  });

  it(`flags a key result whose chance of success is under ${LOW_CHANCE * 100}%`, () => {
    const [item] = needsAttention(input(withForecast([55, 58, 61, 60, 63, 59, 57])), today);
    expect(item.reasons.map((r) => r.reason)).toEqual(["low_chance"]);
    expect(item.reasons[0].words).toMatch(/^Only a \d+% chance of hitting the target at this pace$/);
    expect(item.weight).toBe(reasonWeight.low_chance);
  });

  it("leaves a key result that is likely to succeed alone", () => {
    expect(needsAttention(input(withForecast([55, 60, 65, 70, 74, 78])), today)).toEqual([]);
  });

  it("judges a stretch goal by its 70% mark", () => {
    // 52 to 80: the 70% mark is 71.6, within reach; the full target is not.
    const kr = withForecast([55, 58, 61, 64, 66, 68], "stretch");
    expect(kr.forecast.status === "ok" && kr.forecast.chance).toBeLessThan(LOW_CHANCE);
    expect(needsAttention(input(kr), today)).toEqual([]);
  });

  it("says nothing without a forecast", () => {
    expect(lowChanceWords(undefined)).toBeNull();
    expect(lowChanceWords({ status: "not_enough_data", checkIns: 2, sentence: "" })).toBeNull();
  });
});
