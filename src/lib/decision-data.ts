import "server-only";
import { and, desc, eq, max } from "drizzle-orm";
import { db } from "@/db";
import { decision, objective } from "@/db/schema";
import type { Reversibility, ReviewGrade } from "@/lib/decision";
import type { Scope } from "@/lib/scope";
import { memberOfWorkspace } from "@/lib/team-data";

/**
 * Data access for the decision log. Every function takes a Scope and only ever
 * reads or changes records in that workspace. Decided records are locked: only
 * their review date, review and status can change afterwards.
 */

const owned = (s: Scope, id: string) => and(eq(decision.id, id), eq(decision.workspaceId, s.workspaceId));

export type DecisionInput = {
  title: string;
  context: string | null;
  options: string | null;
  choice: string | null;
  consequences: string | null;
  expected: string | null;
  confidence: number | null;
  reversibility: Reversibility;
  dissent: string | null;
  deciderId: string | null;
  objectiveId: string | null;
  reviewOn: string | null;
};

const people = {
  decider: { columns: { id: true, name: true } },
  createdBy: { columns: { id: true, name: true } },
  objective: { columns: { id: true, title: true, period: true } },
} as const;

export async function listDecisions(s: Scope) {
  return db.query.decision.findMany({
    where: eq(decision.workspaceId, s.workspaceId),
    orderBy: [desc(decision.number)],
    with: people,
  });
}

export async function decisionsForObjective(s: Scope, objectiveId: string) {
  return db.query.decision.findMany({
    where: and(eq(decision.workspaceId, s.workspaceId), eq(decision.objectiveId, objectiveId)),
    orderBy: [desc(decision.number)],
    columns: { id: true, number: true, title: true, status: true, reversibility: true, decidedAt: true },
  });
}

export async function getDecision(s: Scope, id: string) {
  const row = await db.query.decision.findFirst({
    where: owned(s, id),
    with: { ...people, supersedes: { columns: { id: true, number: true, title: true, status: true } } },
  });
  if (!row) return null;
  // The decision that replaced this one, if any.
  const replacedBy = await db.query.decision.findFirst({
    where: and(eq(decision.workspaceId, s.workspaceId), eq(decision.supersedesId, id)),
    columns: { id: true, number: true, title: true, status: true },
    orderBy: [desc(decision.number)],
  });
  return { ...row, replacedBy: replacedBy ?? null };
}

async function valid(s: Scope, data: { deciderId: string | null; objectiveId: string | null }) {
  if (data.deciderId && !(await memberOfWorkspace(s.workspaceId, data.deciderId))) return false;
  if (data.objectiveId) {
    const row = await db.query.objective.findFirst({
      where: and(eq(objective.id, data.objectiveId), eq(objective.workspaceId, s.workspaceId)),
      columns: { id: true },
    });
    if (!row) return false;
  }
  return true;
}

/** Records a new proposal with the next number in the workspace. */
export async function createDecision(
  s: Scope,
  data: DecisionInput & { supersedesId: string | null },
): Promise<string | null> {
  if (!(await valid(s, data))) return null;
  if (data.supersedesId) {
    const old = await db.query.decision.findFirst({ where: owned(s, data.supersedesId), columns: { status: true } });
    if (!old || old.status !== "decided") return null;
  }
  // Two people saving at the same moment can pick the same number; the unique index refuses one, so retry.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.transaction(async (tx) => {
        const [{ n }] = await tx
          .select({ n: max(decision.number) })
          .from(decision)
          .where(eq(decision.workspaceId, s.workspaceId));
        const [row] = await tx
          .insert(decision)
          .values({ ...data, workspaceId: s.workspaceId, number: (n ?? 0) + 1, createdById: s.userId })
          .returning({ id: decision.id });
        return row.id;
      });
    } catch (error) {
      if (attempt === 2) throw error;
    }
  }
  return null;
}

/** Edits a proposal. Decided records can't be edited this way. */
export async function updateProposal(s: Scope, id: string, data: DecisionInput): Promise<boolean> {
  if (!(await valid(s, data))) return false;
  const rows = await db
    .update(decision)
    .set({ ...data, updatedAt: new Date() })
    .where(and(owned(s, id), eq(decision.status, "proposed")))
    .returning({ id: decision.id });
  return rows.length > 0;
}

/**
 * Marks a proposal as decided. The decider defaults to whoever records it. If
 * it replaces an earlier decision, that one is marked as replaced.
 */
export async function markDecided(s: Scope, id: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(decision)
      .set({ status: "decided", decidedAt: new Date(), updatedAt: new Date() })
      .where(and(owned(s, id), eq(decision.status, "proposed")))
      .returning({ supersedesId: decision.supersedesId, deciderId: decision.deciderId });
    if (!row) return false;
    if (!row.deciderId) await tx.update(decision).set({ deciderId: s.userId }).where(owned(s, id));
    if (row.supersedesId) {
      await tx
        .update(decision)
        .set({ status: "superseded", updatedAt: new Date() })
        .where(and(owned(s, row.supersedesId), eq(decision.status, "decided")));
    }
    return true;
  });
}

export async function withdraw(s: Scope, id: string) {
  await db
    .update(decision)
    .set({ status: "withdrawn", updatedAt: new Date() })
    .where(and(owned(s, id), eq(decision.status, "proposed")));
}

export async function reopenProposal(s: Scope, id: string) {
  await db
    .update(decision)
    .set({ status: "proposed", updatedAt: new Date() })
    .where(and(owned(s, id), eq(decision.status, "withdrawn")));
}

/** Only proposals and withdrawn ones can be deleted; decided records stay. */
export async function deleteProposal(s: Scope, id: string) {
  const row = await db.query.decision.findFirst({ where: owned(s, id), columns: { status: true } });
  if (!row || (row.status !== "proposed" && row.status !== "withdrawn")) return false;
  await db.delete(decision).where(owned(s, id));
  return true;
}

export async function saveReview(
  s: Scope,
  id: string,
  review: { quality: ReviewGrade; outcome: ReviewGrade; notes: string | null },
) {
  const rows = await db
    .update(decision)
    .set({
      reviewQuality: review.quality,
      reviewOutcome: review.outcome,
      reviewNotes: review.notes,
      reviewedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(owned(s, id), eq(decision.status, "decided")))
    .returning({ id: decision.id });
  return rows.length > 0;
}

/** The review date can move after deciding: it is a reminder, not part of the record. */
export async function setReviewOn(s: Scope, id: string, reviewOn: string | null) {
  await db.update(decision).set({ reviewOn, updatedAt: new Date() }).where(owned(s, id));
}
