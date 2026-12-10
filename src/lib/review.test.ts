import { describe, expect, it } from "vitest";
import { gradeBand, periodSummary, suggestedGrade } from "./review";

describe("grades", () => {
  it("suggests progress to the nearest 0.1, within 0 and 1", () => {
    expect(suggestedGrade(0.66)).toBe(0.7);
    expect(suggestedGrade(1.3)).toBe(1);
    expect(suggestedGrade(-0.2)).toBe(0);
  });

  it("bands grades the Google way", () => {
    expect(gradeBand(0.7)).toBe("delivered");
    expect(gradeBand(0.5)).toBe("progress");
    expect(gradeBand(0.3)).toBe("missed");
  });
});

describe("periodSummary", () => {
  it("counts must-hits met and averages stretch separately", () => {
    const summary = periodSummary([
      { kind: "committed", finalScore: 1 },
      { kind: "committed", finalScore: 0.8 },
      { kind: "stretch", finalScore: 0.6 },
      { kind: "stretch", finalScore: 0.8 },
      { kind: "stretch", finalScore: null },
    ]);
    expect(summary).toEqual({ graded: 4, average: 0.8, mustHitMet: 1, mustHitTotal: 2, stretchAverage: 0.7 });
  });

  it("copes with nothing graded", () => {
    expect(periodSummary([]).average).toBeNull();
  });
});
