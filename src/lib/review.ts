/**
 * Closing a period. Grades run 0.0 to 1.0, after Google's OKR grading
 * (re:Work); the review questions follow the after-action review.
 */

/** Suggested grade from measured progress, to the nearest 0.1. */
export function suggestedGrade(progress: number): number {
  return Math.round(Math.min(1, Math.max(0, progress)) * 10) / 10;
}

export type GradeBand = "delivered" | "progress" | "missed";

/** 0.7 and up delivered, 0.4 to 0.6 made progress, below 0.4 missed. */
export function gradeBand(score: number): GradeBand {
  if (score >= 0.7) return "delivered";
  if (score >= 0.4) return "progress";
  return "missed";
}

export const bandLabel: Record<GradeBand, string> = {
  delivered: "Delivered",
  progress: "Made progress",
  missed: "Missed",
};

/**
 * Sums up a closed period. Must-hit objectives are expected to reach 1.0;
 * stretch objectives are judged against about 0.7.
 */
export function periodSummary(closed: { kind: "committed" | "stretch"; finalScore: number | null }[]) {
  const graded = closed.filter((o) => o.finalScore !== null) as { kind: "committed" | "stretch"; finalScore: number }[];
  const committed = graded.filter((o) => o.kind === "committed");
  const stretch = graded.filter((o) => o.kind === "stretch");
  const average = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null);
  return {
    graded: graded.length,
    average: average(graded.map((o) => o.finalScore)),
    mustHitMet: committed.filter((o) => o.finalScore >= 1).length,
    mustHitTotal: committed.length,
    stretchAverage: average(stretch.map((o) => o.finalScore)),
  };
}
