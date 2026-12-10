/**
 * Focus rules: the platform's bias towards doing fewer things at once.
 *
 * Kept free of database code so they are easy to test and reuse.
 */

/** Most active objectives one person should carry in a quarter. */
export const OBJECTIVE_LIMIT = 5;

/** Most key results one objective should carry. */
export const KEY_RESULT_LIMIT = 5;

/** Days at the start of a quarter for planning, before new objectives count as mid-quarter. */
export const PLANNING_DAYS = 14;

export type Scores = {
  impact: number | null;
  confidence: number | null;
  effort: number | null;
};

/**
 * Candidate score: impact × confidence ÷ effort, each scored 1 to 10.
 * A high-impact, well-understood, cheap idea scores highest (up to 100).
 * Null until all three are scored.
 */
export function candidateScore({ impact, confidence, effort }: Scores): number | null {
  if (impact == null || confidence == null || effort == null || effort <= 0) return null;
  return Math.round(((impact * confidence) / effort) * 10) / 10;
}

/** Sorts candidates best score first; unscored ones go last. */
export function rankCandidates<T extends Scores>(candidates: T[]): T[] {
  return [...candidates].sort(
    (a, b) => (candidateScore(b) ?? -1) - (candidateScore(a) ?? -1),
  );
}

/** First day of a period code: a year such as "2027" or a quarter such as "2027-Q1". */
export function periodStart(period: string): Date {
  const year = /^(\d{4})$/.exec(period);
  if (year) return new Date(Number(year[1]), 0, 1);
  const quarter = /^(\d{4})-Q([1-4])$/.exec(period);
  if (!quarter) throw new Error(`Not a period code: ${period}`);
  return new Date(Number(quarter[1]), (Number(quarter[2]) - 1) * 3, 1);
}

/** First day after a period ends. */
export function periodEnd(period: string): Date {
  const start = periodStart(period);
  const months = /^\d{4}$/.test(period) ? 12 : 3;
  return new Date(start.getFullYear(), start.getMonth() + months, 1);
}

/** True once a period is under way, past its planning window and not yet over. */
export function isMidPeriod(period: string, now = new Date()): boolean {
  const planningEnds = periodStart(period);
  planningEnds.setDate(planningEnds.getDate() + PLANNING_DAYS);
  return now >= planningEnds && now < periodEnd(period);
}

export type ActivationCheck = {
  /** Mid-quarter with objectives already running: ask "What does this replace?" */
  askWhatItReplaces: boolean;
  /** Going over the objective limit: ask for a reason to record. */
  overLimit: boolean;
  /** Active objectives in the quarter once this one is added. */
  countAfter: number;
};

/**
 * What to ask before a candidate becomes an active objective.
 * Replacing an objective keeps the count the same, so it never needs an override.
 */
export function activationCheck(input: {
  period: string;
  activeCount: number;
  replacing: boolean;
  now?: Date;
}): ActivationCheck {
  const countAfter = input.activeCount + 1 - (input.replacing ? 1 : 0);
  return {
    askWhatItReplaces: input.activeCount > 0 && isMidPeriod(input.period, input.now),
    overLimit: countAfter > OBJECTIVE_LIMIT,
    countAfter,
  };
}
