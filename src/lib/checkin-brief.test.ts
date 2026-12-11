import { describe, expect, it } from "vitest";
import { type BriefObjective, checkinBriefInput, quarterElapsed, resolveCheckinBrief } from "./checkin-brief";

const objective = (over: Partial<BriefObjective> = {}): BriefObjective => ({
  id: "obj-a",
  title: "Win more mid-size clients",
  kind: "committed",
  isTopPriority: true,
  owner: { name: "Sam" },
  keyResults: [
    {
      title: "Sign new clients",
      startValue: 0,
      targetValue: 10,
      currentValue: 4,
      unit: "clients",
      checkIns: [
        { value: 4, confidence: 5, note: "Two deals slipped", createdAt: new Date("2026-11-20T09:00:00") },
        { value: 2, confidence: 8, note: null, createdAt: new Date("2026-11-06T09:00:00") },
      ],
    },
  ],
  ...over,
});

describe("quarterElapsed", () => {
  it("measures how far through the quarter a date is", () => {
    expect(quarterElapsed("2026-Q4", new Date("2026-10-01T12:00:00"))).toBe(0);
    expect(quarterElapsed("2026-Q4", new Date("2026-11-16T12:00:00"))).toBeCloseTo(0.5, 1);
    expect(quarterElapsed("2026-Q1", new Date("2026-11-16T12:00:00"))).toBe(1);
    expect(quarterElapsed("2026", new Date())).toBeNull();
  });
});

describe("checkinBriefInput", () => {
  it("lists check-ins oldest first with confidence, notes and pace", () => {
    const { prompt, refs } = checkinBriefInput([objective()], "2026-Q4", "Sales", new Date("2026-12-11T12:00:00"));
    expect(refs.get("O1")).toBe("obj-a");
    expect(prompt).toContain("Quarter: 2026-Q4, 77% of the way through");
    expect(prompt).toContain("(top priority)");
    expect(prompt).toContain("now 4 clients (40%)");
    expect(prompt).toContain("2026-11-06 2 clients conf 8, 2026-11-20 4 clients conf 5; confidence is falling");
    expect(prompt).toContain("Recent notes: 2026-11-20: Two deals slipped");
    expect(prompt).toContain("Last check-in: 21 days ago");
  });

  it("keeps the fingerprint when only the date or team name changes, not when a check-in does", () => {
    const a = checkinBriefInput([objective()], "2026-Q4", "Sales", new Date("2026-12-11"));
    const b = checkinBriefInput([objective()], "2026-Q4", "Sales team", new Date("2026-12-20"));
    expect(a.fingerprintSource).toBe(b.fingerprintSource);
    const kr = objective().keyResults[0];
    const c = checkinBriefInput(
      [objective({ keyResults: [{ ...kr, checkIns: [{ value: 5, confidence: 6, note: null, createdAt: new Date("2026-12-04") }, ...kr.checkIns] }] })],
      "2026-Q4",
      "Sales",
      new Date("2026-12-11"),
    );
    expect(c.fingerprintSource).not.toBe(a.fingerprintSource);
  });
});

describe("resolveCheckinBrief", () => {
  it("maps references to ids and drops made-up ones", () => {
    const brief = resolveCheckinBrief(
      {
        headline: "Behind pace.",
        items: [
          { ref: "O1", tone: "at_risk", note: "Confidence fell from 8 to 5." },
          { ref: "O7", tone: "on_track", note: "Invented." },
        ],
        suggestions: [{ text: "Review the slipped deals.", ref: "O1" }],
      },
      new Map([["O1", "obj-a"]]),
    );
    expect(brief.items).toEqual([{ objectiveId: "obj-a", tone: "at_risk", note: "Confidence fell from 8 to 5." }]);
    expect(brief.suggestions[0].objectiveId).toBe("obj-a");
  });
});
