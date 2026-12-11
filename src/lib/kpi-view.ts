import { type Direction, type KpiStatus, type Trend, kpiStatus, kpiTrend, readingDue, statusRank } from "@/lib/kpi";

type KpiLike = {
  direction: Direction;
  target: number | null;
  threshold: number | null;
  frequency: "weekly" | "monthly" | "quarterly";
  /** Newest first, as the database returns them. */
  readings: { readOn: string; value: number }[];
};

export type KpiSummary = {
  status: KpiStatus;
  trend: Trend;
  latest: { readOn: string; value: number } | null;
  due: boolean;
  /** Oldest first, for charts. */
  points: { readOn: string; value: number }[];
};

/** Status, trend and due flag for a KPI from its readings. */
export function summarise(k: KpiLike, today = new Date()): KpiSummary {
  const points = [...k.readings].reverse();
  const latest = k.readings[0] ?? null;
  return {
    status: kpiStatus(k, latest?.value),
    trend: kpiTrend(
      points.map((p) => p.value),
      k.direction,
    ),
    latest,
    due: readingDue(k.frequency, latest?.readOn ?? null, today),
    points,
  };
}

/** Worst first: off target, then watch, then the rest. */
export function byStatus<T extends { summary: KpiSummary }>(a: T, b: T) {
  return statusRank[a.summary.status] - statusRank[b.summary.status];
}
