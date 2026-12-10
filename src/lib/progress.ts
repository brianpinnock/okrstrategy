/**
 * Progress of a key result as a fraction from 0 to 1.
 *
 * Works for targets that go up (grow revenue from 10 to 50) and down
 * (cut churn from 8% to 3%). Values beyond the target count as 100%,
 * values behind the start count as 0%.
 */
export function keyResultProgress(kr: {
  startValue: number;
  targetValue: number;
  currentValue: number;
}): number {
  const span = kr.targetValue - kr.startValue;
  if (span === 0) {
    return kr.currentValue === kr.targetValue ? 1 : 0;
  }
  const fraction = (kr.currentValue - kr.startValue) / span;
  return Math.min(1, Math.max(0, fraction));
}

/** Objective progress: the average of its key results. 0 when it has none. */
export function objectiveProgress(
  keyResults: { startValue: number; targetValue: number; currentValue: number }[],
): number {
  if (keyResults.length === 0) return 0;
  const total = keyResults.reduce((sum, kr) => sum + keyResultProgress(kr), 0);
  return total / keyResults.length;
}

/** "Q1 2027"-style label for the current quarter's period code. */
export function currentPeriod(date = new Date()): string {
  const quarter = Math.floor(date.getMonth() / 3) + 1;
  return `${date.getFullYear()}-Q${quarter}`;
}

export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}
