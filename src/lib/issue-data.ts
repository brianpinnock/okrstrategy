import "server-only";
import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { issue, keyResult, kpi, meeting, objective, risk } from "@/db/schema";
import { type IssueLink, type IssueStatus, linkColumns, moveIssue, nextRank } from "@/lib/meeting";
import type { Scope } from "@/lib/scope";
import { memberOfWorkspace, teamInWorkspace } from "@/lib/team-data";
import { isoWeek } from "@/lib/week";

/**
 * Data access for the issues list. Every function takes a Scope and only ever
 * reads or changes records in that workspace.
 */

const ownedIssue = (s: Scope, id: string) => and(eq(issue.id, id), eq(issue.workspaceId, s.workspaceId));
const onTeam = (teamId: string | null) => (teamId ? eq(issue.teamId, teamId) : isNull(issue.teamId));

const issueWith = {
  objective: { columns: { id: true, title: true } },
  keyResult: { columns: { id: true, title: true, objectiveId: true } },
  kpi: { columns: { id: true, name: true } },
  risk: { columns: { id: true, title: true } },
  raisedBy: { columns: { id: true, name: true } },
  owner: { columns: { id: true, name: true } },
  team: { columns: { id: true, name: true } },
  meeting: { columns: { id: true, week: true } },
} as const;

/** One team's issues (or the whole workspace's, for null). Open ones by rank; solved ones newest first. */
export async function listIssues(s: Scope, teamId: string | null, status: IssueStatus) {
  return db.query.issue.findMany({
    where: and(eq(issue.workspaceId, s.workspaceId), onTeam(teamId), eq(issue.status, status)),
    orderBy: status === "open" ? [asc(issue.rank), asc(issue.createdAt)] : [desc(issue.solvedAt)],
    with: issueWith,
  });
}

export type IssueRow = Awaited<ReturnType<typeof listIssues>>[number];

export async function getIssue(s: Scope, id: string) {
  return db.query.issue.findFirst({ where: ownedIssue(s, id), with: issueWith });
}

/** True when the thing the link points at is in this workspace. */
async function linkInWorkspace(s: Scope, link: IssueLink | null) {
  if (!link) return true;
  const w = s.workspaceId;
  switch (link.kind) {
    case "objective":
      return Boolean(
        await db.query.objective.findFirst({
          where: and(eq(objective.id, link.id), eq(objective.workspaceId, w)),
          columns: { id: true },
        }),
      );
    case "key_result": {
      const [row] = await db
        .select({ id: keyResult.id })
        .from(keyResult)
        .innerJoin(objective, eq(keyResult.objectiveId, objective.id))
        .where(and(eq(keyResult.id, link.id), eq(objective.workspaceId, w)));
      return Boolean(row);
    }
    case "kpi":
      return Boolean(
        await db.query.kpi.findFirst({ where: and(eq(kpi.id, link.id), eq(kpi.workspaceId, w)), columns: { id: true } }),
      );
    case "risk":
      return Boolean(
        await db.query.risk.findFirst({ where: and(eq(risk.id, link.id), eq(risk.workspaceId, w)), columns: { id: true } }),
      );
  }
}

export type IssueInput = {
  title: string;
  detail: string | null;
  teamId: string | null;
  ownerId: string | null;
  link: IssueLink | null;
};

async function validIssue(s: Scope, data: IssueInput) {
  if (!(await teamInWorkspace(s.workspaceId, data.teamId))) return false;
  if (data.ownerId && !(await memberOfWorkspace(s.workspaceId, data.ownerId))) return false;
  return linkInWorkspace(s, data.link);
}

async function openOnTeam(s: Scope, teamId: string | null) {
  return db.query.issue.findMany({
    where: and(eq(issue.workspaceId, s.workspaceId), onTeam(teamId), eq(issue.status, "open")),
    columns: { id: true, rank: true, createdAt: true },
  });
}

/** Adds an issue at the bottom of its team's list. Returns its id, or null when the input doesn't belong here. */
export async function createIssue(s: Scope, data: IssueInput): Promise<string | null> {
  if (!(await validIssue(s, data))) return null;
  const rank = nextRank(await openOnTeam(s, data.teamId));
  const { link, ...rest } = data;
  const [row] = await db
    .insert(issue)
    .values({ ...rest, ...linkColumns(link), workspaceId: s.workspaceId, raisedById: s.userId, rank })
    .returning({ id: issue.id });
  return row.id;
}

/** An open issue on this team's list about the same thing, if any. */
export async function openIssueFor(s: Scope, teamId: string | null, link: IssueLink) {
  const cols = linkColumns(link);
  return db.query.issue.findFirst({
    where: and(
      eq(issue.workspaceId, s.workspaceId),
      onTeam(teamId),
      eq(issue.status, "open"),
      cols.objectiveId ? eq(issue.objectiveId, cols.objectiveId) : isNull(issue.objectiveId),
      cols.keyResultId ? eq(issue.keyResultId, cols.keyResultId) : isNull(issue.keyResultId),
      cols.kpiId ? eq(issue.kpiId, cols.kpiId) : isNull(issue.kpiId),
      cols.riskId ? eq(issue.riskId, cols.riskId) : isNull(issue.riskId),
    ),
    columns: { id: true },
  });
}

export async function updateIssue(s: Scope, id: string, data: IssueInput): Promise<boolean> {
  const current = await db.query.issue.findFirst({ where: ownedIssue(s, id), columns: { teamId: true, status: true } });
  if (!current || !(await validIssue(s, data))) return false;
  const { link, ...rest } = data;
  const moved = current.status === "open" && current.teamId !== data.teamId;
  await db
    .update(issue)
    .set({
      ...rest,
      ...linkColumns(link),
      // Moving to another team's list puts it at the bottom there.
      ...(moved ? { rank: nextRank(await openOnTeam(s, data.teamId)) } : {}),
    })
    .where(ownedIssue(s, id));
  return true;
}

/**
 * Marks an issue solved with what was decided. If its team has held this
 * week's meeting, the issue is recorded as solved in it.
 */
export async function solveIssue(s: Scope, id: string, resolution: string): Promise<boolean> {
  const row = await db.query.issue.findFirst({ where: ownedIssue(s, id), columns: { teamId: true, status: true } });
  if (!row || row.status !== "open") return false;
  const held = await db.query.meeting.findFirst({
    where: and(
      eq(meeting.workspaceId, s.workspaceId),
      row.teamId ? eq(meeting.teamId, row.teamId) : isNull(meeting.teamId),
      eq(meeting.week, isoWeek()),
      isNotNull(meeting.heldAt),
    ),
    columns: { id: true },
  });
  await db
    .update(issue)
    .set({ status: "solved", resolution, solvedAt: new Date(), meetingId: held?.id ?? null })
    .where(ownedIssue(s, id));
  return true;
}

/** Puts a solved issue back at the bottom of the open list. */
export async function reopenIssue(s: Scope, id: string) {
  const row = await db.query.issue.findFirst({ where: ownedIssue(s, id), columns: { teamId: true, status: true } });
  if (!row || row.status !== "solved") return;
  const rank = nextRank(await openOnTeam(s, row.teamId));
  await db
    .update(issue)
    .set({ status: "open", resolution: null, solvedAt: null, meetingId: null, rank })
    .where(ownedIssue(s, id));
}

export async function deleteIssue(s: Scope, id: string) {
  await db.delete(issue).where(ownedIssue(s, id));
}

/** Moves an open issue up, down or to the top of its team's list. */
export async function rankIssue(s: Scope, id: string, direction: "up" | "down" | "top") {
  const row = await db.query.issue.findFirst({ where: ownedIssue(s, id), columns: { teamId: true, status: true } });
  if (!row || row.status !== "open") return;
  const ranks = moveIssue(await openOnTeam(s, row.teamId), id, direction);
  await db.transaction(async (tx) => {
    for (const r of ranks) {
      await tx.update(issue).set({ rank: r.rank }).where(ownedIssue(s, r.id));
    }
  });
}

/** Everything an issue can be about, for the "About" list: active objectives and their key results, KPIs and open risks. */
export async function linkOptions(s: Scope) {
  const [objectives, kpis, risks] = await Promise.all([
    db.query.objective.findMany({
      where: and(eq(objective.workspaceId, s.workspaceId), eq(objective.status, "active")),
      orderBy: [asc(objective.level), asc(objective.createdAt)],
      columns: { id: true, title: true, period: true },
      with: { keyResults: { columns: { id: true, title: true }, orderBy: [asc(keyResult.createdAt)] } },
    }),
    db.query.kpi.findMany({
      where: and(eq(kpi.workspaceId, s.workspaceId), isNull(kpi.archivedAt)),
      orderBy: [asc(kpi.position), asc(kpi.createdAt)],
      columns: { id: true, name: true },
    }),
    db.query.risk.findMany({
      where: and(eq(risk.workspaceId, s.workspaceId), eq(risk.status, "open")),
      orderBy: [asc(risk.createdAt)],
      columns: { id: true, title: true },
    }),
  ]);
  return [
    ...objectives.map((o) => ({ key: `objective:${o.id}`, label: `${o.title} (${o.period})`, group: "Objectives" })),
    ...objectives.flatMap((o) =>
      o.keyResults.map((kr) => ({ key: `key_result:${kr.id}`, label: `${kr.title} · ${o.title}`, group: "Key results" })),
    ),
    ...kpis.map((k) => ({ key: `kpi:${k.id}`, label: k.name, group: "KPIs" })),
    ...risks.map((r) => ({ key: `risk:${r.id}`, label: r.title, group: "Risks" })),
  ];
}
