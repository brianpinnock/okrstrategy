import { keyResultProgress } from "./progress";

/**
 * Key result forecasts: where a key result is likely to end its period, and
 * the chance of hitting its target, from its own check-ins. Pure (no
 * database, no network) and seeded, so the same check-ins always give the
 * same forecast, in tests and on every page render.
 *
 * The method, in plain words:
 *
 * 1. Trend. Fit a straight line through the check-ins (value against date),
 *    giving recent weeks more say: a check-in counts half as much for every
 *    FORECAST_HALF_LIFE_WEEKS it is older than the latest one. The slope of
 *    that line is the weekly pace.
 * 2. Projection. Carry that pace forward from the latest check-in to the end
 *    of the period. That is the projected end value.
 * 3. Wobble. Work out the pace between each pair of check-ins in a row, and
 *    how far each was from the average pace. These differences are the
 *    week-to-week wobble the key result has actually shown.
 * 4. Simulation. Play the rest of the period forward FORECAST_RUNS times. Each
 *    week moves by the trend pace plus one wobble picked at random from the
 *    real ones (recent wobbles are picked more often). The random numbers come
 *    from a fixed seed, so the result never changes between renders.
 * 5. Results. The range is the middle 80% of where the runs end (10th to 90th
 *    percentile). The chance of hitting the target is the share of runs that
 *    end on the right side of it. While time is left, it is never shown as
 *    certain: it stays between 1% and 99%.
 *
 * With fewer than FORECAST_MIN_CHECKINS check-ins on different days there is
 * too little to go on, and the forecast says so instead of guessing.
 */

/** Check-ins (on different days) needed before forecasting. */
export const FORECAST_MIN_CHECKINS = 3;
/** A check-in counts half as much for every this many weeks it is older than the latest. */
export const FORECAST_HALF_LIFE_WEEKS = 2;
/** Simulated runs of the rest of the period. */
export const FORECAST_RUNS = 2000;
/** The fixed seed, so forecasts are the same on every render. */
export const FORECAST_SEED = 20261212;
/** The range covers the middle 80% of simulated end values. */
export const FORECAST_RANGE = [0.1, 0.9] as const;
/** Below this chance of success, a key result is flagged as unlikely (weekly meeting, lists). */
export const LOW_CHANCE = 0.3;
/** At or above this chance, a key result is shown as likely. */
export const HIGH_CHANCE = 0.7;

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;

export type ForecastInput = {
  startValue: number;
  targetValue: number;
  unit?: string | null;
  /** Check-ins in any order. */
  checkIns: { value: number; createdAt: Date }[];
  /** "2027-Q1" for a quarter or "2027" for a year. */
  period: string;
  /**
   * How far towards the target counts as success: 1 for a must-hit goal,
   * 0.7 for a stretch goal (see expectedProgress in checkin-brief).
   */
  successFraction?: number;
  seed?: number;
};

export type ForecastPoint = { at: Date; value: number };
export type ForecastBand = { at: Date; low: number; mid: number; high: number };

export type Forecast =
  | {
      status: "ok";
      direction: "higher" | "lower";
      /** Check-ins used, oldest first, one per day. */
      actual: ForecastPoint[];
      /** The trend's pace, in units per week. */
      perWeek: number;
      /** The end of the period (exclusive: midnight after the last day). */
      end: Date;
      /** Weeks from the latest check-in to the end of the period. */
      weeksLeft: number;
      projected: number;
      low: number;
      high: number;
      /** Chance of reaching the full target, 0 to 1. */
      chance: number;
      /** The value that counts as success (the target, or 70% of the way for a stretch goal). */
      successValue: number;
      /** Chance of reaching successValue, 0 to 1. Same as chance for a must-hit goal. */
      successChance: number;
      successFraction: number;
      /** Projected progress towards the target, 0 to 1. */
      projectedProgress: number;
      /** From the latest check-in to the end of the period, for a chart. */
      band: ForecastBand[];
      sentence: string;
    }
  | { status: "not_enough_data"; checkIns: number; sentence: string }
  | { status: "no_period"; sentence: string };

/** The start and (exclusive) end of a period, in UTC, or null when it isn't a year or quarter. */
export function periodRange(period: string): { start: Date; end: Date } | null {
  const quarter = /^(\d{4})-Q([1-4])$/.exec(period);
  if (quarter) {
    const year = Number(quarter[1]);
    const q = Number(quarter[2]);
    return { start: new Date(Date.UTC(year, (q - 1) * 3, 1)), end: new Date(Date.UTC(year, q * 3, 1)) };
  }
  const year = /^(\d{4})$/.exec(period);
  if (year) {
    const y = Number(year[1]);
    return { start: new Date(Date.UTC(y, 0, 1)), end: new Date(Date.UTC(y + 1, 0, 1)) };
  }
  return null;
}

/** Small, fast, seeded random numbers from 0 to 1 (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One check-in per day (the latest that day), oldest first. */
export function dailyPoints(checkIns: { value: number; createdAt: Date }[]): ForecastPoint[] {
  const sorted = [...checkIns].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const byDay = new Map<string, ForecastPoint>();
  for (const c of sorted) {
    const d = c.createdAt;
    byDay.set(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`, { at: c.createdAt, value: c.value });
  }
  return [...byDay.values()];
}

/** How much a point counts, by its age in weeks before the latest check-in. */
export const recencyWeight = (weeksOld: number) => 0.5 ** (weeksOld / FORECAST_HALF_LIFE_WEEKS);

/** Slope (units per week) of a straight line fitted by weighted least squares. */
export function weightedSlope(points: { x: number; y: number; w: number }[]): number {
  const sw = points.reduce((n, p) => n + p.w, 0);
  if (sw === 0) return 0;
  const mx = points.reduce((n, p) => n + p.w * p.x, 0) / sw;
  const my = points.reduce((n, p) => n + p.w * p.y, 0) / sw;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += p.w * (p.x - mx) * (p.y - my);
    den += p.w * (p.x - mx) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

/** The value at a fraction (0 to 1) of a sorted list, by linear interpolation. */
export function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return NaN;
  const i = (sorted.length - 1) * fraction;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/** Rounds for a sentence: whole numbers from 10 up (243.7 → 244), one decimal below (3.46 → 3.5). */
export function roundForWords(v: number): number {
  const abs = Math.abs(v);
  if (abs >= 10) return Math.round(v);
  return Math.round(v * 10) / 10;
}

const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const withUnit = (v: number, unit: string | null | undefined) => {
  const n = numberFormat.format(roundForWords(v));
  if (!unit) return n;
  return unit === "%" ? `${n}%` : `${n} ${unit}`;
};
const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** The last day of a period, from its exclusive end: "31 Dec". */
export const lastDayLabel = (end: Date) => dayMonth.format(new Date(end.getTime() - DAY));

const ODDS: [number, string][] = [
  [1 / 10, "about a 1 in 10 chance"],
  [1 / 5, "about a 1 in 5 chance"],
  [1 / 4, "about a 1 in 4 chance"],
  [1 / 3, "about a 1 in 3 chance"],
  [1 / 2, "about an even chance"],
  [2 / 3, "about a 2 in 3 chance"],
  [3 / 4, "about a 3 in 4 chance"],
  [4 / 5, "about a 4 in 5 chance"],
  [9 / 10, "about a 9 in 10 chance"],
];

/** A chance in words people read easily: 0.21 → "about a 1 in 5 chance". */
export function oddsWords(p: number): string {
  if (p < 0.06) return "less than a 1 in 20 chance";
  if (p > 0.94) return "more than a 19 in 20 chance";
  let best = ODDS[0];
  for (const o of ODDS) if (Math.abs(o[0] - p) < Math.abs(best[0] - p)) best = o;
  return best[1];
}

export const chancePercent = (p: number) => `${Math.round(p * 100)}%`;

/** "Likely", "Unlikely" or "Could go either way", for a chance of success. */
export function chanceLabel(p: number): "Likely" | "Unlikely" | "Could go either way" {
  if (p < LOW_CHANCE) return "Unlikely";
  if (p >= HIGH_CHANCE) return "Likely";
  return "Could go either way";
}

/** Works out a key result's forecast. See the method at the top of this file. */
export function forecastKeyResult(input: ForecastInput): Forecast {
  const actual = dailyPoints(input.checkIns);
  if (actual.length < FORECAST_MIN_CHECKINS) {
    return {
      status: "not_enough_data",
      checkIns: actual.length,
      sentence: `Not enough check-ins to forecast yet: ${actual.length} of the ${FORECAST_MIN_CHECKINS} needed.`,
    };
  }
  const range = periodRange(input.period);
  if (!range) return { status: "no_period", sentence: "No forecast: the period has no end date." };

  const { startValue, targetValue, unit } = input;
  const direction: "higher" | "lower" = targetValue < startValue ? "lower" : "higher";
  const reached = (v: number, goal: number) => (direction === "higher" ? v >= goal - 1e-9 : v <= goal + 1e-9);
  const successFraction = input.successFraction ?? 1;
  const successValue = startValue + (targetValue - startValue) * successFraction;

  // 1. Trend, weighted towards recent weeks.
  const last = actual[actual.length - 1];
  const weeksBefore = (p: ForecastPoint) => (last.at.getTime() - p.at.getTime()) / WEEK;
  const perWeek = weightedSlope(actual.map((p) => ({ x: -weeksBefore(p), y: p.value, w: recencyWeight(weeksBefore(p)) })));

  // 2. Projection from the latest check-in to the end of the period.
  const weeksLeft = Math.max(0, (range.end.getTime() - last.at.getTime()) / WEEK);
  const projected = last.value + perWeek * weeksLeft;

  // 3. Wobble: each pace between check-ins in a row, less the average pace.
  const paces: { pace: number; w: number }[] = [];
  for (let i = 1; i < actual.length; i++) {
    const weeks = (actual[i].at.getTime() - actual[i - 1].at.getTime()) / WEEK;
    paces.push({ pace: (actual[i].value - actual[i - 1].value) / weeks, w: recencyWeight(weeksBefore(actual[i])) });
  }
  const totalW = paces.reduce((n, p) => n + p.w, 0);
  const meanPace = paces.reduce((n, p) => n + p.w * p.pace, 0) / totalW;
  const wobbles = paces.map((p) => p.pace - meanPace);
  const cumulative: number[] = [];
  paces.reduce((n, p) => {
    cumulative.push((n + p.w) / totalW);
    return n + p.w;
  }, 0);
  const pick = (r: number) => {
    const i = cumulative.findIndex((c) => r < c);
    return wobbles[i === -1 ? wobbles.length - 1 : i];
  };

  // 4. Simulation, one step per week (shorter steps when the weeks don't divide evenly).
  const steps = weeksLeft > 0 ? Math.ceil(weeksLeft - 1e-9) : 0;
  const stepWeeks = steps ? weeksLeft / steps : 0;
  const random = seededRandom(input.seed ?? FORECAST_SEED);
  const columns: number[][] = Array.from({ length: steps }, () => new Array<number>(FORECAST_RUNS));
  const finals = new Array<number>(FORECAST_RUNS);
  for (let run = 0; run < FORECAST_RUNS; run++) {
    let v = last.value;
    for (let step = 0; step < steps; step++) {
      v += (perWeek + pick(random())) * stepWeeks;
      columns[step][run] = v;
    }
    finals[run] = v;
  }

  // 5. Range and chance.
  finals.sort((a, b) => a - b);
  const share = (goal: number) => finals.filter((v) => reached(v, goal)).length / FORECAST_RUNS;
  const bounded = (p: number) => (steps === 0 ? p : Math.min(0.99, Math.max(0.01, p)));
  const chance = bounded(share(targetValue));
  const successChance = successFraction === 1 ? chance : bounded(share(successValue));
  const band: ForecastBand[] = [{ at: last.at, low: last.value, mid: last.value, high: last.value }];
  columns.forEach((column, step) => {
    column.sort((a, b) => a - b);
    const weeks = stepWeeks * (step + 1);
    band.push({
      at: new Date(last.at.getTime() + weeks * WEEK),
      low: percentile(column, FORECAST_RANGE[0]),
      mid: last.value + perWeek * weeks,
      high: percentile(column, FORECAST_RANGE[1]),
    });
  });

  const result = {
    status: "ok" as const,
    direction,
    actual,
    perWeek,
    end: range.end,
    weeksLeft,
    projected,
    low: steps ? percentile(finals, FORECAST_RANGE[0]) : last.value,
    high: steps ? percentile(finals, FORECAST_RANGE[1]) : last.value,
    chance,
    successValue,
    successChance,
    successFraction,
    projectedProgress: keyResultProgress({ startValue, targetValue, currentValue: projected }),
    band,
  };
  return { ...result, sentence: forecastSentence({ ...result, targetValue, unit }) };
}

/** The forecast in one or two plain-English sentences. */
export function forecastSentence(f: {
  direction: "higher" | "lower";
  projected: number;
  targetValue: number;
  unit?: string | null;
  end: Date;
  weeksLeft: number;
  chance: number;
  successChance: number;
  successValue: number;
  successFraction: number;
}): string {
  const by = lastDayLabel(f.end);
  if (f.weeksLeft === 0) {
    return `The period has ended at ${withUnit(f.projected, f.unit)} against a target of ${withUnit(f.targetValue, f.unit)}: target ${f.chance >= 1 ? "hit" : "missed"}.`;
  }
  const where =
    f.direction === "higher"
      ? `reaches about ${withUnit(f.projected, f.unit)} of ${withUnit(f.targetValue, f.unit)}`
      : `gets to about ${withUnit(f.projected, f.unit)} against a target of ${withUnit(f.targetValue, f.unit)}`;
  const stretch =
    f.successFraction === 1
      ? ""
      : ` The ${Math.round(f.successFraction * 100)}% mark that counts as success for a stretch goal is ${withUnit(f.successValue, f.unit)}: ${oddsWords(f.successChance)} (${chancePercent(f.successChance)}) of getting there.`;
  return `At this pace it ${where} by ${by}; ${oddsWords(f.chance)} (${chancePercent(f.chance)}) of hitting the target.${stretch}`;
}

/** A short line of app-computed facts for Grok's prompt input. */
export function forecastFacts(f: Forecast, unit?: string | null): string {
  if (f.status === "not_enough_data") return `not enough check-ins to forecast (${f.checkIns} of ${FORECAST_MIN_CHECKINS})`;
  if (f.status === "no_period") return "no forecast (no period end)";
  const parts = [
    `projected ${withUnit(f.projected, unit)} by ${lastDayLabel(f.end)} (likely range ${withUnit(f.low, unit)} to ${withUnit(f.high, unit)})`,
    `${chancePercent(f.chance)} chance of hitting the target`,
  ];
  if (f.successFraction !== 1) {
    parts.push(`${chancePercent(f.successChance)} chance of reaching ${withUnit(f.successValue, unit)} (success for a stretch goal)`);
  }
  return parts.join(", ");
}

/** The lowest chance of success among forecasts that have one, with its index; null if none do. */
export function weakestForecast(forecasts: (Forecast | undefined)[]): { index: number; chance: number } | null {
  let weakest: { index: number; chance: number } | null = null;
  forecasts.forEach((f, index) => {
    if (f?.status !== "ok") return;
    if (!weakest || f.successChance < weakest.chance) weakest = { index, chance: f.successChance };
  });
  return weakest;
}
