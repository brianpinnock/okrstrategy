/**
 * The cascade: purpose and values → long-term goal → annual goals →
 * quarterly objectives. Pure helpers, kept free of database code.
 */

export type Level = "annual" | "quarterly";

export const levelLabel: Record<Level, string> = {
  annual: "Annual goal",
  quarterly: "Quarterly objective",
};

const yearPattern = /^\d{4}$/;
const quarterPattern = /^\d{4}-Q[1-4]$/;

/** True when the period code suits the level: "2027" for annual, "2027-Q1" for quarterly. */
export function periodMatchesLevel(level: Level, period: string): boolean {
  return level === "annual" ? yearPattern.test(period) : quarterPattern.test(period);
}

/** The year a period belongs to: "2027-Q3" → "2027". */
export function periodYear(period: string): string {
  return period.slice(0, 4);
}

export function currentYear(date = new Date()): string {
  return String(date.getFullYear());
}

type Goal = {
  id: string;
  level: Level;
  period: string;
  parentId: string | null;
};

export type CascadeYear<T extends Goal> = {
  year: string;
  goals: { goal: T; children: T[] }[];
};

/**
 * Groups annual goals by year, each with the quarterly objectives that
 * support it, and lists quarterly objectives that link to nothing above them.
 */
export function buildCascade<T extends Goal>(goals: T[]) {
  const annual = goals.filter((g) => g.level === "annual");
  const annualIds = new Set(annual.map((g) => g.id));
  const quarterly = goals.filter((g) => g.level === "quarterly");

  const years = [...new Set(annual.map((g) => g.period))].sort();
  const cascade: CascadeYear<T>[] = years.map((year) => ({
    year,
    goals: annual
      .filter((g) => g.period === year)
      .map((goal) => ({
        goal,
        children: quarterly
          .filter((q) => q.parentId === goal.id)
          .sort((a, b) => a.period.localeCompare(b.period)),
      })),
  }));

  const unlinked = quarterly.filter((q) => !q.parentId || !annualIds.has(q.parentId));
  return { cascade, unlinked };
}
