import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { action, checkIn, issue, keyResult, kpi, kpiReading, meeting, member, objective, risk, teamMember, user } from "@/db/schema";
import { expectedProgress, objectiveStatus, quarterElapsed } from "@/lib/checkin-brief";
import { forecastKeyResult } from "@/lib/forecast";
import { byStatus, summarise } from "@/lib/kpi-view";
import { issueLink, needsAttention } from "@/lib/meeting";
import { objectiveProgress } from "@/lib/progress";
import type { Scope } from "@/lib/scope";
import { listIssues } from "@/lib/issue-data";
import { shiftWeek } from "@/lib/week";

/**
 * Data for the weekly team meeting. teamId null means the whole workspace:
 * goals, KPIs, risks and issues with no team, and every member.
 */

const sameTeam = (column: AnyPgColumn, teamId: string | null) =>
  teamId ? eq(column, teamId) : isNull(column);

/** The people in the meeting: the team's members, or everyone in the workspace. */
export async function meetingPeople(s: Scope, teamId: string | null) {
  if (teamId) {
    return db
      .select({ id: user.id, name: user.name })
      .from(teamMember)
      .innerJoin(user, eq(teamMember.userId, user.id))
      .where(eq(teamMember.teamId, teamId))
      .orderBy(asc(user.name));
  }
  return db
    .select({ id: user.id, name: user.name })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(eq(member.workspaceId, s.workspaceId))
    .orderBy(asc(user.name));
}

async function actionsFor(s: Scope, ownerIds: string[], week: string) {
  if (ownerIds.length === 0) return [];
  return db.query.action.findMany({
    where: and(eq(action.workspaceId, s.workspaceId), eq(action.week, week), inArray(action.ownerId, ownerIds)),
    orderBy: [asc(action.done), asc(action.position), asc(action.createdAt)],
    columns: { id: true, ownerId: true, text: true, done: true, carriedOver: true },
    with: { keyResult: { columns: { title: true } } },
  });
}

/** This quarter's active objectives for the team, with key results and recent check-ins. */
async function scoreboardObjectives(s: Scope, teamId: string | null, period: string) {
  return db.query.objective.findMany({
    where: and(
      eq(objective.workspaceId, s.workspaceId),
      eq(objective.status, "active"),
      eq(objective.level, "quarterly"),
      eq(objective.period, period),
      sameTeam(objective.teamId, teamId),
    ),
    orderBy: [desc(objective.isTopPriority), asc(objective.createdAt)],
    columns: { id: true, title: true, kind: true, isTopPriority: true },
    with: {
      owner: { columns: { name: true } },
      keyResults: {
        orderBy: [asc(keyResult.createdAt)],
        columns: { id: true, title: true, startValue: true, targetValue: true, currentValue: true, unit: true },
        with: {
          checkIns: {
            columns: { value: true, confidence: true, note: true, createdAt: true },
            orderBy: [desc(checkIn.createdAt)],
            limit: 8,
          },
        },
      },
    },
  });
}

async function teamKpis(s: Scope, teamId: string | null) {
  return db.query.kpi.findMany({
    where: and(eq(kpi.workspaceId, s.workspaceId), isNull(kpi.archivedAt), sameTeam(kpi.teamId, teamId)),
    orderBy: [desc(kpi.isEngine), asc(kpi.position), asc(kpi.createdAt)],
    columns: { id: true, name: true, unit: true, direction: true, target: true, threshold: true, frequency: true },
    with: {
      readings: {
        columns: { readOn: true, value: true },
        orderBy: [desc(kpiReading.readOn), desc(kpiReading.createdAt)],
        limit: 12,
      },
      owner: { columns: { name: true } },
    },
  });
}

/** Open risks on the team's objectives; for the whole workspace, risks to the strategy and to goals with no team. */
async function teamRisks(s: Scope, teamId: string | null) {
  const rows = await db.query.risk.findMany({
    where: and(eq(risk.workspaceId, s.workspaceId), eq(risk.status, "open")),
    columns: { id: true, title: true, status: true, likelihood: true, impact: true, createdAt: true },
    with: { objective: { columns: { title: true, teamId: true } } },
  });
  return rows.filter((r) => (teamId ? r.objective?.teamId === teamId : !r.objective || r.objective.teamId === null));
}

export async function findMeeting(s: Scope, teamId: string | null, week: string) {
  return db.query.meeting.findFirst({
    where: and(eq(meeting.workspaceId, s.workspaceId), sameTeam(meeting.teamId, teamId), eq(meeting.week, week)),
  });
}

/** Everything the agenda shows, worked out by the app. */
export async function agenda(s: Scope, teamId: string | null, week: string, period: string, today = new Date()) {
  const people = await meetingPeople(s, teamId);
  const ids = people.map((p) => p.id);
  const [lastWeek, thisWeek, objectives, kpiRows, risks, openIssues, record] = await Promise.all([
    actionsFor(s, ids, shiftWeek(week, -1)),
    actionsFor(s, ids, week),
    scoreboardObjectives(s, teamId, period),
    teamKpis(s, teamId),
    teamRisks(s, teamId),
    listIssues(s, teamId, "open"),
    findMeeting(s, teamId, week),
  ]);

  const elapsed = quarterElapsed(period, today);
  const scoreboard = objectives.map((o) => ({
    ...o,
    progress: objectiveProgress(o.keyResults),
    status: objectiveStatus(o, elapsed, today),
  }));
  const kpis = kpiRows.map((k) => ({ ...k, summary: summarise(k, today) })).sort(byStatus);
  const attention = needsAttention(
    {
      objectives: scoreboard.map((o) => ({
        id: o.id,
        title: o.title,
        status: o.status,
        keyResults: o.keyResults.map((kr) => ({
          id: kr.id,
          title: kr.title,
          checkIns: kr.checkIns,
          forecast: forecastKeyResult({
            startValue: kr.startValue,
            targetValue: kr.targetValue,
            unit: kr.unit,
            checkIns: kr.checkIns,
            period,
            successFraction: expectedProgress(o.kind, 1),
          }),
        })),
      })),
      kpis: kpis.map((k) => ({ id: k.id, name: k.name, status: k.summary.status })),
      risks: risks.map((r) => ({ ...r, objectiveTitle: r.objective?.title ?? null })),
      openLinks: openIssues.map(issueLink).filter((l) => l !== null),
    },
    today,
  );

  return { people, lastWeek, thisWeek, scoreboard, kpis, attention, openIssues, meeting: record ?? null };
}

/** The meeting for this team and week, created if it isn't there yet. */
async function ensureMeeting(s: Scope, teamId: string | null, week: string) {
  const existing = await findMeeting(s, teamId, week);
  if (existing) return existing;
  await db
    .insert(meeting)
    .values({ workspaceId: s.workspaceId, teamId, week, createdById: s.userId })
    .onConflictDoNothing();
  return (await findMeeting(s, teamId, week))!;
}

/** Marks this week's meeting as held, now. Starting it again keeps the first time. */
export async function startMeeting(s: Scope, teamId: string | null, week: string) {
  const m = await ensureMeeting(s, teamId, week);
  if (!m.heldAt) await db.update(meeting).set({ heldAt: new Date() }).where(eq(meeting.id, m.id));
}

export async function saveMeetingNotes(
  s: Scope,
  teamId: string | null,
  week: string,
  data: { attendees: string | null; notes: string | null },
) {
  const m = await ensureMeeting(s, teamId, week);
  await db.update(meeting).set(data).where(eq(meeting.id, m.id));
}

export async function saveMeetingBrief(s: Scope, teamId: string | null, week: string, brief: string) {
  const m = await ensureMeeting(s, teamId, week);
  await db.update(meeting).set({ brief, briefAt: new Date() }).where(eq(meeting.id, m.id));
}

/** Meetings this team has held, newest first, with the issues solved in each. */
export async function pastMeetings(s: Scope, teamId: string | null, limit = 8) {
  return db.query.meeting.findMany({
    where: and(eq(meeting.workspaceId, s.workspaceId), sameTeam(meeting.teamId, teamId), isNotNull(meeting.heldAt)),
    orderBy: [desc(meeting.week)],
    limit,
    columns: { id: true, week: true, heldAt: true, attendees: true, notes: true },
    with: {
      solved: {
        where: eq(issue.status, "solved"),
        columns: { id: true, title: true, resolution: true },
        orderBy: [asc(issue.solvedAt)],
      },
    },
  });
}
