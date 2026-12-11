/**
 * Risks and pre-mortems. Pure helpers, shared by the server and the browser.
 *
 * - The pre-mortem is Gary Klein's ("Performing a Project Premortem", HBR,
 *   September 2007): assume the plan has failed, then list the reasons why.
 * - Risk as the effect of uncertainty on objectives, scored by likelihood and
 *   impact, follows common risk-register practice (as in ISO 31000). The raw
 *   likelihood and impact are kept alongside the score, since a matrix alone
 *   can rank risks badly (Cox, "What's Wrong with Risk Matrices?", 2008).
 */

export type RiskStatus = "open" | "closed" | "happened";
export type RiskResponse = "reduce" | "avoid" | "share" | "accept";
export type RiskLevel = "high" | "medium" | "low" | "unscored";

export const likelihoodLabel: Record<number, string> = {
  1: "Rare",
  2: "Unlikely",
  3: "Possible",
  4: "Likely",
  5: "Almost certain",
};

export const impactLabel: Record<number, string> = {
  1: "Minor",
  2: "Moderate",
  3: "Significant",
  4: "Major",
  5: "Severe",
};

export const responseLabel: Record<RiskResponse, { label: string; hint: string }> = {
  reduce: { label: "Reduce", hint: "Act to make it less likely or less harmful" },
  avoid: { label: "Avoid", hint: "Change the plan so it can't happen" },
  share: { label: "Share", hint: "Hand part of it to someone better placed, such as a partner or insurer" },
  accept: { label: "Accept", hint: "Live with it and watch it" },
};

export const statusLabel: Record<RiskStatus, string> = {
  open: "Open",
  closed: "Closed",
  happened: "Happened",
};

export const levelLabel: Record<RiskLevel, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
  unscored: "Not scored",
};

/** How many reasons one pre-mortem can turn into risks. */
export const PREMORTEM_REASON_LIMIT = 12;
export const RISK_TITLE_MAX = 200;

type Scored = { likelihood: number | null; impact: number | null };

/** Likelihood × impact, 1 to 25, or null until both are scored. */
export function riskScore({ likelihood, impact }: Scored): number | null {
  if (!likelihood || !impact) return null;
  return likelihood * impact;
}

/** Low up to 4, medium 5 to 12, high 15 and over (the products jump from 12 to 15). */
export function riskLevel(risk: Scored): RiskLevel {
  const score = riskScore(risk);
  if (score === null) return "unscored";
  if (score >= 15) return "high";
  if (score >= 5) return "medium";
  return "low";
}

/** An open risk whose review date has come. */
export function reviewDue(risk: { status: RiskStatus; reviewOn: string | null }, today: string): boolean {
  return risk.status === "open" && risk.reviewOn !== null && risk.reviewOn <= today;
}

/** Highest score first; unscored risks after scored ones; then oldest first. */
export function sortRisks<T extends Scored & { createdAt: Date }>(risks: T[]): T[] {
  return [...risks].sort((a, b) => {
    const sa = riskScore(a) ?? -1;
    const sb = riskScore(b) ?? -1;
    if (sa !== sb) return sb - sa;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
}

/** Counts of scored risks per cell, indexed [likelihood - 1][impact - 1]. */
export function heatMap(risks: Scored[]): number[][] {
  const grid = Array.from({ length: 5 }, () => Array<number>(5).fill(0));
  for (const r of risks) {
    if (riskScore(r) !== null) grid[r.likelihood! - 1][r.impact! - 1] += 1;
  }
  return grid;
}

/**
 * Turns the pre-mortem's free text into a list of reasons: one per line, with
 * bullets and numbering stripped, repeats dropped and long lines cut.
 */
export function parseReasons(text: string): string[] {
  const seen = new Set<string>();
  const reasons: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const reason = line
      .replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, "")
      .trim()
      .slice(0, RISK_TITLE_MAX);
    const key = reason.toLowerCase();
    if (reason.length < 3 || seen.has(key)) continue;
    seen.add(key);
    reasons.push(reason);
  }
  return reasons;
}

/** Open risks that most need attention: high ones with no owner or no plan, and overdue reviews. */
export function riskAlerts<
  T extends Scored & { status: RiskStatus; ownerId: string | null; mitigation: string | null; reviewOn: string | null },
>(risks: T[], today: string) {
  const open = risks.filter((r) => r.status === "open");
  return {
    high: open.filter((r) => riskLevel(r) === "high"),
    highWithoutOwner: open.filter((r) => riskLevel(r) === "high" && !r.ownerId),
    highWithoutPlan: open.filter((r) => riskLevel(r) === "high" && !r.mitigation),
    unscored: open.filter((r) => riskLevel(r) === "unscored"),
    reviewDue: open.filter((r) => reviewDue(r, today)),
  };
}

/** The objective written out for Grok's pre-mortem suggestions. */
export function premortemInput(
  o: {
    title: string;
    description: string | null;
    period: string;
    keyResults: { title: string; startValue: number; targetValue: number; unit: string | null }[];
  },
  written: string[],
): string {
  const lines = [`Period: ${o.period}`, `Objective: ${o.title}`];
  if (o.description) lines.push(`Why it matters: ${o.description}`);
  o.keyResults.forEach((kr, i) =>
    lines.push(`Key result ${i + 1}: ${kr.title} (from ${kr.startValue} to ${kr.targetValue}${kr.unit ? ` ${kr.unit}` : ""})`),
  );
  if (written.length > 0) {
    lines.push("Reasons the team has already written:");
    for (const r of written) lines.push(`- ${r}`);
  }
  return lines.join("\n");
}
