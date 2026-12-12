import { z } from "zod";
import { type CheckinTone, checkinToneLabel } from "./checkin-brief";
import { confidenceSignal } from "./confidence";
import { type KpiStatus, statusLabel as kpiStatusLabel } from "./kpi";
import { formatPercent } from "./progress";
import { type RiskStatus, riskLevel, riskScore } from "./risk";
import { needsCheckIn } from "./week";
import { type Forecast, LOW_CHANCE, chancePercent } from "./forecast";

/**
 * The weekly team meeting: an agenda built from the team's own data, plus a
 * ranked list of issues to settle. Pure (no database, no network) so it can be
 * tested.
 *
 * The order follows the weekly session in McChesney, Covey and Huling's
 * execution model (account for last week's commitments, review the scoreboard,
 * make new commitments) and Patrick Lencioni's tactical meeting (a quick
 * lightning round, then the agenda the scoreboard calls for). Issues are
 * raised, talked through and closed with a written decision.
 */

/* ---------- What a link points at ---------- */

export const issueLinkKinds = ["objective", "key_result", "kpi", "risk"] as const;
export type IssueLinkKind = (typeof issueLinkKinds)[number];
export type IssueLink = { kind: IssueLinkKind; id: string };

export const linkKindLabel: Record<IssueLinkKind, string> = {
  objective: "Objective",
  key_result: "Key result",
  kpi: "KPI",
  risk: "Risk",
};

/** The one link an issue row carries, from its four nullable columns. */
export function issueLink(row: {
  objectiveId: string | null;
  keyResultId: string | null;
  kpiId: string | null;
  riskId: string | null;
}): IssueLink | null {
  if (row.keyResultId) return { kind: "key_result", id: row.keyResultId };
  if (row.objectiveId) return { kind: "objective", id: row.objectiveId };
  if (row.kpiId) return { kind: "kpi", id: row.kpiId };
  if (row.riskId) return { kind: "risk", id: row.riskId };
  return null;
}

/** The four columns for one link (or none). */
export function linkColumns(link: IssueLink | null) {
  return {
    objectiveId: link?.kind === "objective" ? link.id : null,
    keyResultId: link?.kind === "key_result" ? link.id : null,
    kpiId: link?.kind === "kpi" ? link.id : null,
    riskId: link?.kind === "risk" ? link.id : null,
  };
}

export const linkKey = (link: IssueLink) => `${link.kind}:${link.id}`;

/** "key_result:abc" back into a link, or null. */
export function parseLinkKey(value: string | null | undefined): IssueLink | null {
  if (!value) return null;
  const i = value.indexOf(":");
  if (i < 1) return null;
  const kind = value.slice(0, i) as IssueLinkKind;
  const id = value.slice(i + 1);
  if (!issueLinkKinds.includes(kind) || !id) return null;
  return { kind, id };
}

/* ---------- Last week's commitments ---------- */

export type CommitmentAction = {
  id: string;
  ownerId: string;
  text: string;
  done: boolean;
  carriedOver: number;
};

export type PersonCommitments = {
  person: { id: string; name: string };
  actions: CommitmentAction[];
  done: number;
  total: number;
  /** Last week's unfinished actions that were moved on to this week. */
  movedOn: number;
  /** Last week's actions that had already been moved on from earlier weeks. */
  carriedIn: number;
};

/**
 * Each person's actions for last week, done or not. Actions moved on to this
 * week no longer sit in last week, so they are counted from this week's
 * actions that carry a carried-over count.
 */
export function commitmentSummary(
  people: { id: string; name: string }[],
  lastWeek: CommitmentAction[],
  thisWeek: CommitmentAction[],
): PersonCommitments[] {
  return people.map((person) => {
    const actions = lastWeek
      .filter((a) => a.ownerId === person.id)
      .sort((a, b) => Number(a.done) - Number(b.done));
    const movedOn = thisWeek.filter((a) => a.ownerId === person.id && a.carriedOver > 0).length;
    return {
      person,
      actions,
      done: actions.filter((a) => a.done).length,
      total: actions.length + movedOn,
      movedOn,
      carriedIn: actions.filter((a) => a.carriedOver > 0).length,
    };
  });
}

/** Done out of committed across the team, counting moved-on actions as not done. */
export function completionRate(rows: PersonCommitments[]): number | null {
  const total = rows.reduce((n, r) => n + r.total, 0);
  if (total === 0) return null;
  return rows.reduce((n, r) => n + r.done, 0) / total;
}

/* ---------- Needs attention ---------- */

export type AttentionReason =
  | "objective_off_track"
  | "objective_at_risk"
  | "high_risk"
  | "kpi_off_target"
  | "low_confidence"
  | "falling_confidence"
  | "no_checkin"
  | "low_chance";

/** Lower is more urgent. */
export const reasonWeight: Record<AttentionReason, number> = {
  objective_off_track: 0,
  high_risk: 1,
  kpi_off_target: 1,
  low_confidence: 2,
  objective_at_risk: 3,
  falling_confidence: 3,
  no_checkin: 4,
  low_chance: 2,
};

export type AttentionItem = {
  link: IssueLink;
  title: string;
  /** Where it sits, such as the objective a key result belongs to. */
  context: string | null;
  href: string;
  reasons: { reason: AttentionReason; words: string }[];
  /** The weight of its most urgent reason. */
  weight: number;
  /** Already on the open issues list. */
  onList: boolean;
};

export type AttentionInput = {
  objectives: {
    id: string;
    title: string;
    status: { tone: CheckinTone; reasons: string[] };
    keyResults: {
      id: string;
      title: string;
      /** Newest first. */
      checkIns: { confidence: number; createdAt: Date }[];
      /** The app's forecast, to flag key results unlikely to succeed. */
      forecast?: Forecast;
    }[];
  }[];
  kpis: { id: string; name: string; status: KpiStatus }[];
  risks: {
    id: string;
    title: string;
    status: RiskStatus;
    likelihood: number | null;
    impact: number | null;
    objectiveTitle: string | null;
  }[];
  /** Links of the open issues, so items already raised show as such. */
  openLinks: IssueLink[];
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * What the meeting should look at: objectives off track or at risk, key
 * results with no check-in since Monday or with low or falling confidence,
 * KPIs off target and high open risks. One entry per thing, with every reason
 * it is there, most urgent first.
 */
export function needsAttention(input: AttentionInput, today = new Date()): AttentionItem[] {
  const onList = new Set(input.openLinks.map(linkKey));
  const items: AttentionItem[] = [];
  const push = (item: Omit<AttentionItem, "weight" | "onList">) => {
    if (item.reasons.length === 0) return;
    items.push({
      ...item,
      weight: Math.min(...item.reasons.map((r) => reasonWeight[r.reason])),
      onList: onList.has(linkKey(item.link)),
    });
  };

  for (const o of input.objectives) {
    const tone = o.status.tone;
    if (tone === "off_track" || tone === "at_risk") {
      push({
        link: { kind: "objective", id: o.id },
        title: o.title,
        context: null,
        href: `/objectives/${o.id}`,
        reasons: [
          {
            reason: tone === "off_track" ? "objective_off_track" : "objective_at_risk",
            words: `${checkinToneLabel[tone]}: ${o.status.reasons.join("; ")}`,
          },
        ],
      });
    }
    for (const kr of o.keyResults) {
      const reasons: AttentionItem["reasons"] = [];
      const signal = confidenceSignal([...kr.checkIns].reverse().map((c) => c.confidence));
      if (signal.status === "low") {
        reasons.push({ reason: "low_confidence", words: `Low confidence (${signal.latest}/10)` });
      } else if (signal.status === "falling") {
        reasons.push({
          reason: "falling_confidence",
          words: `Confidence fell by ${plural(-signal.change!, "point")} to ${signal.latest}/10`,
        });
      }
      const chance = lowChanceWords(kr.forecast);
      if (chance) reasons.push({ reason: "low_chance", words: chance });
      if (needsCheckIn(kr.checkIns[0]?.createdAt, today)) {
        reasons.push({
          reason: "no_checkin",
          words: kr.checkIns.length ? "No check-in since Monday" : "Never checked in",
        });
      }
      push({
        link: { kind: "key_result", id: kr.id },
        title: kr.title,
        context: o.title,
        href: `/objectives/${o.id}`,
        reasons,
      });
    }
  }

  for (const k of input.kpis) {
    if (k.status !== "off_target") continue;
    push({
      link: { kind: "kpi", id: k.id },
      title: k.name,
      context: null,
      href: `/kpis/${k.id}`,
      reasons: [{ reason: "kpi_off_target", words: `KPI ${kpiStatusLabel.off_target.toLowerCase()}` }],
    });
  }

  for (const r of input.risks) {
    if (r.status !== "open" || riskLevel(r) !== "high") continue;
    push({
      link: { kind: "risk", id: r.id },
      title: r.title,
      context: r.objectiveTitle,
      href: `/risks/${r.id}`,
      reasons: [{ reason: "high_risk", words: `High risk (${riskScore(r)} of 25)` }],
    });
  }

  return items.sort((a, b) => a.weight - b.weight || b.reasons.length - a.reasons.length);
}

/** A ready-made issue title for an attention item. */
export function issueTitleFor(item: Pick<AttentionItem, "title" | "reasons">): string {
  return `${item.title}: ${item.reasons[0].words.charAt(0).toLowerCase()}${item.reasons[0].words.slice(1)}`.slice(0, 200);
}

/* ---------- Ranking issues ---------- */

type Rankable = { id: string; rank: number; createdAt: Date };

/** By rank, then oldest first. */
export function sortIssues<T extends Rankable>(issues: T[]): T[] {
  return [...issues].sort((a, b) => a.rank - b.rank || a.createdAt.getTime() - b.createdAt.getTime());
}

/**
 * Moves one issue up or down the list and returns every issue's new rank,
 * numbered 0, 1, 2 … so gaps and ties from older data are cleaned up.
 */
export function moveIssue<T extends Rankable>(
  issues: T[],
  id: string,
  direction: "up" | "down" | "top",
): { id: string; rank: number }[] {
  const order = sortIssues(issues).map((i) => i.id);
  const from = order.indexOf(id);
  if (from !== -1) {
    const to = direction === "top" ? 0 : direction === "up" ? Math.max(0, from - 1) : Math.min(order.length - 1, from + 1);
    order.splice(from, 1);
    order.splice(to, 0, id);
  }
  return order.map((issueId, rank) => ({ id: issueId, rank }));
}

/** The rank for a new issue: after every other open one. */
export function nextRank(issues: { rank: number }[]): number {
  return issues.length === 0 ? 0 : Math.max(...issues.map((i) => i.rank)) + 1;
}

/* ---------- Grok's draft of the agenda notes ---------- */

export type MeetingBriefFacts = {
  teamName: string;
  week: string;
  period: string;
  completion: { done: number; total: number } | null;
  objectives: { title: string; progress: number; tone: CheckinTone; reasons: string[] }[];
  kpis: { name: string; status: KpiStatus }[];
  attention: AttentionItem[];
  issues: { title: string }[];
};

const oneLine = (s: string, max = 200) => s.replace(/\s+/g, " ").trim().slice(0, max);

/** The facts for Grok, all worked out by the app. */
export function meetingBriefInput(f: MeetingBriefFacts): string {
  const lines = [
    `Team: ${oneLine(f.teamName, 80)}`,
    `Week: ${f.week}; quarter: ${f.period}`,
    f.completion && f.completion.total > 0
      ? `Last week's commitments: ${f.completion.done} of ${f.completion.total} done`
      : "Last week's commitments: none recorded",
    "",
    "Scoreboard (status from the app, final):",
    ...(f.objectives.length
      ? f.objectives.map(
          (o) =>
            `- Objective "${oneLine(o.title, 160)}": ${formatPercent(o.progress)} progress; ${checkinToneLabel[o.tone]} – ${o.reasons.join("; ")}`,
        )
      : ["- No objectives this quarter"]),
    ...f.kpis.map((k) => `- KPI "${oneLine(k.name, 120)}": ${kpiStatusLabel[k.status]}`),
    "",
    "Needs attention (from the app):",
    ...(f.attention.length
      ? f.attention
          .slice(0, 12)
          .map(
            (a) =>
              `- ${linkKindLabel[a.link.kind]} "${oneLine(a.title, 160)}"${a.context ? ` (under "${oneLine(a.context, 120)}")` : ""}: ${a.reasons.map((r) => r.words).join("; ")}${a.onList ? " [already on the issues list]" : ""}`,
          )
      : ["- Nothing"]),
    "",
    "Open issues, in priority order:",
    ...(f.issues.length ? f.issues.slice(0, 10).map((i, n) => `${n + 1}. ${oneLine(i.title, 160)}`) : ["- None"]),
  ];
  return lines.join("\n");
}

export const meetingBriefSchema = z.object({
  summary: z.string().min(1).max(800),
  questions: z.array(z.string().min(1).max(300)).min(1).max(3),
});
export type MeetingBrief = z.infer<typeof meetingBriefSchema>;

export function parseStoredMeetingBrief(content: string | null): MeetingBrief | null {
  if (!content) return null;
  try {
    const parsed = meetingBriefSchema.safeParse(JSON.parse(content));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/* ---------- Labels ---------- */

export type IssueStatus = "open" | "solved";

export const issueStatusLabel: Record<IssueStatus, string> = { open: "Open", solved: "Solved" };

/**
 * "Only a 12% chance of hitting the target" when a key result's forecast
 * gives it less than LOW_CHANCE of success and time is left; otherwise null.
 * For a stretch goal success is its 70% mark, not the full target.
 */
export function lowChanceWords(forecast: Forecast | undefined): string | null {
  if (forecast?.status !== "ok" || forecast.weeksLeft === 0 || forecast.successChance >= LOW_CHANCE) return null;
  const of =
    forecast.successFraction === 1
      ? "hitting the target"
      : `reaching ${Math.round(forecast.successFraction * 100)}% of the target (success for a stretch goal)`;
  return `Only a ${chancePercent(forecast.successChance)} chance of ${of} at this pace`;
}
