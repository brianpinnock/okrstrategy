/**
 * The decision log. Pure helpers, shared by the server and the browser.
 *
 * - The record format follows Michael Nygard's architecture decision records
 *   ("Documenting Architecture Decisions", 2011): a numbered title, context,
 *   the decision, its status and its consequences. Records are not edited once
 *   decided; a new decision replaces an old one.
 * - Reversible and hard-to-reverse decisions follow Jeff Bezos's two kinds of
 *   decision (Amazon shareholder letters, 2015 and 2016): most can be made fast
 *   and undone; the few that can't deserve more care.
 * - The review separates the quality of the decision from how it turned out,
 *   as in a decision journal, so a good call with bad luck isn't counted as a
 *   mistake (Annie Duke, Thinking in Bets, 2018, calls the trap "resulting").
 */

export type DecisionStatus = "proposed" | "decided" | "superseded" | "withdrawn";
export type Reversibility = "two_way" | "one_way";
export type ReviewGrade = "good" | "mixed" | "poor";

export const statusLabel: Record<DecisionStatus, string> = {
  proposed: "Proposed",
  decided: "Decided",
  superseded: "Replaced",
  withdrawn: "Withdrawn",
};

export const reversibilityLabel: Record<Reversibility, { label: string; hint: string }> = {
  two_way: {
    label: "Easy to reverse",
    hint: "If it turns out wrong, you can undo it cheaply. Decide fast, with one person making the call.",
  },
  one_way: {
    label: "Hard to reverse",
    hint: "Costly or impossible to undo. Weigh at least two options, say what you expect, and set a date to look back.",
  },
};

export const gradeLabel: Record<ReviewGrade, string> = { good: "Good", mixed: "Mixed", poor: "Poor" };

/** A decision number as shown: D-007. */
export const decisionCode = (n: number) => `D-${String(n).padStart(3, "0")}`;

/** The options, one per line, with bullets and numbering stripped. */
export function parseOptions(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, "").trim())
    .filter((line) => line.length > 0);
}

export type DecisionDraft = {
  title: string;
  context: string | null;
  options: string | null;
  choice: string | null;
  expected: string | null;
  reversibility: Reversibility;
  reviewOn: string | null;
};

/**
 * What still has to be written before a proposal can be decided. Every
 * decision needs its context and what was decided; a hard-to-reverse one also
 * needs two options, an expected result and a review date.
 */
export function decideProblems(d: DecisionDraft): string[] {
  const problems: string[] = [];
  if (!d.context?.trim()) problems.push("Say what the situation is (context).");
  if (!d.choice?.trim()) problems.push("Write down what was decided, and why.");
  if (d.reversibility === "one_way") {
    if (parseOptions(d.options).length < 2) problems.push("A hard-to-reverse decision needs at least two options weighed.");
    if (!d.expected?.trim()) problems.push("Say what you expect to happen, so it can be checked later.");
    if (!d.reviewOn) problems.push("Set a date to look back on it.");
  }
  return problems;
}

/** A decided record whose review date has come and that hasn't been reviewed. */
export function reviewDue(
  d: { status: DecisionStatus; reviewOn: string | null; reviewedAt: Date | null },
  today: string,
): boolean {
  return d.status === "decided" && d.reviewOn !== null && d.reviewOn <= today && d.reviewedAt === null;
}

export type Quadrant = "earned" | "unlucky" | "lucky" | "learn";

/**
 * Where a reviewed decision falls when its quality and its outcome are judged
 * apart. Mixed on either side leaves it out of the grid.
 */
export function quadrant(quality: ReviewGrade | null, outcome: ReviewGrade | null): Quadrant | null {
  if (!quality || !outcome || quality === "mixed" || outcome === "mixed") return null;
  if (quality === "good") return outcome === "good" ? "earned" : "unlucky";
  return outcome === "good" ? "lucky" : "learn";
}

export const quadrantLabel: Record<Quadrant, { label: string; hint: string }> = {
  earned: { label: "Good call, good result", hint: "Do more of whatever made this work." },
  unlucky: { label: "Good call, bad result", hint: "Not a mistake: the reasoning was sound and the dice fell badly." },
  lucky: { label: "Poor call, good result", hint: "It worked, but don't count on that happening again." },
  learn: { label: "Poor call, bad result", hint: "The one to learn from: what would you weigh differently?" },
};

/** Counts of reviewed decisions in each quadrant. */
export function reviewGrid(
  decisions: { reviewQuality: ReviewGrade | null; reviewOutcome: ReviewGrade | null }[],
): Record<Quadrant, number> {
  const grid: Record<Quadrant, number> = { earned: 0, unlucky: 0, lucky: 0, learn: 0 };
  for (const d of decisions) {
    const q = quadrant(d.reviewQuality, d.reviewOutcome);
    if (q) grid[q] += 1;
  }
  return grid;
}

/** A proposal written out for Grok to challenge. */
export function challengeInput(
  d: DecisionDraft & { consequences: string | null; dissent: string | null; confidence: number | null },
  objectiveTitle: string | null,
): string {
  const lines = [`Decision: ${d.title}`];
  lines.push(`Reversibility: ${reversibilityLabel[d.reversibility].label}`);
  if (objectiveTitle) lines.push(`Serves the objective: ${objectiveTitle}`);
  const field = (label: string, value: string | null) => {
    if (value?.trim()) lines.push(`${label}: ${value.trim()}`);
  };
  field("Context", d.context);
  const options = parseOptions(d.options);
  if (options.length) {
    lines.push("Options weighed:");
    for (const o of options) lines.push(`- ${o}`);
  } else {
    lines.push("Options weighed: none written down");
  }
  field("What was decided and why", d.choice);
  field("Consequences", d.consequences);
  field("Expected result", d.expected);
  if (d.confidence) lines.push(`Decider's confidence it will work: ${d.confidence}/10`);
  field("Disagreement on record", d.dissent);
  return lines.join("\n");
}
