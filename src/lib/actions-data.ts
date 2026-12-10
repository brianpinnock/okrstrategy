import "server-only";
import { and, asc, count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { action, checkIn, keyResult, objective, weekReview } from "@/db/schema";
import { ACTION_LIMIT, shiftWeek } from "@/lib/week";

/**
 * Weekly actions and reviews. Every function takes the signed-in user's id
 * and only ever reads or changes that user's own records.
 */

export async function getWeek(userId: string, week: string) {
  const [actions, review] = await Promise.all([
    db.query.action.findMany({
      where: and(eq(action.ownerId, userId), eq(action.week, week)),
      orderBy: [asc(action.done), asc(action.position), asc(action.createdAt)],
      with: {
        keyResult: {
          columns: { id: true, title: true },
          with: { objective: { columns: { id: true, title: true } } },
        },
      },
    }),
    db.query.weekReview.findFirst({
      where: and(eq(weekReview.ownerId, userId), eq(weekReview.week, week)),
    }),
  ]);
  return { actions, review: review ?? null };
}

/** Key results of active objectives, with their latest check-in, for linking actions and nudging check-ins. */
export async function activeKeyResults(userId: string) {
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
    .where(and(eq(objective.ownerId, userId), eq(objective.status, "active")))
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

async function openCount(userId: string, week: string) {
  const [row] = await db
    .select({ n: count() })
    .from(action)
    .where(and(eq(action.ownerId, userId), eq(action.week, week), eq(action.done, false)));
  return row?.n ?? 0;
}

async function ownsKeyResult(userId: string, keyResultId: string) {
  const [row] = await db
    .select({ id: keyResult.id })
    .from(keyResult)
    .innerJoin(objective, eq(keyResult.objectiveId, objective.id))
    .where(and(eq(keyResult.id, keyResultId), eq(objective.ownerId, userId)));
  return Boolean(row);
}

export type AddActionResult = "added" | "limit" | "bad-key-result";

export async function addAction(
  userId: string,
  data: { week: string; text: string; keyResultId: string | null },
): Promise<AddActionResult> {
  if (data.keyResultId && !(await ownsKeyResult(userId, data.keyResultId))) return "bad-key-result";
  const open = await openCount(userId, data.week);
  if (open >= ACTION_LIMIT) return "limit";
  await db.insert(action).values({ ownerId: userId, ...data, position: open });
  return "added";
}

const ownedAction = (userId: string, id: string) => and(eq(action.id, id), eq(action.ownerId, userId));

export async function toggleAction(userId: string, id: string) {
  const row = await db.query.action.findFirst({ where: ownedAction(userId, id), columns: { done: true } });
  if (!row) return;
  await db
    .update(action)
    .set({ done: !row.done, doneAt: row.done ? null : new Date() })
    .where(ownedAction(userId, id));
}

/** Moves an unfinished action on to the next week, if that week has room. */
export async function carryOver(userId: string, id: string): Promise<"moved" | "limit" | "not-found"> {
  const row = await db.query.action.findFirst({
    where: ownedAction(userId, id),
    columns: { week: true, done: true, carriedOver: true },
  });
  if (!row || row.done) return "not-found";
  const next = shiftWeek(row.week, 1);
  if ((await openCount(userId, next)) >= ACTION_LIMIT) return "limit";
  await db
    .update(action)
    .set({ week: next, carriedOver: row.carriedOver + 1 })
    .where(ownedAction(userId, id));
  return "moved";
}

export async function deleteAction(userId: string, id: string) {
  await db.delete(action).where(ownedAction(userId, id));
}

export async function saveWeekReview(
  userId: string,
  week: string,
  data: { wins: string | null; learned: string | null },
) {
  await db
    .insert(weekReview)
    .values({ ownerId: userId, week, ...data })
    .onConflictDoUpdate({
      target: [weekReview.ownerId, weekReview.week],
      set: { ...data, updatedAt: new Date() },
    });
}

/** Done and total actions in a week, for the dashboard. */
export async function weekProgress(userId: string, week: string) {
  const rows = await db
    .select({ done: action.done, n: count() })
    .from(action)
    .where(and(eq(action.ownerId, userId), eq(action.week, week)))
    .groupBy(action.done);
  const done = rows.find((r) => r.done)?.n ?? 0;
  const open = rows.find((r) => !r.done)?.n ?? 0;
  return { done, total: done + open };
}
