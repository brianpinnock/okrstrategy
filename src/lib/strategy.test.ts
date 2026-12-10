import { describe, expect, it } from "vitest";
import { planElementChanges, strategyGaps } from "./strategy";

describe("planElementChanges", () => {
  it("keeps ids that remain, adds new rows and removes the rest", () => {
    const plan = planElementChanges(["a", "b", "c"], [
      { id: "c", text: "Third, now first" },
      { text: "Brand new" },
      { id: "a", text: "First, edited" },
    ]);
    expect(plan.update).toEqual([
      { id: "c", text: "Third, now first", position: 0 },
      { id: "a", text: "First, edited", position: 2 },
    ]);
    expect(plan.insert).toEqual([{ text: "Brand new", position: 1 }]);
    expect(plan.remove).toEqual(["b"]);
  });

  it("treats unknown or repeated ids as new rows", () => {
    const plan = planElementChanges(["a"], [
      { id: "a", text: "One" },
      { id: "a", text: "Copy" },
      { id: "someone-elses", text: "Sneaky" },
    ]);
    expect(plan.update.map((u) => u.id)).toEqual(["a"]);
    expect(plan.insert.map((i) => i.text)).toEqual(["Copy", "Sneaky"]);
  });
});

describe("strategyGaps", () => {
  const elements = [
    { id: "w", kind: "where_to_play" as const },
    { id: "h", kind: "how_to_win" as const },
    { id: "m", kind: "momentum_step" as const },
  ];

  it("finds choices no goal serves and goals that serve no choice", () => {
    const goals = [
      { id: "g1", level: "annual", choiceId: "w" },
      { id: "g2", level: "annual", choiceId: null },
      { id: "q", level: "quarterly", choiceId: null },
    ];
    const gaps = strategyGaps(elements, goals);
    expect(gaps.unservedChoices.map((c) => c.id)).toEqual(["h"]);
    expect(gaps.goalsWithoutChoice.map((g) => g.id)).toEqual(["g2"]);
  });

  it("doesn't nag about goals before any choices exist", () => {
    const gaps = strategyGaps([], [{ id: "g", level: "annual", choiceId: null }]);
    expect(gaps.goalsWithoutChoice).toEqual([]);
  });
});
