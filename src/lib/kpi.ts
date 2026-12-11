/**
 * Key performance indicators: measures of health tracked over time against a
 * target. After Kaplan and Norton's Balanced Scorecard (1992): a few measures,
 * each with a target, read on a regular rhythm.
 *
 * Objectives are for change and end with their quarter; KPIs keep running.
 * When a KPI goes off target, that is a reason to set an objective to fix it.
 */

import { isoWeek } from "./week";

/**
 * Above this many active KPIs the list stops being the vital few. A nudge,
 * not a hard limit: some health measures simply have to be watched.
 */
export const KPI_GUIDE = 10;

export type Direction = "up" | "down";
export type Frequency = "weekly" | "monthly" | "quarterly";
export type KpiStatus = "on_target" | "watch" | "off_target" | "no_target" | "no_data";
export type Trend = "improving" | "worsening" | "flat" | "none";

export const directionLabel: Record<Direction, string> = {
  up: "Higher is better",
  down: "Lower is better",
};

export const frequencyLabel: Record<Frequency, string> = {
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
};

export const statusLabel: Record<KpiStatus, string> = {
  on_target: "On target",
  watch: "Watch",
  off_target: "Off target",
  no_target: "No target",
  no_data: "No readings",
};

type Limits = { direction: Direction; target: number | null; threshold: number | null };

/** True when a is at least as good as b for this direction. */
const atLeast = (direction: Direction, a: number, b: number) => (direction === "up" ? a >= b : a <= b);

/**
 * Where a value sits against the target. Between the threshold and the target
 * is "watch"; past the threshold, or short of a target with no threshold, is
 * "off target".
 */
export function kpiStatus(limits: Limits, value: number | null | undefined): KpiStatus {
  if (value === null || value === undefined) return "no_data";
  if (limits.target === null) return "no_target";
  if (atLeast(limits.direction, value, limits.target)) return "on_target";
  if (limits.threshold !== null && atLeast(limits.direction, value, limits.threshold)) return "watch";
  return "off_target";
}

/** A message when the target and threshold don't fit together, else null. */
export function limitsProblem({ direction, target, threshold }: Limits): string | null {
  if (threshold === null) return null;
  if (target === null) return "Set a target before a threshold";
  if (threshold === target) return "The threshold must differ from the target";
  if (direction === "up" && threshold > target) {
    return "When higher is better, the threshold sits below the target";
  }
  if (direction === "down" && threshold < target) {
    return "When lower is better, the threshold sits above the target";
  }
  return null;
}

/** Whether the latest reading is better or worse than the one before it. */
export function kpiTrend(values: number[], direction: Direction): Trend {
  if (values.length < 2) return "none";
  const [prev, last] = values.slice(-2);
  if (last === prev) return "flat";
  return atLeast(direction, last, prev) ? "improving" : "worsening";
}

export const statusRank: Record<KpiStatus, number> = {
  off_target: 0,
  watch: 1,
  no_data: 2,
  no_target: 3,
  on_target: 4,
};

/** "YYYY-MM-DD" for a local date. */
export function dateCode(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isDateCode(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** Parses "YYYY-MM-DD" as a local date. */
export function parseDateCode(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** The reporting period a date falls in: an ISO week, a month or a quarter. */
export function readingPeriod(frequency: Frequency, date: Date): string {
  if (frequency === "weekly") return isoWeek(date);
  if (frequency === "monthly") return dateCode(date).slice(0, 7);
  return `${date.getFullYear()}-Q${Math.floor(date.getMonth() / 3) + 1}`;
}

/** A reading is due when there is none yet in the current week, month or quarter. */
export function readingDue(frequency: Frequency, lastReadOn: string | null, today = new Date()): boolean {
  if (!lastReadOn) return true;
  return readingPeriod(frequency, parseDateCode(lastReadOn)) !== readingPeriod(frequency, today);
}

const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

/** Currency symbols go in front of the number: $44, not 44 $. */
const PREFIX_UNITS = new Set(["$", "£", "€", "¥", "R", "R$", "A$", "C$", "NZ$", "US$"]);

export function formatKpiValue(value: number, unit: string | null): string {
  if (!unit) return number.format(value);
  if (unit === "%") return `${number.format(value)}%`;
  if (PREFIX_UNITS.has(unit)) {
    return value < 0 ? `-${unit}${number.format(-value)}` : `${unit}${number.format(value)}`;
  }
  return `${number.format(value)} ${unit}`;
}
