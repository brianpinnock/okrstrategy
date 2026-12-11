import "server-only";
import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { action, kpi, member, objective, team, teamMember, user, checkinBrief } from "@/db/schema";
import type { Scope } from "@/lib/scope";

/**
 * Teams inside a workspace. Every function is scoped to one workspace and
 * checks that the teams and people it is given belong to it.
 */

export async function listTeams(workspaceId: string) {
  return db.query.team.findMany({
    where: eq(team.workspaceId, workspaceId),
    orderBy: [asc(team.name)],
    with: {
      members: {
        columns: { id: true, isLead: true },
        with: { user: { columns: { id: true, name: true } } },
      },
    },
  });
}

export async function teamOptions(workspaceId: string) {
  return db.query.team.findMany({
    where: eq(team.workspaceId, workspaceId),
    columns: { id: true, name: true },
    orderBy: [asc(team.name)],
  });
}

/** The teams one person is in, in this workspace. */
export async function myTeamIds(s: Scope) {
  const rows = await db
    .select({ id: team.id })
    .from(teamMember)
    .innerJoin(team, eq(teamMember.teamId, team.id))
    .where(and(eq(team.workspaceId, s.workspaceId), eq(teamMember.userId, s.userId)))
    .orderBy(asc(team.name));
  return rows.map((r) => r.id);
}

export async function teamInWorkspace(workspaceId: string, teamId: string | null) {
  if (!teamId) return true;
  const row = await db.query.team.findFirst({
    where: and(eq(team.id, teamId), eq(team.workspaceId, workspaceId)),
    columns: { id: true },
  });
  return Boolean(row);
}

export async function memberOfWorkspace(workspaceId: string, userId: string) {
  const row = await db.query.member.findFirst({
    where: and(eq(member.workspaceId, workspaceId), eq(member.userId, userId)),
    columns: { id: true },
  });
  return Boolean(row);
}

export async function isLead(s: Scope, teamId: string) {
  const [row] = await db
    .select({ isLead: teamMember.isLead })
    .from(teamMember)
    .innerJoin(team, eq(teamMember.teamId, team.id))
    .where(and(eq(team.id, teamId), eq(team.workspaceId, s.workspaceId), eq(teamMember.userId, s.userId)));
  return row?.isLead ?? false;
}

export async function createTeam(workspaceId: string, data: { name: string; purpose: string | null }) {
  const [row] = await db.insert(team).values({ workspaceId, ...data }).returning({ id: team.id });
  return row.id;
}

export async function updateTeam(workspaceId: string, teamId: string, data: { name: string; purpose: string | null }) {
  await db.update(team).set(data).where(and(eq(team.id, teamId), eq(team.workspaceId, workspaceId)));
}

/** Deletes a team. Its goals and KPIs stay, and move to the whole workspace. */
export async function deleteTeam(workspaceId: string, teamId: string) {
  await db.delete(team).where(and(eq(team.id, teamId), eq(team.workspaceId, workspaceId)));
  // The team's goals move to the whole workspace; its check-in briefs no longer apply.
  await db
    .delete(checkinBrief)
    .where(and(eq(checkinBrief.workspaceId, workspaceId), eq(checkinBrief.scopeKey, teamId)));
}

export async function addTeamMember(workspaceId: string, teamId: string, userId: string) {
  if (!(await teamInWorkspace(workspaceId, teamId)) || !(await memberOfWorkspace(workspaceId, userId))) {
    return false;
  }
  await db.insert(teamMember).values({ teamId, userId }).onConflictDoNothing();
  return true;
}

const inTeam = (workspaceId: string, teamMemberId: string) =>
  and(
    eq(teamMember.id, teamMemberId),
    inArray(
      teamMember.teamId,
      db.select({ id: team.id }).from(team).where(eq(team.workspaceId, workspaceId)),
    ),
  );

export async function getTeamMember(workspaceId: string, teamMemberId: string) {
  return db.query.teamMember.findFirst({
    where: inTeam(workspaceId, teamMemberId),
    columns: { id: true, teamId: true, userId: true, isLead: true },
  });
}

export async function removeTeamMember(workspaceId: string, teamMemberId: string) {
  await db.delete(teamMember).where(inTeam(workspaceId, teamMemberId));
}

export async function setLead(workspaceId: string, teamMemberId: string, lead: boolean) {
  await db.update(teamMember).set({ isLead: lead }).where(inTeam(workspaceId, teamMemberId));
}

/**
 * What each person is carrying: active quarterly objectives they own in a
 * quarter, KPIs they own, and their open actions this week.
 */
export async function workload(workspaceId: string, period: string, week: string) {
  const [people, objectives, kpis, actions, memberships] = await Promise.all([
    db
      .select({ id: user.id, name: user.name, role: member.role })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .where(eq(member.workspaceId, workspaceId))
      .orderBy(asc(user.name)),
    db.query.objective.findMany({
      where: and(
        eq(objective.workspaceId, workspaceId),
        eq(objective.status, "active"),
        eq(objective.level, "quarterly"),
        eq(objective.period, period),
      ),
      columns: { id: true, title: true, ownerId: true, isTopPriority: true },
      with: { team: { columns: { name: true } } },
    }),
    db
      .select({ ownerId: kpi.ownerId, n: count() })
      .from(kpi)
      .where(and(eq(kpi.workspaceId, workspaceId), isNull(kpi.archivedAt)))
      .groupBy(kpi.ownerId),
    db
      .select({ ownerId: action.ownerId, n: count() })
      .from(action)
      .where(and(eq(action.workspaceId, workspaceId), eq(action.week, week), eq(action.done, false)))
      .groupBy(action.ownerId),
    db
      .select({ userId: teamMember.userId, name: team.name })
      .from(teamMember)
      .innerJoin(team, eq(teamMember.teamId, team.id))
      .where(eq(team.workspaceId, workspaceId))
      .orderBy(asc(team.name)),
  ]);
  return people.map((p) => ({
    ...p,
    teams: memberships.filter((m) => m.userId === p.id).map((m) => m.name),
    objectives: objectives.filter((o) => o.ownerId === p.id),
    kpis: kpis.find((k) => k.ownerId === p.id)?.n ?? 0,
    openActions: actions.find((a) => a.ownerId === p.id)?.n ?? 0,
  }));
}
