import { describe, expect, it } from "vitest";
import {
  OBJECTIVE_LIMIT,
  activationCheck,
  candidateScore,
  isMidPeriod,
  periodEnd,
  periodStart,
  rankCandidates,
} from "./focus";

describe("candidateScore", () => {
  it("is impact × confidence ÷ effort", () => {
    expect(candidateScore({ impact: 8, confidence: 5, effort: 4 })).toBe(10);
    expect(candidateScore({ impact: 10, confidence: 10, effort: 1 })).toBe(100);
    expect(candidateScore({ impact: 7, confidence: 3, effort: 9 })).toBe(2.3);
  });

  it("is null until every score is set", () => {
    expect(candidateScore({ impact: 8, confidence: null, effort: 4 })).toBeNull();
  });
});

describe("rankCandidates", () => {
  it("puts the best score first and unscored last", () => {
    const ranked = rankCandidates([
      { id: "a", impact: 2, confidence: 2, effort: 8 },
      { id: "b", impact: null, confidence: null, effort: null },
      { id: "c", impact: 9, confidence: 8, effort: 3 },
    ]);
    expect(ranked.map((c) => c.id)).toEqual(["c", "a", "b"]);
  });
});

describe("periods", () => {
  it("knows where a quarter starts and ends", () => {
    expect(periodStart("2027-Q2")).toEqual(new Date(2027, 3, 1));
    expect(periodEnd("2027-Q4")).toEqual(new Date(2028, 0, 1));
  });

  it("treats the first two weeks as planning, not mid-quarter", () => {
    expect(isMidPeriod("2027-Q1", new Date(2027, 0, 10))).toBe(false);
    expect(isMidPeriod("2027-Q1", new Date(2027, 0, 20))).toBe(true);
    expect(isMidPeriod("2027-Q1", new Date(2027, 3, 2))).toBe(false);
    expect(isMidPeriod("2027-Q2", new Date(2027, 0, 20))).toBe(false);
  });
});

describe("activationCheck", () => {
  const midQ1 = new Date(2027, 1, 1);

  it("asks what it replaces mid-quarter when objectives are running", () => {
    expect(activationCheck({ period: "2027-Q1", activeCount: 2, replacing: false, now: midQ1 }))
      .toMatchObject({ askWhatItReplaces: true, overLimit: false, countAfter: 3 });
  });

  it("does not ask during planning or for the first objective", () => {
    const planning = new Date(2027, 0, 3);
    expect(activationCheck({ period: "2027-Q1", activeCount: 2, replacing: false, now: planning })
      .askWhatItReplaces).toBe(false);
    expect(activationCheck({ period: "2027-Q1", activeCount: 0, replacing: false, now: midQ1 })
      .askWhatItReplaces).toBe(false);
  });

  it("flags going over the limit, unless something is replaced", () => {
    const full = { period: "2027-Q1", activeCount: OBJECTIVE_LIMIT, now: midQ1 };
    expect(activationCheck({ ...full, replacing: false }).overLimit).toBe(true);
    expect(activationCheck({ ...full, replacing: true }).overLimit).toBe(false);
  });
});
