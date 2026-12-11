import "server-only";
import { and, asc, count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import type { Scope } from "@/lib/scope";
import { action, checkIn, keyResult, objective, weekReview } from "@/db/schema";
import { memberOfWorkspace } from "@/lib/team-data";
import { ACTION_LIMIT, shiftWeek } from "@/lib/week";

/**
 * Weekly actions and reviews, personal to each member of a workspace. Every
 * function takes a Scope and only reads or changes that person's records in
 * that workspace.
 */

/** This person's actions in this workspace. */
const mine = (s: Scope) => and(eq(action.workspaceId, s.workspaceId), eq(action.ownerId, s.userId));

export async function getWeek(s: Scope, week: string) {
  const [actions, review] = await Promise.all([
    db.query.action.findMany({
      where: and(mine(s), eq(action.week, week)),
      orderBy: [asc(action.done), asc(action.position), asc(action.createdAt)],
      with: {
        keyResult: {
          columns: { id: true, title: true },
          with: { objective: { columns: { id: true, title: true } } },
        },
      },
    }),
    db.query.weekReview.findFirst({
      where: and(
        eq(weekReview.workspaceId, s.workspaceId),
        eq(weekReview.ownerId, s.userId),
        eq(weekReview.week, week),
      ),
    }),
  ]);
  return { actions, review: review ?? null };
}

/** Key results of active objectives, with their latest check-in, for linking actions and nudging check-ins. */
export async function activeKeyResults(s: Scope) {
  const rows = await db
    .select({
      id: keyResult.id,
      title: keyResult.title,
      objectiveId: objective.id,
      objectiveTitle: objective.title,
      level: objective.level,
    })
    .from(keyResult)
    .innerJoin(objective, eq(keyResult.objectiveId, objective.id))
    .where(and(eq(objective.workspaceId, s.workspaceId), eq(objective.status, "active")))
    .orderBy(asc(objective.level), asc(objective.createdAt), asc(keyResult.createdAt));

  const latest = await Promise.all(
    rows.map((kr) =>
      db.query.checkIn.findFirst({
        where: eq(checkIn.keyResultId, kr.id),
        columns: { createdAt: true, confidence: true },
        orderBy: [desc(checkIn.createdAt)],
      }),
    ),
  );
  return rows.map((kr, i) => ({ ...kr, lastCheckIn: latest[i] ?? null }));
}

async function openCount(s: Scope, week: string) {
  const [row] = await db
    .select({ n: count() })
    .from(action)
    .where(and(mine(s), eq(action.week, week), eq(action.done, false)));
  return row?.n ?? 0;
}

async function ownsKeyResult(s: Scope, keyResultId: string) {
  const [row] = await db
    .select({ id: keyResult.id })
    .from(keyResult)
    .innerJoin(objective, eq(keyResult.objectiveId, objective.id))
    .where(and(eq(keyResult.id, keyResultId), eq(objective.workspaceId, s.workspaceId)));
  return Boolean(row);
}

export type AddActionResult = "added" | "limit" | "bad-key-result";

export async function addAction(
  s: Scope,
  data: { week: string; text: string; keyResultId: string | null },
): Promise<AddActionResult> {
  if (data.keyResultId && !(await ownsKeyResult(s, data.keyResultId))) return "bad-key-result";
  const open = await openCount(s, data.week);
  if (open >= ACTION_LIMIT) return "limit";
  await db.insert(action).values({ ownerId: s.userId, workspaceId: s.workspaceId, ...data, position: open });
  return "added";
}

/**
 * Adds an action to another member's week, as in a team meeting where
 * commitments are written down for everyone. Same rules as their own.
 */
export async function addActionFor(
  s: Scope,
  ownerId: string,
  data: { week: string; text: string; keyResultId: string | null },
): Promise<AddActionResult | "bad-owner"> {
  if (!(await memberOfWorkspace(s.workspaceId, ownerId))) return "bad-owner";
  return addAction({ userId: ownerId, workspaceId: s.workspaceId }, data);
}

const ownedAction = (s: Scope, id: string) => and(eq(action.id, id), mine(s));

export async function toggleAction(s: Scope, id: string) {
  const row = await db.query.action.findFirst({ where: ownedAction(s, id), columns: { done: true } });
  if (!row) return;
  await db
    .update(action)
    .set({ done: !row.done, doneAt: row.done ? null : new Date() })
    .where(ownedAction(s, id));
}

/** Moves an unfinished action on to the next week, if that week has room. */
export async function carryOver(s: Scope, id: string): Promise<"moved" | "limit" | "not-found"> {
  const row = await db.query.action.findFirst({
    where: ownedAction(s, id),
    columns: { week: true, done: true, carriedOver: true },
  });
  if (!row || row.done) return "not-found";
  const next = shiftWeek(row.week, 1);
  if ((await openCount(s, next)) >= ACTION_LIMIT) return "limit";
  await db
    .update(action)
    .set({ week: next, carriedOver: row.carriedOver + 1 })
    .where(ownedAction(s, id));
  return "moved";
}

export async function deleteAction(s: Scope, id: string) {
  await db.delete(action).where(ownedAction(s, id));
}

export async function saveWeekReview(
  s: Scope,
  week: string,
  data: { wins: string | null; learned: string | null },
) {
  await db
    .insert(weekReview)
    .values({ ownerId: s.userId, workspaceId: s.workspaceId, week, ...data })
    .onConflictDoUpdate({
      target: [weekReview.workspaceId, weekReview.ownerId, weekReview.week],
      set: { ...data, updatedAt: new Date() },
    });
}

/** Done and total actions in a week, for the dashboard. */
export async function weekProgress(s: Scope, week: string) {
  const rows = await db
    .select({ done: action.done, n: count() })
    .from(action)
    .where(and(mine(s), eq(action.week, week)))
    .groupBy(action.done);
  const done = rows.find((r) => r.done)?.n ?? 0;
  const open = rows.find((r) => !r.done)?.n ?? 0;
  return { done, total: done + open };
}
