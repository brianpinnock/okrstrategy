import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { checkIn, keyResult, objective } from "@/db/schema";

/**
 * Data access for OKRs. Every function takes the signed-in user's id and
 * only ever returns or changes that user's own records.
 */

export async function listObjectives(userId: string) {
  return db.query.objective.findMany({
    where: eq(objective.ownerId, userId),
    orderBy: [desc(objective.period), desc(objective.createdAt)],
    with: { keyResults: true },
  });
}

export async function getObjective(userId: string, objectiveId: string) {
  return db.query.objective.findFirst({
    where: and(eq(objective.id, objectiveId), eq(objective.ownerId, userId)),
    with: {
      keyResults: {
        orderBy: [keyResult.createdAt],
        with: {
          checkIns: { orderBy: [desc(checkIn.createdAt)], limit: 5 },
        },
      },
    },
  });
}

export type NewKeyResult = {
  title: string;
  startValue: number;
  targetValue: number;
  unit: string | null;
};

/** Creates an objective, with any key results, in one transaction. */
export async function createObjective(
  userId: string,
  data: { title: string; description: string | null; period: string },
  keyResults: NewKeyResult[] = [],
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(objective)
      .values({ ownerId: userId, ...data })
      .returning({ id: objective.id });
    if (keyResults.length > 0) {
      await tx.insert(keyResult).values(
        keyResults.map((kr) => ({ ...kr, objectiveId: row.id, currentValue: kr.startValue })),
      );
    }
    return row.id;
  });
}

export async function deleteObjective(userId: string, objectiveId: string) {
  await db
    .delete(objective)
    .where(and(eq(objective.id, objectiveId), eq(objective.ownerId, userId)));
}

export async function addKeyResult(
  userId: string,
  objectiveId: string,
  data: NewKeyResult,
) {
  const owned = await db.query.objective.findFirst({
    where: and(eq(objective.id, objectiveId), eq(objective.ownerId, userId)),
    columns: { id: true },
  });
  if (!owned) return false;
  await db.insert(keyResult).values({
    objectiveId,
    ...data,
    currentValue: data.startValue,
  });
  return true;
}

/** Records a check-in and moves the key result's current value. Returns the objective id. */
export async function addCheckIn(
  userId: string,
  keyResultId: string,
  data: { value: number; confidence: number; note: string | null },
) {
  const [owned] = await db
    .select({ objectiveId: keyResult.objectiveId })
    .from(keyResult)
    .innerJoin(objective, eq(keyResult.objectiveId, objective.id))
    .where(and(eq(keyResult.id, keyResultId), eq(objective.ownerId, userId)));
  if (!owned) return null;

  await db.transaction(async (tx) => {
    await tx.insert(checkIn).values({ keyResultId, authorId: userId, ...data });
    await tx
      .update(keyResult)
      .set({ currentValue: data.value })
      .where(eq(keyResult.id, keyResultId));
  });
  return owned.objectiveId;
}
