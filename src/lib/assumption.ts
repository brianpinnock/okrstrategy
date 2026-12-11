/**
 * The assumptions register: what would have to be true for the strategy to
 * work. Pure helpers, shared by the server and the browser.
 *
 * - "What would have to be true?" is A.G. Lafley and Roger Martin's question
 *   for testing a strategic choice (Playing to Win, 2013).
 * - Writing assumptions down, testing them and checking them at set points
 *   comes from Rita Gunther McGrath and Ian MacMillan's discovery-driven
 *   planning ("Discovery-Driven Planning", HBR, 1995).
 * - The KPI tripwire is a signpost: a reading that says an assumption may have
 *   stopped holding, decided in advance so nobody has to argue about it later.
 */

import { formatKpiValue } from "./kpi";

export type AssumptionStatus = "open" | "confirmed" | "disproved" | "retired";
export type AssumptionConfidence = "untested" | "holding" | "shaky" | "disproved";
export type TripwireWhen = "above" | "below";
/** No tripwire, one with no KPI reading yet, one that is set and quiet, or one that has gone off. */
export type TripwireState = "none" | "no_data" | "armed" | "tripped";

export const ASSUMPTION_STATEMENT_MAX = 300;
/** How many suggestions Grok gives at once. */
export const SUGGESTION_LIMIT = 6;

export const statusLabel: Record<AssumptionStatus, string> = {
  open: "Open",
  confirmed: "Confirmed",
  disproved: "Disproved",
  retired: "Retired",
};

export const confidenceLabel: Record<AssumptionConfidence, { label: string; hint: string }> = {
  untested: { label: "Untested", hint: "No evidence either way yet" },
  holding: { label: "Holding up", hint: "The evidence so far supports it" },
  shaky: { label: "Shaky", hint: "Some evidence against it, or mixed signals" },
  disproved: { label: "Disproved", hint: "The evidence says it is not true" },
};

export const tripwireLabel: Record<TripwireWhen, string> = {
  above: "goes above",
  below: "goes below",
};

export const tripwireStateLabel: Record<TripwireState, string> = {
  none: "No tripwire",
  no_data: "No reading yet",
  armed: "Tripwire set",
  tripped: "Tripped",
};

type Tripwire = {
  status: AssumptionStatus;
  kpiId: string | null;
  tripwireValue: number | null;
  tripwireWhen: TripwireWhen | null;
};

/** Whether a tripwire is fully set: a KPI, a value and a direction. */
export function hasTripwire(a: Omit<Tripwire, "status">): boolean {
  return a.kpiId !== null && a.tripwireValue !== null && a.tripwireWhen !== null;
}

/**
 * Where the tripwire stands, given the KPI's latest reading. It only goes off
 * on an open assumption, and only once the reading is past the value.
 */
export function tripwireState(a: Tripwire, latest: number | null | undefined): TripwireState {
  if (!hasTripwire(a)) return "none";
  if (latest === null || latest === undefined) return "no_data";
  if (a.status !== "open") return "armed";
  const past = a.tripwireWhen === "above" ? latest > a.tripwireValue! : latest < a.tripwireValue!;
  return past ? "tripped" : "armed";
}

export function tripwireTripped(a: Tripwire, latest: number | null | undefined): boolean {
  return tripwireState(a, latest) === "tripped";
}

/** An open assumption whose review date has come. */
export function reviewDue(a: { status: AssumptionStatus; reviewOn: string | null }, today: string): boolean {
  return a.status === "open" && a.reviewOn !== null && a.reviewOn <= today;
}

/** A message when the tripwire is only half filled in, else null. */
export function tripwireProblem(a: { kpiId: string | null; tripwireValue: number | null; tripwireWhen: TripwireWhen | null }) {
  const set = [a.kpiId !== null, a.tripwireValue !== null, a.tripwireWhen !== null].filter(Boolean).length;
  if (set === 0 || set === 3) return null;
  return "A tripwire needs a KPI, a direction and a value. Fill in all three, or none.";
}

type Sortable = Tripwire & { reviewOn: string | null; confidence: AssumptionConfidence; createdAt: Date };

const confidenceRank: Record<AssumptionConfidence, number> = { disproved: 0, shaky: 1, untested: 2, holding: 3 };

/**
 * Most urgent first: tripped tripwires, then reviews that are due, then by
 * confidence (shaky before untested before holding up), then the soonest
 * review date, then oldest first.
 */
export function sortAssumptions<T extends Sortable>(
  list: T[],
  today: string,
  latest: (a: T) => number | null | undefined,
): T[] {
  const rank = (a: T) => (tripwireTripped(a, latest(a)) ? 0 : reviewDue(a, today) ? 1 : 2);
  return [...list].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    const c = confidenceRank[a.confidence] - confidenceRank[b.confidence];
    if (c !== 0) return c;
    if (a.reviewOn !== b.reviewOn) {
      if (a.reviewOn === null) return 1;
      if (b.reviewOn === null) return -1;
      return a.reviewOn < b.reviewOn ? -1 : 1;
    }
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
}

/** Open assumptions that need a look: tripped tripwires and due reviews. */
export function assumptionAlerts<T extends Sortable>(list: T[], today: string, latest: (a: T) => number | null | undefined) {
  const open = list.filter((a) => a.status === "open");
  return {
    tripped: open.filter((a) => tripwireTripped(a, latest(a))),
    reviewDue: open.filter((a) => reviewDue(a, today)),
    shaky: open.filter((a) => a.confidence === "shaky" || a.confidence === "disproved"),
  };
}

/** The tripwire in words, e.g. "Alert when Service-plan members goes below 150 members". */
export function describeTripwire(
  a: { tripwireValue: number | null; tripwireWhen: TripwireWhen | null },
  kpi: { name: string; unit: string | null } | null,
): string | null {
  if (!kpi || a.tripwireValue === null || a.tripwireWhen === null) return null;
  return `Alert when ${kpi.name} ${tripwireLabel[a.tripwireWhen]} ${formatKpiValue(a.tripwireValue, kpi.unit)}`;
}

/** The strategy written out for Grok, with the assumptions already on the register. */
export function suggestionInput(strategy: string, existing: string[]): string {
  const lines = [strategy.trim() || "No strategy written yet."];
  if (existing.length > 0) {
    lines.push("", "Assumptions the team has already written:");
    for (const a of existing) lines.push(`- ${a}`);
  }
  return lines.join("\n");
}

/** Drops suggestions that repeat one another or an assumption already on the register. */
export function newSuggestions<T extends { statement: string }>(suggested: T[], existing: string[]): T[] {
  const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const seen = new Set(existing.map(key));
  const out: T[] = [];
  for (const s of suggested) {
    const k = key(s.statement);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out.slice(0, SUGGESTION_LIMIT);
}
