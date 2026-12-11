import "server-only";
import { and, asc, count, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import type { Scope } from "@/lib/scope";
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
import { memberOfWorkspace, teamInWorkspace } from "@/lib/team-data";
import type { Horizon, Mix } from "@/lib/horizon";

/** Goals of one team, or (null) of the workspace as a whole. Focus limits apply per team. */
const ofTeam = (teamId: string | null) => (teamId ? eq(objective.teamId, teamId) : isNull(objective.teamId));

const ownerAndTeam = {
  owner: { columns: { id: true, name: true } },
  team: { columns: { id: true, name: true } },
} as const;

/**
 * Data access for OKRs. Every function takes a Scope (who is acting, in which workspace) and
 * only ever returns or changes records in that workspace.
 */

type Status = (typeof objective.$inferSelect)["status"];

const owned = (s: Scope, objectiveId: string) =>
  and(eq(objective.id, objectiveId), eq(objective.workspaceId, s.workspaceId));

export async function listObjectives(s: Scope, status: Status = "active") {
  return db.query.objective.findMany({
    where: and(eq(objective.workspaceId, s.workspaceId), eq(objective.status, status)),
    orderBy: [desc(objective.period), desc(objective.isTopPriority), desc(objective.createdAt)],
    with: {
      ...ownerAndTeam,
      keyResults: {
        with: {
          checkIns: { columns: { confidence: true }, orderBy: [desc(checkIn.createdAt)], limit: 2 },
        },
      },
    },
  });
}

/** How many goals sit in each part of the lifecycle. */
export async function countByStatus(s: Scope) {
  const rows = await db
    .select({ status: objective.status, n: count() })
    .from(objective)
    .where(eq(objective.workspaceId, s.workspaceId))
    .groupBy(objective.status);
  const counts: Record<Status, number> = { candidate: 0, active: 0, parked: 0, closed: 0 };
  for (const row of rows) counts[row.status] = row.n;
  return counts;
}

export async function getObjective(s: Scope, objectiveId: string) {
  return db.query.objective.findFirst({
    where: owned(s, objectiveId),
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
      ...ownerAndTeam,
      children: {
        where: ne(objective.status, "parked"),
        columns: { id: true, title: true, period: true, status: true },
        orderBy: [objective.period],
      },
    },
  });
}

/* ---------- Cascade ---------- */

export async function getIdentity(s: Scope) {
  const [row, values] = await Promise.all([
    db.query.identity.findFirst({ where: eq(identity.workspaceId, s.workspaceId) }),
    db.query.coreValue.findMany({
      where: eq(coreValue.workspaceId, s.workspaceId),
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
  s: Scope,
  data: IdentityInput,
  values: { name: string; behaviours: string | null }[],
) {
  await db.transaction(async (tx) => {
    await tx
      .insert(identity)
      .values({ workspaceId: s.workspaceId, ...data })
      .onConflictDoUpdate({ target: identity.workspaceId, set: { ...data, updatedAt: new Date() } });
    await tx.delete(coreValue).where(eq(coreValue.workspaceId, s.workspaceId));
    if (values.length > 0) {
      await tx
        .insert(coreValue)
        .values(values.map((v, position) => ({ ownerId: s.userId, workspaceId: s.workspaceId, ...v, position })));
    }
  });
}

/* ---------- Strategy core ---------- */

export async function getStrategy(s: Scope) {
  const [row, elements] = await Promise.all([
    db.query.strategy.findFirst({ where: eq(strategy.workspaceId, s.workspaceId) }),
    db.query.strategyElement.findMany({
      where: eq(strategyElement.workspaceId, s.workspaceId),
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
  s: Scope,
  data: StrategyInput,
  lists: Partial<Record<ElementKind, ElementRow[]>>,
) {
  await db.transaction(async (tx) => {
    await tx
      .insert(strategy)
      .values({ workspaceId: s.workspaceId, ...data })
      .onConflictDoUpdate({ target: strategy.workspaceId, set: { ...data, updatedAt: new Date() } });

    for (const [kind, rows] of Object.entries(lists) as [ElementKind, ElementRow[]][]) {
      const existing = await tx
        .select({ id: strategyElement.id })
        .from(strategyElement)
        .where(and(eq(strategyElement.workspaceId, s.workspaceId), eq(strategyElement.kind, kind)));
      const plan = planElementChanges(
        existing.map((e) => e.id),
        rows,
      );
      if (plan.remove.length > 0) {
        await tx
          .delete(strategyElement)
          .where(and(eq(strategyElement.workspaceId, s.workspaceId), inArray(strategyElement.id, plan.remove)));
      }
      for (const u of plan.update) {
        await tx
          .update(strategyElement)
          .set({ text: u.text, position: u.position })
          .where(and(eq(strategyElement.workspaceId, s.workspaceId), eq(strategyElement.id, u.id)));
      }
      if (plan.insert.length > 0) {
        await tx
          .insert(strategyElement)
          .values(plan.insert.map((i) => ({ ownerId: s.userId, workspaceId: s.workspaceId, kind, ...i })));
      }
    }
  });
}

/** Strategic choices and coherent actions an annual goal can serve. */
export async function strategyChoiceOptions(s: Scope) {
  const rows = await db.query.strategyElement.findMany({
    where: and(eq(strategyElement.workspaceId, s.workspaceId), inArray(strategyElement.kind, linkableKinds)),
    columns: { id: true, kind: true, text: true, position: true },
  });
  // In the order the strategy reads: where to play, how to win, capabilities, systems, actions.
  return rows.sort(
    (a, b) =>
      linkableKinds.indexOf(a.kind) - linkableKinds.indexOf(b.kind) || a.position - b.position,
  );
}

async function validChoice(s: Scope, choiceId: string | null) {
  if (!choiceId) return true;
  const choice = await db.query.strategyElement.findFirst({
    where: and(eq(strategyElement.id, choiceId), eq(strategyElement.workspaceId, s.workspaceId)),
    columns: { kind: true },
  });
  return choice ? linkableKinds.includes(choice.kind) : false;
}

/** Links an annual goal to the strategic choice it serves, or unlinks it. */
export async function setChoice(s: Scope, objectiveId: string, choiceId: string | null) {
  if (!(await validChoice(s, choiceId))) return false;
  await db
    .update(objective)
    .set({ choiceId })
    .where(and(owned(s, objectiveId), eq(objective.level, "annual")));
  return true;
}

/** Active annual goals and quarterly objectives, for drawing the cascade. */
export async function listCascadeGoals(s: Scope) {
  return db.query.objective.findMany({
    where: and(eq(objective.workspaceId, s.workspaceId), eq(objective.status, "active")),
    orderBy: [desc(objective.isTopPriority), objective.createdAt],
    with: { keyResults: true, ...ownerAndTeam },
  });
}

/** Annual goals an objective can link up to: active ones, and candidates still being weighed. */
export async function annualGoalOptions(s: Scope) {
  return db.query.objective.findMany({
    where: and(
      eq(objective.workspaceId, s.workspaceId),
      eq(objective.level, "annual"),
      inArray(objective.status, ["active", "candidate"]),
    ),
    columns: { id: true, title: true, period: true, status: true },
    orderBy: [desc(objective.period), objective.createdAt],
  });
}

/** Checks that a parent is one of the owner's annual goals. */
async function validParent(s: Scope, parentId: string | null) {
  if (!parentId) return true;
  const parent = await db.query.objective.findFirst({
    where: owned(s, parentId),
    columns: { level: true },
  });
  return parent?.level === "annual";
}

/** Links a quarterly objective to the annual goal it supports, or unlinks it. */
export async function setParent(s: Scope, objectiveId: string, parentId: string | null) {
  if (parentId === objectiveId || !(await validParent(s, parentId))) return false;
  await db
    .update(objective)
    .set({ parentId })
    .where(and(owned(s, objectiveId), eq(objective.level, "quarterly")));
  return true;
}

/** Active objectives in one quarter, for the limit and the "What does this replace?" question. */
export async function activeInPeriod(s: Scope, period: string, teamId: string | null, exceptId?: string) {
  return db.query.objective.findMany({
    where: and(
      eq(objective.workspaceId, s.workspaceId),
      eq(objective.status, "active"),
      eq(objective.period, period),
      ofTeam(teamId),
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
  s: Scope,
  data: {
    title: string;
    description: string | null;
    level: Level;
    kind: "committed" | "stretch";
    horizon?: Horizon | null;
    parentId: string | null;
    choiceId: string | null;
    teamId: string | null;
    ownerId: string | null;
    period: string;
    impact: number;
    confidence: number;
    effort: number;
  },
  keyResults: NewKeyResult[] = [],
) {
  data =
    data.level === "annual" ? { ...data, parentId: null } : { ...data, choiceId: null };
  if (!(await validParent(s, data.parentId))) return null;
  if (!(await validChoice(s, data.choiceId))) return null;
  if (!(await teamInWorkspace(s.workspaceId, data.teamId))) return null;
  const ownerId = data.ownerId ?? s.userId;
  if (!(await memberOfWorkspace(s.workspaceId, ownerId))) return null;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(objective)
      .values({ ...data, ownerId, workspaceId: s.workspaceId, status: "candidate" })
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
  s: Scope,
  data: { title: string; reason: string; period: string },
) {
  await db.insert(objective).values({
    ownerId: s.userId,
    workspaceId: s.workspaceId,
    title: data.title,
    period: data.period,
    status: "parked",
    parkedReason: data.reason,
    parkedAt: new Date(),
  });
}

export async function updateScores(
  s: Scope,
  objectiveId: string,
  scores: { impact: number; confidence: number; effort: number },
) {
  await db.update(objective).set(scores).where(owned(s, objectiveId));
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
  s: Scope,
  objectiveId: string,
  input: ActivationInput,
): Promise<ActivationResult> {
  const candidate = await db.query.objective.findFirst({
    where: owned(s, objectiveId),
    columns: {
      id: true,
      status: true,
      title: true,
      level: true,
      teamId: true,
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

  const running = await activeInPeriod(s, input.period, candidate.teamId);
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
        .where(owned(s, replaced.id));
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
      .where(owned(s, objectiveId));
    if (check.overLimit && !replaced && input.overrideReason) {
      await tx.insert(focusOverride).values({
        ownerId: s.userId,
        workspaceId: s.workspaceId,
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

export async function setKind(s: Scope, objectiveId: string, kind: "committed" | "stretch") {
  await db.update(objective).set({ kind }).where(owned(s, objectiveId));
}

/** Tags a goal with its horizon of growth, or clears the tag. */
export async function setHorizon(s: Scope, objectiveId: string, horizon: Horizon | null) {
  await db.update(objective).set({ horizon }).where(owned(s, objectiveId));
}

/** Saves the workspace's target mix across the horizons. Check it with validateMix first. */
export async function saveHorizonTarget(s: Scope, mix: Mix) {
  const set = { horizonCore: mix.core, horizonEmerging: mix.emerging, horizonOptions: mix.options };
  await db
    .insert(strategy)
    .values({ workspaceId: s.workspaceId, ...set })
    .onConflictDoUpdate({ target: strategy.workspaceId, set: { ...set, updatedAt: new Date() } });
}

/* ---------- Close and review ---------- */

export type CloseInput = {
  finalScore: number;
  reviewWhatHappened: string;
  reviewWhy: string | null;
  reviewNextTime: string | null;
};

/** Grades and closes an active objective. */
export async function closeObjective(s: Scope, objectiveId: string, data: CloseInput) {
  const rows = await db
    .update(objective)
    .set({ ...data, status: "closed", closedAt: new Date() })
    .where(and(owned(s, objectiveId), eq(objective.status, "active")))
    .returning({ id: objective.id });
  return rows.length > 0;
}

/** Undoes a close, for when it was closed by mistake. The grade and review are kept. */
export async function reopenObjective(s: Scope, objectiveId: string) {
  await db
    .update(objective)
    .set({ status: "active", closedAt: null })
    .where(and(owned(s, objectiveId), eq(objective.status, "closed")));
}

/** Everything needed to review one period. */
export async function periodReview(s: Scope, period: string) {
  const goals = await db.query.objective.findMany({
    where: and(
      eq(objective.workspaceId, s.workspaceId),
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
export async function reviewPeriods(s: Scope) {
  const rows = await db
    .selectDistinct({ period: objective.period })
    .from(objective)
    .where(and(eq(objective.workspaceId, s.workspaceId), inArray(objective.status, ["active", "closed"])))
    .orderBy(desc(objective.period));
  return rows.map((r) => r.period);
}

/** Makes an active objective the one top priority of its quarter. */
export async function setTopPriority(s: Scope, objectiveId: string) {
  const target = await db.query.objective.findFirst({
    where: owned(s, objectiveId),
    columns: { status: true, period: true, teamId: true },
  });
  if (!target || target.status !== "active") return false;
  await db.transaction(async (tx) => {
    await tx
      .update(objective)
      .set({ isTopPriority: false })
      .where(
        and(eq(objective.workspaceId, s.workspaceId), eq(objective.period, target.period), ofTeam(target.teamId)),
      );
    await tx.update(objective).set({ isTopPriority: true }).where(owned(s, objectiveId));
  });
  return true;
}

/** Moves a candidate or active objective to the "Not doing" list. */
export async function park(s: Scope, objectiveId: string, reason: string) {
  await db
    .update(objective)
    .set({ status: "parked", isTopPriority: false, parkedReason: reason, parkedAt: new Date() })
    .where(and(owned(s, objectiveId), ne(objective.status, "closed")));
}

/** Brings something back from "Not doing" as a candidate, to be scored and weighed again. */
export async function reconsider(s: Scope, objectiveId: string) {
  await db
    .update(objective)
    .set({ status: "candidate", parkedReason: null, parkedAt: null })
    .where(and(owned(s, objectiveId), eq(objective.status, "parked")));
}

export async function deleteObjective(s: Scope, objectiveId: string) {
  await db.delete(objective).where(owned(s, objectiveId));
}

export type AddKeyResultResult = "added" | "not-found" | "needs-override";

/** Adds a key result; going over the key result limit needs a recorded reason. */
export async function addKeyResult(
  s: Scope,
  objectiveId: string,
  data: NewKeyResult,
  overrideReason: string | null,
): Promise<AddKeyResultResult> {
  const target = await db.query.objective.findFirst({
    where: owned(s, objectiveId),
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
        ownerId: s.userId,
        workspaceId: s.workspaceId,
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
  s: Scope,
  keyResultId: string,
  data: { value: number; confidence: number; note: string | null },
) {
  const [row] = await db
    .select({ objectiveId: keyResult.objectiveId })
    .from(keyResult)
    .innerJoin(objective, eq(keyResult.objectiveId, objective.id))
    .where(and(eq(keyResult.id, keyResultId), eq(objective.workspaceId, s.workspaceId)));
  if (!row) return null;

  await db.transaction(async (tx) => {
    await tx.insert(checkIn).values({ keyResultId, authorId: s.userId, ...data });
    await tx
      .update(keyResult)
      .set({ currentValue: data.value })
      .where(eq(keyResult.id, keyResultId));
  });
  return row.objectiveId;
}

export type OwnershipResult = "ok" | "not-found" | "bad-input" | "team-full";

/**
 * Changes who owns a goal and which team it belongs to. Moving an active
 * quarterly objective into a team that is already at its limit is refused:
 * park something there first.
 */
export async function setOwnership(
  s: Scope,
  objectiveId: string,
  data: { ownerId: string; teamId: string | null },
): Promise<OwnershipResult> {
  const goal = await db.query.objective.findFirst({
    where: owned(s, objectiveId),
    columns: { status: true, level: true, period: true, teamId: true, isTopPriority: true },
  });
  if (!goal) return "not-found";
  if (!(await teamInWorkspace(s.workspaceId, data.teamId))) return "bad-input";
  if (!(await memberOfWorkspace(s.workspaceId, data.ownerId))) return "bad-input";
  const moving = goal.teamId !== data.teamId;
  if (moving && goal.status === "active" && goal.level === "quarterly") {
    const there = await activeInPeriod(s, goal.period, data.teamId);
    if (there.length >= OBJECTIVE_LIMIT) return "team-full";
  }
  await db
    .update(objective)
    // A top priority doesn't carry over to another team, where one may already be set.
    .set({ ...data, ...(moving ? { isTopPriority: false } : {}) })
    .where(owned(s, objectiveId));
  return "ok";
}
