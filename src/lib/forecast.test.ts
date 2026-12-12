import { describe, expect, it } from "vitest";
import {
  FORECAST_HALF_LIFE_WEEKS,
  FORECAST_MIN_CHECKINS,
  chanceLabel,
  dailyPoints,
  forecastFacts,
  forecastKeyResult,
  lastDayLabel,
  oddsWords,
  percentile,
  periodRange,
  recencyWeight,
  roundForWords,
  seededRandom,
  weakestForecast,
  weightedSlope,
} from "./forecast";

/** Weekly Friday check-ins in Q4 2026, ending on 11 Dec (three weeks before the period ends). */
const fridays = (values: number[], lastDay = "2026-12-11") => {
  const last = new Date(`${lastDay}T09:00:00Z`);
  return values.map((value, i) => ({
    value,
    createdAt: new Date(last.getTime() - (values.length - 1 - i) * 7 * 86_400_000),
  }));
};

const ok = (f: ReturnType<typeof forecastKeyResult>) => {
  if (f.status !== "ok") throw new Error(`expected a forecast, got ${f.status}`);
  return f;
};

describe("periodRange", () => {
  it("reads quarters and years", () => {
    expect(periodRange("2026-Q4")).toEqual({ start: new Date("2026-10-01T00:00:00Z"), end: new Date("2027-01-01T00:00:00Z") });
    expect(periodRange("2027-Q1")?.end).toEqual(new Date("2027-04-01T00:00:00Z"));
    expect(periodRange("2027")).toEqual({ start: new Date("2027-01-01T00:00:00Z"), end: new Date("2028-01-01T00:00:00Z") });
  });
  it("gives null for anything else", () => {
    expect(periodRange("Q4")).toBeNull();
    expect(periodRange("2026-Q5")).toBeNull();
  });
  it("labels the last day of the period", () => {
    expect(lastDayLabel(periodRange("2026-Q4")!.end)).toBe("31 Dec");
    expect(lastDayLabel(periodRange("2027-Q1")!.end)).toBe("31 Mar");
  });
});

describe("helpers", () => {
  it("makes the same random numbers from the same seed", () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect(first.every((n) => n >= 0 && n < 1)).toBe(true);
    expect(seededRandom(8)()).not.toBe(first[0]);
  });

  it("keeps the latest check-in of each day, oldest first", () => {
    const points = dailyPoints([
      { value: 5, createdAt: new Date("2026-12-04T17:00:00") },
      { value: 1, createdAt: new Date("2026-11-27T09:00:00") },
      { value: 4, createdAt: new Date("2026-12-04T09:00:00") },
    ]);
    expect(points.map((p) => p.value)).toEqual([1, 5]);
  });

  it(`halves a check-in's weight every ${FORECAST_HALF_LIFE_WEEKS} weeks`, () => {
    expect(recencyWeight(0)).toBe(1);
    expect(recencyWeight(FORECAST_HALF_LIFE_WEEKS)).toBeCloseTo(0.5);
    expect(recencyWeight(FORECAST_HALF_LIFE_WEEKS * 2)).toBeCloseTo(0.25);
  });

  it("fits a weighted slope", () => {
    expect(weightedSlope([{ x: 0, y: 1, w: 1 }, { x: 1, y: 3, w: 1 }, { x: 2, y: 5, w: 1 }])).toBeCloseTo(2);
    // A heavy recent point pulls the line towards the recent pace.
    const pulled = weightedSlope([{ x: 0, y: 0, w: 0.1 }, { x: 1, y: 10, w: 0.1 }, { x: 2, y: 10, w: 1 }, { x: 3, y: 10, w: 1 }]);
    expect(pulled).toBeLessThan(weightedSlope([{ x: 0, y: 0, w: 1 }, { x: 1, y: 10, w: 1 }, { x: 2, y: 10, w: 1 }, { x: 3, y: 10, w: 1 }]));
    expect(weightedSlope([{ x: 1, y: 1, w: 1 }, { x: 1, y: 5, w: 1 }])).toBe(0);
  });

  it("interpolates percentiles", () => {
    expect(percentile([0, 10, 20, 30, 40], 0.5)).toBe(20);
    expect(percentile([0, 10], 0.25)).toBe(2.5);
    expect(percentile([], 0.5)).toBeNaN();
  });

  it("rounds for sentences", () => {
    expect(roundForWords(243.7)).toBe(244);
    expect(roundForWords(57.4)).toBe(57);
    expect(roundForWords(3.46)).toBe(3.5);
  });

  it("puts chances in words", () => {
    expect(oddsWords(0.02)).toBe("less than a 1 in 20 chance");
    expect(oddsWords(0.21)).toBe("about a 1 in 5 chance");
    expect(oddsWords(0.5)).toBe("about an even chance");
    expect(oddsWords(0.76)).toBe("about a 3 in 4 chance");
    expect(oddsWords(0.97)).toBe("more than a 19 in 20 chance");
    expect(chanceLabel(0.1)).toBe("Unlikely");
    expect(chanceLabel(0.5)).toBe("Could go either way");
    expect(chanceLabel(0.8)).toBe("Likely");
  });
});

describe("forecastKeyResult", () => {
  it(`needs ${FORECAST_MIN_CHECKINS} check-ins on different days`, () => {
    const f = forecastKeyResult({ startValue: 0, targetValue: 10, checkIns: fridays([2, 4]), period: "2026-Q4" });
    expect(f.status).toBe("not_enough_data");
    expect(f.sentence).toBe("Not enough check-ins to forecast yet: 2 of the 3 needed.");
    const sameDay = forecastKeyResult({
      startValue: 0,
      targetValue: 10,
      checkIns: [1, 2, 3].map((value, i) => ({ value, createdAt: new Date(`2026-12-11T0${i + 1}:00:00`) })),
      period: "2026-Q4",
    });
    expect(sameDay.status).toBe("not_enough_data");
  });

  it("says when the period has no end", () => {
    expect(forecastKeyResult({ startValue: 0, targetValue: 10, checkIns: fridays([1, 2, 3]), period: "someday" }).status).toBe("no_period");
  });

  it("projects a steady pace forward from the latest check-in", () => {
    // +10 a week, 60 on 11 Dec, three weeks to go: about 90.
    const f = ok(forecastKeyResult({ startValue: 0, targetValue: 100, checkIns: fridays([10, 20, 30, 40, 50, 60]), period: "2026-Q4" }));
    expect(f.direction).toBe("higher");
    expect(f.perWeek).toBeCloseTo(10);
    expect(f.weeksLeft).toBeCloseTo(20.625 / 7);
    expect(f.projected).toBeCloseTo(60 + 10 * f.weeksLeft);
    // No wobble at all, so the range collapses on the projection and the target is out of reach.
    expect(f.low).toBeCloseTo(f.projected);
    expect(f.high).toBeCloseTo(f.projected);
    expect(f.chance).toBe(0.01);
    expect(f.projectedProgress).toBeCloseTo(f.projected / 100);
    expect(f.sentence).toBe(
      "At this pace it reaches about 89 of 100 by 31 Dec; less than a 1 in 20 chance (1%) of hitting the target.",
    );
  });

  it("gives a high chance when the trend clears the target", () => {
    const f = ok(forecastKeyResult({ startValue: 0, targetValue: 100, checkIns: fridays([10, 25, 40, 52, 70, 80]), period: "2026-Q4", unit: "%" }));
    expect(f.projected).toBeGreaterThan(100);
    expect(f.chance).toBeGreaterThan(0.7);
    expect(f.low).toBeLessThan(f.projected);
    expect(f.high).toBeGreaterThan(f.projected);
    expect(f.sentence).toMatch(/^At this pace it reaches about \d+% of 100% by 31 Dec; /);
  });

  it("weights recent weeks more than early ones", () => {
    // Fast early on, flat for the last four weeks.
    const f = ok(forecastKeyResult({ startValue: 0, targetValue: 100, checkIns: fridays([10, 30, 50, 60, 60, 60, 60]), period: "2026-Q4" }));
    const unweighted = weightedSlope(f.actual.map((p, i) => ({ x: i, y: p.value, w: 1 })));
    expect(f.perWeek).toBeLessThan(unweighted);
    expect(f.chance).toBeLessThan(0.3);
  });

  it("handles lower-is-better key results", () => {
    // Churn falling half a point a week towards 3%.
    const f = ok(
      forecastKeyResult({ startValue: 10, targetValue: 3, unit: "%", checkIns: fridays([9, 7, 6, 5, 4.5, 3.9, 3.4]), period: "2026-Q4" }),
    );
    expect(f.direction).toBe("lower");
    expect(f.perWeek).toBeLessThan(0);
    expect(f.projected).toBeLessThan(3.4);
    expect(f.chance).toBeGreaterThan(0.5);
    expect(f.sentence).toMatch(/^At this pace it gets to about [\d.]+% against a target of 3% by 31 Dec; /);
    // Rising when it should fall is unlikely.
    const wrongWay = ok(forecastKeyResult({ startValue: 3, targetValue: 1, checkIns: fridays([2.8, 2.5, 2.2, 2, 1.8, 1.9, 2.1]), period: "2026-Q4" }));
    expect(wrongWay.chance).toBeLessThan(0.3);
  });

  it("checks a stretch goal against its 70% mark too", () => {
    const f = ok(
      forecastKeyResult({
        startValue: 0,
        targetValue: 300,
        unit: "members",
        checkIns: fridays([12, 30, 51, 74, 98, 121, 140, 163]),
        period: "2026-Q4",
        successFraction: 0.7,
      }),
    );
    expect(f.successValue).toBeCloseTo(210);
    expect(f.chance).toBeLessThan(0.1);
    expect(f.successChance).toBeGreaterThan(f.chance);
    expect(f.sentence).toContain("The 70% mark that counts as success for a stretch goal is 210 members");
    expect(forecastFacts(f, "members")).toContain("chance of reaching 210 members (success for a stretch goal)");
  });

  it("is the same every time for the same check-ins", () => {
    const input = { startValue: 52, targetValue: 80, checkIns: fridays([55, 58, 61, 60, 63, 59, 57]), period: "2026-Q4" };
    expect(forecastKeyResult(input)).toEqual(forecastKeyResult(input));
  });

  it("builds a band from the latest check-in to the end of the period", () => {
    const f = ok(forecastKeyResult({ startValue: 52, targetValue: 80, checkIns: fridays([55, 58, 61, 60, 63, 59, 57]), period: "2026-Q4" }));
    expect(f.band[0]).toEqual({ at: f.actual.at(-1)!.at, low: 57, mid: 57, high: 57 });
    expect(f.band.at(-1)!.at.getTime()).toBeCloseTo(f.end.getTime(), -3);
    expect(f.band.length).toBe(4); // the latest check-in plus three weekly steps
    for (const b of f.band) {
      expect(b.low).toBeLessThanOrEqual(b.mid + 1e-9);
      expect(b.high).toBeGreaterThanOrEqual(b.mid - 1e-9);
    }
    expect(f.band.at(-1)!.mid).toBeCloseTo(f.projected);
  });

  it("never calls it certain while time is left", () => {
    const f = ok(forecastKeyResult({ startValue: 0, targetValue: 10, checkIns: fridays([20, 30, 40]), period: "2026-Q4" }));
    expect(f.chance).toBe(0.99);
  });

  it("reports hit or missed once the period has ended", () => {
    const hit = ok(forecastKeyResult({ startValue: 0, targetValue: 10, checkIns: fridays([4, 8, 11], "2027-01-08"), period: "2026-Q4" }));
    expect(hit.weeksLeft).toBe(0);
    expect(hit.chance).toBe(1);
    expect(hit.sentence).toBe("The period has ended at 11 against a target of 10: target hit.");
    const missed = ok(forecastKeyResult({ startValue: 0, targetValue: 10, checkIns: fridays([4, 6, 8], "2027-01-08"), period: "2026-Q4" }));
    expect(missed.chance).toBe(0);
    expect(missed.sentence).toContain("target missed");
  });

  it("forecasts annual goals to the end of the year", () => {
    const f = ok(forecastKeyResult({ startValue: 0, targetValue: 100, checkIns: fridays([10, 12, 14]), period: "2026" }));
    expect(lastDayLabel(f.end)).toBe("31 Dec");
  });
});

describe("forecastFacts", () => {
  it("is short and says when data is thin", () => {
    expect(forecastFacts({ status: "not_enough_data", checkIns: 1, sentence: "" })).toBe("not enough check-ins to forecast (1 of 3)");
    const f = forecastKeyResult({ startValue: 52, targetValue: 80, unit: "%", checkIns: fridays([55, 58, 61, 60, 63, 59, 57]), period: "2026-Q4" });
    expect(forecastFacts(f, "%")).toMatch(/^projected [\d.]+% by 31 Dec \(likely range [\d.]+% to [\d.]+%\), \d+% chance of hitting the target$/);
  });
});

describe("weakestForecast", () => {
  it("finds the lowest chance of success, skipping key results without a forecast", () => {
    const strong = forecastKeyResult({ startValue: 0, targetValue: 100, checkIns: fridays([10, 25, 40, 52, 70, 80]), period: "2026-Q4" });
    const weak = forecastKeyResult({ startValue: 52, targetValue: 80, checkIns: fridays([55, 58, 61, 60, 63, 59, 57]), period: "2026-Q4" });
    const thin = forecastKeyResult({ startValue: 0, targetValue: 4, checkIns: fridays([1, 2]), period: "2026-Q4" });
    expect(weakestForecast([strong, thin, weak])?.index).toBe(2);
    expect(weakestForecast([thin, undefined])).toBeNull();
  });
});
