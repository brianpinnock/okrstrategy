import { describe, expect, it } from "vitest";
import {
  type DecisionDraft,
  challengeInput,
  decideProblems,
  decisionCode,
  parseOptions,
  quadrant,
  reviewDue,
  reviewGrid,
} from "./decision";

const draft = (over: Partial<DecisionDraft> = {}): DecisionDraft => ({
  title: "Open in Riverside",
  context: "The first workshop is booked three weeks out.",
  options: null,
  choice: "Riverside, for the commuter routes.",
  expected: null,
  reversibility: "two_way",
  reviewOn: null,
  ...over,
});

describe("decisionCode and parseOptions", () => {
  it("pads the number", () => {
    expect(decisionCode(7)).toBe("D-007");
    expect(decisionCode(1234)).toBe("D-1234");
  });

  it("reads one option per line, without bullets or blanks", () => {
    expect(parseOptions("- Riverside\n\n2) Old town\n• Wait a year  ")).toEqual(["Riverside", "Old town", "Wait a year"]);
    expect(parseOptions(null)).toEqual([]);
  });
});

describe("decideProblems", () => {
  it("lets an easy-to-reverse decision through with context and a choice", () => {
    expect(decideProblems(draft())).toEqual([]);
  });

  it("asks every decision for context and a choice", () => {
    expect(decideProblems(draft({ context: " ", choice: null }))).toHaveLength(2);
  });

  it("asks a hard-to-reverse one for two options, an expected result and a review date", () => {
    expect(decideProblems(draft({ reversibility: "one_way", options: "Riverside" }))).toEqual([
      "A hard-to-reverse decision needs at least two options weighed.",
      "Say what you expect to happen, so it can be checked later.",
      "Set a date to look back on it.",
    ]);
    expect(
      decideProblems(
        draft({ reversibility: "one_way", options: "Riverside\nOld town", expected: "40 repairs a week", reviewOn: "2027-06-01" }),
      ),
    ).toEqual([]);
  });
});

describe("reviews", () => {
  it("is due once decided, past its date and not yet reviewed", () => {
    const base = { status: "decided" as const, reviewOn: "2026-12-01", reviewedAt: null };
    expect(reviewDue(base, "2026-12-11")).toBe(true);
    expect(reviewDue({ ...base, reviewOn: "2027-01-01" }, "2026-12-11")).toBe(false);
    expect(reviewDue({ ...base, reviewedAt: new Date() }, "2026-12-11")).toBe(false);
    expect(reviewDue({ ...base, status: "superseded" }, "2026-12-11")).toBe(false);
  });

  it("judges the call apart from the result", () => {
    expect(quadrant("good", "poor")).toBe("unlucky");
    expect(quadrant("poor", "good")).toBe("lucky");
    expect(quadrant("good", "good")).toBe("earned");
    expect(quadrant("poor", "poor")).toBe("learn");
    expect(quadrant("mixed", "good")).toBeNull();
    expect(quadrant(null, "good")).toBeNull();
  });

  it("counts reviewed decisions per quadrant", () => {
    expect(
      reviewGrid([
        { reviewQuality: "good", reviewOutcome: "poor" },
        { reviewQuality: "good", reviewOutcome: "poor" },
        { reviewQuality: "poor", reviewOutcome: "poor" },
        { reviewQuality: null, reviewOutcome: null },
      ]),
    ).toEqual({ earned: 0, unlucky: 2, lucky: 0, learn: 1 });
  });
});

describe("challengeInput", () => {
  it("writes the proposal out, saying when no options were weighed", () => {
    const text = challengeInput(
      { ...draft({ reversibility: "one_way" }), consequences: null, dissent: "Leo prefers the old town", confidence: 6 },
      "Open the second workshop",
    );
    expect(text).toContain("Reversibility: Hard to reverse");
    expect(text).toContain("Serves the objective: Open the second workshop");
    expect(text).toContain("Options weighed: none written down");
    expect(text).toContain("Decider's confidence it will work: 6/10");
    expect(text).toContain("Disagreement on record: Leo prefers the old town");
  });
});
