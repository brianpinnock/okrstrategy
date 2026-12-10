/**
 * ISO weeks ("2026-W50"): weeks start on Monday, and week 1 is the week
 * with the year's first Thursday in it.
 */

/** Most open actions in one week. Five commitments is a plan; more is a to-do list. */
export const ACTION_LIMIT = 5;

const pad = (n: number) => String(n).padStart(2, "0");

export function isoWeek(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day); // the Thursday of this week
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${pad(week)}`;
}

export function isWeekCode(value: string): boolean {
  return /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(value);
}

/** Monday of an ISO week, at local midnight. */
export function weekStart(code: string): Date {
  const match = /^(\d{4})-W(\d{2})$/.exec(code);
  if (!match) throw new Error(`Not a week code: ${code}`);
  const year = Number(match[1]);
  const week = Number(match[2]);
  const jan4 = new Date(year, 0, 4);
  const jan4Day = jan4.getDay() || 7;
  const monday = new Date(year, 0, 4 - jan4Day + 1);
  monday.setDate(monday.getDate() + (week - 1) * 7);
  return monday;
}

export function shiftWeek(code: string, weeks: number): string {
  const monday = weekStart(code);
  monday.setDate(monday.getDate() + weeks * 7);
  return isoWeek(monday);
}

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** "7 Dec – 13 Dec 2026" */
export function weekLabel(code: string): string {
  const start = weekStart(code);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return `${day.format(start)} – ${day.format(end)} ${end.getFullYear()}`;
}

/** True when the last check-in is older than this week's Monday, or missing. */
export function needsCheckIn(lastCheckIn: Date | null | undefined, now = new Date()): boolean {
  if (!lastCheckIn) return true;
  return lastCheckIn < weekStart(isoWeek(now));
}
