import "server-only";
import { and, asc, count, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  checkIn,
  coreValue,
  focusOverride,
  identity,
  keyResult,
  objective,
  strategy,
  strategyElement,
} from "@/db/schema";
import { type ElementKind, type ElementRow, linkableKinds, planElementChanges } from "@/lib/strategy";
import { type Level, periodMatchesLevel } from "@/lib/cascade";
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
    with: {
      keyResults: {
        with: {
          checkIns: { columns: { confidence: true }, orderBy: [desc(checkIn.createdAt)], limit: 2 },
        },
      },
    },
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
          checkIns: { orderBy: [desc(checkIn.createdAt)], limit: 8 },
        },
      },
      overrides: { orderBy: [focusOverride.createdAt] },
      parent: { columns: { id: true, title: true, period: true, status: true } },
      choice: { columns: { id: true, kind: true, text: true } },
      kpi: { columns: { id: true, name: true } },
      children: {
        where: ne(objective.status, "parked"),
        columns: { id: true, title: true, period: true, status: true },
        orderBy: [objective.period],
      },
    },
  });
}

/* ---------- Cascade ---------- */

export async function getIdentity(userId: string) {
  const [row, values] = await Promise.all([
    db.query.identity.findFirst({ where: eq(identity.ownerId, userId) }),
    db.query.coreValue.findMany({
      where: eq(coreValue.ownerId, userId),
      orderBy: [asc(coreValue.position)],
    }),
  ]);
  return { identity: row ?? null, values };
}

export type IdentityInput = {
  purpose: string | null;
  longTermGoal: string | null;
  longTermYear: number | null;
  vividDescription: string | null;
};

/** Saves purpose, long-term goal and values. Values are replaced as a set, in the order given. */
export async function saveIdentity(
  userId: string,
  data: IdentityInput,
  values: { name: string; behaviours: string | null }[],
) {
  await db.transaction(async (tx) => {
    await tx
      .insert(identity)
      .values({ ownerId: userId, ...data })
      .onConflictDoUpdate({ target: identity.ownerId, set: { ...data, updatedAt: new Date() } });
    await tx.delete(coreValue).where(eq(coreValue.ownerId, userId));
    if (values.length > 0) {
      await tx
        .insert(coreValue)
        .values(values.map((v, position) => ({ ownerId: userId, ...v, position })));
    }
  });
}

/* ---------- Strategy core ---------- */

export async function getStrategy(userId: string) {
  const [row, elements] = await Promise.all([
    db.query.strategy.findFirst({ where: eq(strategy.ownerId, userId) }),
    db.query.strategyElement.findMany({
      where: eq(strategyElement.ownerId, userId),
      orderBy: [asc(strategyElement.position)],
    }),
  ]);
  return { strategy: row ?? null, elements };
}

export type StrategyInput = {
  diagnosis: string | null;
  crux: string | null;
  guidingPolicy: string | null;
  aspiration: string | null;
  economicEngine: string | null;
  economicEngineWhy: string | null;
};

/**
 * Saves the strategy. List elements keep their ids when they are edited or
 * reordered, so annual goals stay linked; removed ones unlink their goals.
 */
export async function saveStrategy(
  userId: string,
  data: StrategyInput,
  lists: Partial<Record<ElementKind, ElementRow[]>>,
) {
  await db.transaction(async (tx) => {
    await tx
      .insert(strategy)
      .values({ ownerId: userId, ...data })
      .onConflictDoUpdate({ target: strategy.ownerId, set: { ...data, updatedAt: new Date() } });

    for (const [kind, rows] of Object.entries(lists) as [ElementKind, ElementRow[]][]) {
      const existing = await tx
        .select({ id: strategyElement.id })
        .from(strategyElement)
        .where(and(eq(strategyElement.ownerId, userId), eq(strategyElement.kind, kind)));
      const plan = planElementChanges(
        existing.map((e) => e.id),
        rows,
      );
      if (plan.remove.length > 0) {
        await tx
          .delete(strategyElement)
          .where(and(eq(strategyElement.ownerId, userId), inArray(strategyElement.id, plan.remove)));
      }
      for (const u of plan.update) {
        await tx
          .update(strategyElement)
          .set({ text: u.text, position: u.position })
          .where(and(eq(strategyElement.ownerId, userId), eq(strategyElement.id, u.id)));
      }
      if (plan.insert.length > 0) {
        await tx
          .insert(strategyElement)
          .values(plan.insert.map((i) => ({ ownerId: userId, kind, ...i })));
      }
    }
  });
}

/** Strategic choices and coherent actions an annual goal can serve. */
export async function strategyChoiceOptions(userId: string) {
  const rows = await db.query.strategyElement.findMany({
    where: and(eq(strategyElement.ownerId, userId), inArray(strategyElement.kind, linkableKinds)),
    columns: { id: true, kind: true, text: true, position: true },
  });
  // In the order the strategy reads: where to play, how to win, capabilities, systems, actions.
  return rows.sort(
    (a, b) =>
      linkableKinds.indexOf(a.kind) - linkableKinds.indexOf(b.kind) || a.position - b.position,
  );
}

async function validChoice(userId: string, choiceId: string | null) {
  if (!choiceId) return true;
  const choice = await db.query.strategyElement.findFirst({
    where: and(eq(strategyElement.id, choiceId), eq(strategyElement.ownerId, userId)),
    columns: { kind: true },
  });
  return choice ? linkableKinds.includes(choice.kind) : false;
}

/** Links an annual goal to the strategic choice it serves, or unlinks it. */
export async function setChoice(userId: string, objectiveId: string, choiceId: string | null) {
  if (!(await validChoice(userId, choiceId))) return false;
  await db
    .update(objective)
    .set({ choiceId })
    .where(and(owned(userId, objectiveId), eq(objective.level, "annual")));
  return true;
}

/** Active annual goals and quarterly objectives, for drawing the cascade. */
export async function listCascadeGoals(userId: string) {
  return db.query.objective.findMany({
    where: and(eq(objective.ownerId, userId), eq(objective.status, "active")),
    orderBy: [desc(objective.isTopPriority), objective.createdAt],
    with: { keyResults: true },
  });
}

/** Annual goals an objective can link up to: active ones, and candidates still being weighed. */
export async function annualGoalOptions(userId: string) {
  return db.query.objective.findMany({
    where: and(
      eq(objective.ownerId, userId),
      eq(objective.level, "annual"),
      inArray(objective.status, ["active", "candidate"]),
    ),
    columns: { id: true, title: true, period: true, status: true },
    orderBy: [desc(objective.period), objective.createdAt],
  });
}

/** Checks that a parent is one of the owner's annual goals. */
async function validParent(userId: string, parentId: string | null) {
  if (!parentId) return true;
  const parent = await db.query.objective.findFirst({
    where: owned(userId, parentId),
    columns: { level: true },
  });
  return parent?.level === "annual";
}

/** Links a quarterly objective to the annual goal it supports, or unlinks it. */
export async function setParent(userId: string, objectiveId: string, parentId: string | null) {
  if (parentId === objectiveId || !(await validParent(userId, parentId))) return false;
  await db
    .update(objective)
    .set({ parentId })
    .where(and(owned(userId, objectiveId), eq(objective.level, "quarterly")));
  return true;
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
    level: Level;
    kind: "committed" | "stretch";
    parentId: string | null;
    choiceId: string | null;
    period: string;
    impact: number;
    confidence: number;
    effort: number;
  },
  keyResults: NewKeyResult[] = [],
) {
  data =
    data.level === "annual" ? { ...data, parentId: null } : { ...data, choiceId: null };
  if (!(await validParent(userId, data.parentId))) return null;
  if (!(await validChoice(userId, data.choiceId))) return null;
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
    columns: {
      id: true,
      status: true,
      title: true,
      level: true,
      impact: true,
      confidence: true,
      effort: true,
    },
  });
  if (!candidate) return { ok: false, error: "Candidate not found" };
  if (candidate.status !== "candidate") return { ok: false, error: "Only candidates can be activated" };
  if (candidateScore(candidate) === null) {
    return { ok: false, error: "Score it for impact, confidence and effort first" };
  }

  if (!periodMatchesLevel(candidate.level, input.period)) {
    return {
      ok: false,
      error:
        candidate.level === "annual"
          ? "An annual goal needs a year, e.g. 2027"
          : "A quarterly objective needs a quarter, e.g. 2027-Q1",
    };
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

export async function setKind(userId: string, objectiveId: string, kind: "committed" | "stretch") {
  await db.update(objective).set({ kind }).where(owned(userId, objectiveId));
}

/* ---------- Close and review ---------- */

export type CloseInput = {
  finalScore: number;
  reviewWhatHappened: string;
  reviewWhy: string | null;
  reviewNextTime: string | null;
};

/** Grades and closes an active objective. */
export async function closeObjective(userId: string, objectiveId: string, data: CloseInput) {
  const rows = await db
    .update(objective)
    .set({ ...data, status: "closed", closedAt: new Date() })
    .where(and(owned(userId, objectiveId), eq(objective.status, "active")))
    .returning({ id: objective.id });
  return rows.length > 0;
}

/** Undoes a close, for when it was closed by mistake. The grade and review are kept. */
export async function reopenObjective(userId: string, objectiveId: string) {
  await db
    .update(objective)
    .set({ status: "active", closedAt: null })
    .where(and(owned(userId, objectiveId), eq(objective.status, "closed")));
}

/** Everything needed to review one period. */
export async function periodReview(userId: string, period: string) {
  const goals = await db.query.objective.findMany({
    where: and(
      eq(objective.ownerId, userId),
      eq(objective.period, period),
      inArray(objective.status, ["active", "closed", "parked"]),
    ),
    orderBy: [desc(objective.isTopPriority), objective.createdAt],
    with: { keyResults: true, overrides: true },
  });
  return {
    active: goals.filter((g) => g.status === "active"),
    closed: goals.filter((g) => g.status === "closed"),
    parked: goals.filter((g) => g.status === "parked"),
  };
}

/** Periods that have active or closed goals, newest first, for picking a review. */
export async function reviewPeriods(userId: string) {
  const rows = await db
    .selectDistinct({ period: objective.period })
    .from(objective)
    .where(and(eq(objective.ownerId, userId), inArray(objective.status, ["active", "closed"])))
    .orderBy(desc(objective.period));
  return rows.map((r) => r.period);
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
