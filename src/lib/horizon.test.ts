import { describe, expect, it } from "vitest";
import {
  DEFAULT_MIX,
  horizonMix,
  mixLine,
  mixVerdict,
  noFutureBets,
  parseHorizon,
  roundMix,
  targetMix,
  validateMix,
} from "./horizon";

const g = (horizon: "core" | "emerging" | "options" | null, progress = 0) => ({ horizon, progress });

describe("parseHorizon", () => {
  it("accepts the three horizons and nothing else", () => {
    expect(parseHorizon("core")).toBe("core");
    expect(parseHorizon("options")).toBe("options");
    expect(parseHorizon("")).toBeNull();
    expect(parseHorizon("later")).toBeNull();
    expect(parseHorizon(null)).toBeNull();
  });
});

describe("targetMix and validateMix", () => {
  it("falls back to 70/20/10 when nothing is saved", () => {
    expect(targetMix(null)).toEqual(DEFAULT_MIX);
    expect(targetMix({ horizonCore: 60, horizonEmerging: null, horizonOptions: 10 })).toEqual(DEFAULT_MIX);
    expect(targetMix({ horizonCore: 60, horizonEmerging: 30, horizonOptions: 10 })).toEqual({
      core: 60,
      emerging: 30,
      options: 10,
    });
  });

  it("needs whole numbers that add up to 100", () => {
    expect(validateMix({ core: 60, emerging: 30, options: 10 })).toBeNull();
    expect(validateMix({ core: 60, emerging: 30, options: 20 })).toBe("The three must add up to 100. They add up to 110.");
    expect(validateMix({ core: 60.5, emerging: 29.5, options: 10 })).toBe("Use whole numbers from 0 to 100");
    expect(validateMix({ core: 110, emerging: -10, options: 0 })).toBe("Use whole numbers from 0 to 100");
  });
});

describe("roundMix", () => {
  it("rounds to whole percentages that add up to 100", () => {
    expect(roundMix({ core: 1, emerging: 1, options: 1 })).toEqual({ core: 34, emerging: 33, options: 33 });
    expect(roundMix({ core: 2, emerging: 1, options: 0 })).toEqual({ core: 67, emerging: 33, options: 0 });
    expect(roundMix({ core: 0, emerging: 0, options: 0 })).toEqual({ core: 0, emerging: 0, options: 0 });
  });
});

describe("horizonMix", () => {
  it("counts tagged goals and leaves untagged ones out of the shares", () => {
    const result = horizonMix([g("core"), g("core"), g("core"), g("emerging"), g(null)]);
    expect(result.total).toBe(5);
    expect(result.untagged).toBe(1);
    expect(result.counts).toEqual({ core: 3, emerging: 1, options: 0 });
    expect(result.byCount).toEqual({ core: 75, emerging: 25, options: 0 });
    expect(result.byProgress).toBeNull();
  });

  it("weights by progress made", () => {
    const result = horizonMix([g("core", 0.9), g("core", 0.3), g("emerging", 0.2), g("options", 0.6), g(null, 1)]);
    expect(result.byProgress).toEqual({ core: 60, emerging: 10, options: 30 });
  });

  it("caps progress between 0 and 1", () => {
    const result = horizonMix([g("core", 2), g("emerging", -1), g("options", 1)]);
    expect(result.byProgress).toEqual({ core: 50, emerging: 0, options: 50 });
  });

  it("has no shares when nothing is tagged", () => {
    const result = horizonMix([g(null, 0.5)]);
    expect(result.byCount).toBeNull();
    expect(result.byProgress).toBeNull();
  });
});

describe("mixVerdict", () => {
  it("calls out a mix that is heavy on one horizon", () => {
    // Exactly 20 points off: worth saying, but within the tolerance.
    const result = horizonMix([...Array(9).fill(g("core")), g("emerging")]);
    expect(mixVerdict(result, DEFAULT_MIX)).toEqual({
      tone: "lean",
      text: "Heavy on core: 90% against a 70% target",
      furthest: "core",
    });
  });

  it("marks a mix more than 20 points off as off target", () => {
    const result = horizonMix([g("core"), g("core"), g("core"), g("core")]);
    expect(mixVerdict(result, DEFAULT_MIX)).toEqual({
      tone: "off",
      text: "Heavy on core: 100% against a 70% target",
      furthest: "core",
    });
  });

  it("calls out a mix that is light on one horizon", () => {
    const result = horizonMix([g("core"), g("emerging"), g("options")]);
    expect(mixVerdict(result, DEFAULT_MIX)).toMatchObject({ tone: "off", text: "Light on core: 34% against a 70% target" });
  });

  it("calls a mix within 10 points close to target", () => {
    // 75/17/8 against 70/20/10.
    const result = horizonMix([...Array(9).fill(g("core")), g("emerging"), g("emerging"), g("options")]);
    const verdict = mixVerdict(result, DEFAULT_MIX);
    expect(verdict.tone).toBe("ok");
    expect(verdict.text).toBe("Close to target. Furthest off is core: 75% against a 70% target");
  });

  it("says when the mix is exactly on target", () => {
    const result = horizonMix([...Array(7).fill(g("core")), g("emerging"), g("emerging"), g("options")]);
    expect(mixVerdict(result, DEFAULT_MIX)).toEqual({ tone: "ok", text: "On target in every horizon", furthest: null });
  });

  it("has nothing to say until goals are tagged", () => {
    expect(mixVerdict(horizonMix([]), DEFAULT_MIX).text).toBe("No goals to weigh yet");
    expect(mixVerdict(horizonMix([g(null)]), DEFAULT_MIX)).toEqual({
      tone: "none",
      text: "No goal has a horizon yet",
      furthest: null,
    });
  });
});

describe("noFutureBets and mixLine", () => {
  it("spots goals that are all about today's business", () => {
    expect(noFutureBets(horizonMix([g("core"), g(null)]))).toBe(true);
    expect(noFutureBets(horizonMix([g(null)]))).toBe(true);
    expect(noFutureBets(horizonMix([g("core"), g("options")]))).toBe(false);
    expect(noFutureBets(horizonMix([]))).toBe(false);
  });

  it("writes the counts on one line", () => {
    expect(mixLine(horizonMix([g("core"), g("core"), g("options"), g(null)]))).toBe(
      "Core 2 · Emerging 0 · Options 1 · 1 untagged",
    );
  });
});
