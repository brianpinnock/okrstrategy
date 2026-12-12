import { describe, expect, it } from "vitest";
import {
  type BriefObjective,
  checkinBriefInput,
  confidenceWords,
  directionWords,
  objectiveStatus,
  paceWords,
  quarterElapsed,
  resolveCheckinBrief,
} from "./checkin-brief";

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
    expect(prompt).toContain("now 4 clients (40% of the way); higher is better.");
    expect(prompt).toContain("2026-11-06 2 clients conf 8, 2026-11-20 4 clients conf 5. Confidence: falling (from 8 to 5).");
    expect(prompt).toContain("Pace by key result: KR1 behind pace by 37 points");
    expect(prompt).toContain("Status (from the app, final): Off track – behind pace by 37 points; confidence is falling on 1 key result; no check-in for 21 days");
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
          { ref: "O1", tone: "on_track", note: "Confidence fell from 8 to 5." },
          { ref: "O7", tone: "on_track", note: "Invented." },
        ],
        suggestions: [{ text: "Review the slipped deals.", ref: "O1" }],
      },
      new Map([["O1", "obj-a"]]),
      new Map(),
      new Map([["O1", "at_risk"]]),
    );
    // The app's status wins over whatever tone Grok sent.
    expect(brief.items).toEqual([{ objectiveId: "obj-a", tone: "at_risk", note: "Confidence fell from 8 to 5." }]);
    expect(brief.suggestions[0].objectiveId).toBe("obj-a");
  });
});

describe("pace, direction and confidence in words", () => {
  it("says how far ahead of or behind pace", () => {
    expect(paceWords(0.02)).toBe("on pace");
    expect(paceWords(-0.18)).toBe("behind pace by 18 points");
    expect(paceWords(0.01 + 0.11)).toBe("ahead of pace by 12 points");
  });

  it("says which way is good", () => {
    expect(directionWords({ startValue: 8, targetValue: 3 })).toBe("lower is better: falling numbers are good news");
    expect(directionWords({ startValue: 0, targetValue: 10 })).toBe("higher is better");
  });

  it("names the confidence trend, including steady, rising and too few", () => {
    expect(confidenceWords([])).toBe("no check-ins yet");
    expect(confidenceWords([7])).toBe("7/10, too few check-ins to call a trend");
    expect(confidenceWords([6, 7, 8])).toBe("rising (from 6 to 8)");
    expect(confidenceWords([7, 7, 7])).toBe("steady at 7/10");
    expect(confidenceWords([8, 6])).toBe("falling (from 8 to 6)");
    expect(confidenceWords([6, 4])).toBe("low (4/10)");
  });
});

describe("objectiveStatus", () => {
  const today = new Date("2026-11-16T12:00:00"); // half way through Q4
  const elapsed = quarterElapsed("2026-Q4", today)!;
  const kr = (current: number, confidences: number[], over: Partial<BriefObjective["keyResults"][number]> = {}) => ({
    title: "KR",
    startValue: 0,
    targetValue: 100,
    currentValue: current,
    unit: "%",
    checkIns: confidences
      .map((confidence, i) => ({ value: current, confidence, note: null, createdAt: new Date(today.getTime() - (confidences.length - i) * 3 * 86_400_000) }))
      .reverse(),
    ...over,
  });
  const status = (krs: BriefObjective["keyResults"], over: Partial<BriefObjective> = {}) =>
    objectiveStatus(objective({ keyResults: krs, ...over }), elapsed, today);

  it("is on track on pace with steady confidence", () => {
    expect(status([kr(50, [7, 7])]).tone).toBe("on_track");
  });

  it("is at risk when behind pace and off track when far behind", () => {
    expect(status([kr(35, [7, 7])]).tone).toBe("at_risk");
    expect(status([kr(20, [7, 7])]).tone).toBe("off_track");
  });

  it("judges stretch goals against 70%", () => {
    // Half way through, a stretch goal needs 35% to be on pace.
    expect(status([kr(36, [7, 7])], { kind: "stretch" }).tone).toBe("on_track");
    expect(status([kr(36, [7, 7])], { kind: "committed" }).tone).toBe("at_risk");
  });

  it("reads lower-is-better key results the right way round", () => {
    // From 8% down to 3%: now 5.5% is half way there, so on pace.
    expect(status([kr(5.5, [7, 7], { startValue: 8, targetValue: 3 })]).tone).toBe("on_track");
    // Rising to 9% is going the wrong way.
    expect(status([kr(9, [7, 7], { startValue: 8, targetValue: 3 })]).tone).toBe("off_track");
  });

  it("flags low or falling confidence even on pace", () => {
    expect(status([kr(60, [7, 4])]).tone).toBe("off_track");
    expect(status([kr(60, [8, 6])]).tone).toBe("at_risk");
  });

  it("has no data without check-ins, and is at risk when check-ins have stopped", () => {
    expect(status([kr(0, [])]).tone).toBe("no_data");
    expect(status([]).tone).toBe("no_data");
    const stale = kr(50, [7, 7]);
    stale.checkIns = stale.checkIns.map((c) => ({ ...c, createdAt: new Date(today.getTime() - 20 * 86_400_000) }));
    const s = status([stale]);
    expect(s.tone).toBe("at_risk");
    expect(s.reasons).toContain("no check-in for 20 days");
  });
});

describe("checkinBriefInput forecasts", () => {
  const steady = objective({
    keyResults: [
      {
        title: "Sign new clients",
        startValue: 0,
        targetValue: 10,
        currentValue: 6,
        unit: "clients",
        checkIns: [6, 5, 4, 3, 2].map((value, i) => ({
          value,
          confidence: 7,
          note: null,
          createdAt: new Date(Date.UTC(2026, 11, 11 - i * 7, 9)),
        })),
      },
      { ...objective().keyResults[0], title: "Thin" },
    ],
  });

  it("adds the app's forecast for each key result, and says when data is thin", () => {
    const { prompt } = checkinBriefInput([steady], "2026-Q4", "Sales", new Date("2026-12-12T12:00:00"));
    expect(prompt).toMatch(
      /Forecast by key result \(from the app, trend of check-ins\): KR1 projected 8.9 clients by 31 Dec \(likely range [\d.]+ clients to [\d.]+ clients\), \d+% chance of hitting the target; KR2 not enough check-ins to forecast \(2 of 3\)/,
    );
  });

  it("keeps forecasts out of the fingerprint", () => {
    const a = checkinBriefInput([steady], "2026-Q4", "Sales", new Date("2026-12-12"));
    expect(a.fingerprintSource).not.toContain("Forecast");
  });
});
