import "server-only";
import { and, count, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { checkIn, focusOverride, keyResult, objective } from "@/db/schema";
import { KEY_RESULT_LIMIT, OBJECTIVE_LIMIT, activationCheck, candidateScore } from "@/lib/focus";

/**
 * Data access for OKRs. Every function takes the signed-in user's id and
 * only ever returns or changes that user's own records.
 */

type Status = (typeof objective.$inferSelect)["status"];

const owned = (userId: string, objectiveId: string) =>
  and(eq(objective.id, objectiveId), eq(objective.ownerId, userId));

export async function listObjectives(userId: string, status: Status = "active") {
  return db.query.objective.findMany({
    where: and(eq(objective.ownerId, userId), eq(objective.status, status)),
    orderBy: [desc(objective.period), desc(objective.isTopPriority), desc(objective.createdAt)],
    with: { keyResults: true },
  });
}

/** How many goals sit in each part of the lifecycle. */
export async function countByStatus(userId: string) {
  const rows = await db
    .select({ status: objective.status, n: count() })
    .from(objective)
    .where(eq(objective.ownerId, userId))
    .groupBy(objective.status);
  const counts: Record<Status, number> = { candidate: 0, active: 0, parked: 0, closed: 0 };
  for (const row of rows) counts[row.status] = row.n;
  return counts;
}

export async function getObjective(userId: string, objectiveId: string) {
  return db.query.objective.findFirst({
    where: owned(userId, objectiveId),
    with: {
      keyResults: {
        orderBy: [keyResult.createdAt],
        with: {
          checkIns: { orderBy: [desc(checkIn.createdAt)], limit: 5 },
        },
      },
      overrides: { orderBy: [focusOverride.createdAt] },
    },
  });
}

/** Active objectives in one quarter, for the limit and the "What does this replace?" question. */
export async function activeInPeriod(userId: string, period: string, exceptId?: string) {
  return db.query.objective.findMany({
    where: and(
      eq(objective.ownerId, userId),
      eq(objective.status, "active"),
      eq(objective.period, period),
      exceptId ? ne(objective.id, exceptId) : undefined,
    ),
    columns: { id: true, title: true, isTopPriority: true },
    orderBy: [objective.createdAt],
  });
}

export type NewKeyResult = {
  title: string;
  startValue: number;
  targetValue: number;
  unit: string | null;
};

/**
 * Adds a goal as a scored candidate, with any key results, in one transaction.
 * Nothing becomes an active objective without first being a candidate.
 */
export async function createCandidate(
  userId: string,
  data: {
    title: string;
    description: string | null;
    period: string;
    impact: number;
    confidence: number;
    effort: number;
  },
  keyResults: NewKeyResult[] = [],
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(objective)
      .values({ ownerId: userId, status: "candidate", ...data })
      .returning({ id: objective.id });
    if (keyResults.length > 0) {
      await tx.insert(keyResult).values(
        keyResults.map((kr) => ({ ...kr, objectiveId: row.id, currentValue: kr.startValue })),
      );
    }
    return row.id;
  });
}

/** Puts something straight on the "Not doing" list. */
export async function createNotDoing(
  userId: string,
  data: { title: string; reason: string; period: string },
) {
  await db.insert(objective).values({
    ownerId: userId,
    title: data.title,
    period: data.period,
    status: "parked",
    parkedReason: data.reason,
    parkedAt: new Date(),
  });
}

export async function updateScores(
  userId: string,
  objectiveId: string,
  scores: { impact: number; confidence: number; effort: number },
) {
  await db.update(objective).set(scores).where(owned(userId, objectiveId));
}

export type ActivationInput = {
  period: string;
  /** Id of the active objective this one replaces, "none" to add it on top, or null if not asked. */
  replaces: string | null;
  addedReason: string | null;
  overrideReason: string | null;
};

export type ActivationResult =
  | { ok: true }
  | {
      ok: false;
      error?: string;
      /** The questions the person still has to answer. */
      askWhatItReplaces?: { id: string; title: string }[];
      askOverride?: { count: number; limit: number };
    };

/**
 * Turns a candidate into an active objective, enforcing the focus rules:
 * mid-quarter it must say what it replaces (or why it is added on top), and
 * going over the objective limit needs a recorded reason.
 */
export async function activateCandidate(
  userId: string,
  objectiveId: string,
  input: ActivationInput,
): Promise<ActivationResult> {
  const candidate = await db.query.objective.findFirst({
    where: owned(userId, objectiveId),
    columns: { id: true, status: true, title: true, impact: true, confidence: true, effort: true },
  });
  if (!candidate) return { ok: false, error: "Candidate not found" };
  if (candidate.status !== "candidate") return { ok: false, error: "Only candidates can be activated" };
  if (candidateScore(candidate) === null) {
    return { ok: false, error: "Score it for impact, confidence and effort first" };
  }

  const running = await activeInPeriod(userId, input.period);
  const replaced = running.find((o) => o.id === input.replaces) ?? null;
  if (input.replaces && input.replaces !== "none" && !replaced) {
    return { ok: false, error: "The objective you picked to replace isn't active in that quarter" };
  }

  const check = activationCheck({
    period: input.period,
    activeCount: running.length,
    replacing: replaced !== null,
  });

  let error: string | undefined;
  if (check.askWhatItReplaces && !input.replaces) {
    error = "Pick what this replaces, or choose to add it on top";
  } else if (input.replaces === "none" && !input.addedReason) {
    error = "Say why this is added on top of what's already running";
  }
  const needsOverride = check.overLimit && !replaced && !input.overrideReason;
  if (error || needsOverride) {
    // Send back every question that applies, answered or not, so the form keeps showing them.
    return {
      ok: false,
      error,
      askWhatItReplaces: check.askWhatItReplaces || input.replaces ? running : undefined,
      askOverride: check.overLimit ? { count: check.countAfter, limit: OBJECTIVE_LIMIT } : undefined,
    };
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    if (replaced) {
      await tx
        .update(objective)
        .set({
          status: "parked",
          isTopPriority: false,
          parkedAt: now,
          parkedReason: `Replaced by "${candidate.title}"`,
        })
        .where(owned(userId, replaced.id));
    }
    await tx
      .update(objective)
      .set({
        status: "active",
        period: input.period,
        activatedAt: now,
        replacesObjectiveId: replaced?.id ?? null,
        addedReason: input.replaces === "none" ? input.addedReason : null,
      })
      .where(owned(userId, objectiveId));
    if (check.overLimit && !replaced && input.overrideReason) {
      await tx.insert(focusOverride).values({
        ownerId: userId,
        objectiveId,
        kind: "objectives",
        limit: OBJECTIVE_LIMIT,
        count: check.countAfter,
        reason: input.overrideReason,
      });
    }
  });
  return { ok: true };
}

/** Makes an active objective the one top priority of its quarter. */
export async function setTopPriority(userId: string, objectiveId: string) {
  const target = await db.query.objective.findFirst({
    where: owned(userId, objectiveId),
    columns: { status: true, period: true },
  });
  if (!target || target.status !== "active") return false;
  await db.transaction(async (tx) => {
    await tx
      .update(objective)
      .set({ isTopPriority: false })
      .where(and(eq(objective.ownerId, userId), eq(objective.period, target.period)));
    await tx.update(objective).set({ isTopPriority: true }).where(owned(userId, objectiveId));
  });
  return true;
}

/** Moves a candidate or active objective to the "Not doing" list. */
export async function park(userId: string, objectiveId: string, reason: string) {
  await db
    .update(objective)
    .set({ status: "parked", isTopPriority: false, parkedReason: reason, parkedAt: new Date() })
    .where(and(owned(userId, objectiveId), ne(objective.status, "closed")));
}

/** Brings something back from "Not doing" as a candidate, to be scored and weighed again. */
export async function reconsider(userId: string, objectiveId: string) {
  await db
    .update(objective)
    .set({ status: "candidate", parkedReason: null, parkedAt: null })
    .where(and(owned(userId, objectiveId), eq(objective.status, "parked")));
}

export async function deleteObjective(userId: string, objectiveId: string) {
  await db.delete(objective).where(owned(userId, objectiveId));
}

export type AddKeyResultResult = "added" | "not-found" | "needs-override";

/** Adds a key result; going over the key result limit needs a recorded reason. */
export async function addKeyResult(
  userId: string,
  objectiveId: string,
  data: NewKeyResult,
  overrideReason: string | null,
): Promise<AddKeyResultResult> {
  const target = await db.query.objective.findFirst({
    where: owned(userId, objectiveId),
    columns: { id: true },
    with: { keyResults: { columns: { id: true } } },
  });
  if (!target) return "not-found";

  const countAfter = target.keyResults.length + 1;
  const overLimit = countAfter > KEY_RESULT_LIMIT;
  if (overLimit && !overrideReason) return "needs-override";

  await db.transaction(async (tx) => {
    await tx.insert(keyResult).values({ objectiveId, ...data, currentValue: data.startValue });
    if (overLimit && overrideReason) {
      await tx.insert(focusOverride).values({
        ownerId: userId,
        objectiveId,
        kind: "key_results",
        limit: KEY_RESULT_LIMIT,
        count: countAfter,
        reason: overrideReason,
      });
    }
  });
  return "added";
}

/** Records a check-in and moves the key result's current value. Returns the objective id. */
export async function addCheckIn(
  userId: string,
  keyResultId: string,
  data: { value: number; confidence: number; note: string | null },
) {
  const [row] = await db
    .select({ objectiveId: keyResult.objectiveId })
    .from(keyResult)
    .innerJoin(objective, eq(keyResult.objectiveId, objective.id))
    .where(and(eq(keyResult.id, keyResultId), eq(objective.ownerId, userId)));
  if (!row) return null;

  await db.transaction(async (tx) => {
    await tx.insert(checkIn).values({ keyResultId, authorId: userId, ...data });
    await tx
      .update(keyResult)
      .set({ currentValue: data.value })
      .where(eq(keyResult.id, keyResultId));
  });
  return row.objectiveId;
}
