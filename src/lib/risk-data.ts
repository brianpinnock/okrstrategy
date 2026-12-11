import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { objective, premortem, risk } from "@/db/schema";
import type { RiskResponse, RiskStatus } from "@/lib/risk";
import type { Scope } from "@/lib/scope";
import { memberOfWorkspace } from "@/lib/team-data";

/**
 * Data access for risks and pre-mortems. Every function takes a Scope and only
 * ever reads or changes records in that workspace.
 */

const ownedRisk = (s: Scope, id: string) => and(eq(risk.id, id), eq(risk.workspaceId, s.workspaceId));

async function ownsObjective(s: Scope, objectiveId: string | null) {
  if (!objectiveId) return true;
  const row = await db.query.objective.findFirst({
    where: and(eq(objective.id, objectiveId), eq(objective.workspaceId, s.workspaceId)),
    columns: { id: true },
  });
  return Boolean(row);
}

export type RiskInput = {
  title: string;
  detail: string | null;
  objectiveId: string | null;
  ownerId: string | null;
  likelihood: number | null;
  impact: number | null;
  response: RiskResponse | null;
  mitigation: string | null;
  reviewOn: string | null;
};

const riskWith = {
  objective: { columns: { id: true, title: true, period: true, status: true } },
  owner: { columns: { id: true, name: true } },
} as const;

/** Risks in the workspace, open ones by default. */
export async function listRisks(s: Scope, status: RiskStatus | "all" = "open") {
  return db.query.risk.findMany({
    where:
      status === "all"
        ? eq(risk.workspaceId, s.workspaceId)
        : and(eq(risk.workspaceId, s.workspaceId), eq(risk.status, status)),
    orderBy: [asc(risk.createdAt)],
    with: riskWith,
  });
}

export async function risksForObjective(s: Scope, objectiveId: string) {
  return db.query.risk.findMany({
    where: and(eq(risk.workspaceId, s.workspaceId), eq(risk.objectiveId, objectiveId)),
    orderBy: [asc(risk.createdAt)],
    with: { owner: { columns: { id: true, name: true } } },
  });
}

export async function getRisk(s: Scope, id: string) {
  return db.query.risk.findFirst({ where: ownedRisk(s, id), with: riskWith });
}

async function validRisk(s: Scope, data: RiskInput) {
  if (!(await ownsObjective(s, data.objectiveId))) return false;
  return !data.ownerId || memberOfWorkspace(s.workspaceId, data.ownerId);
}

export async function createRisk(s: Scope, data: RiskInput): Promise<string | null> {
  if (!(await validRisk(s, data))) return null;
  const [row] = await db
    .insert(risk)
    .values({ ...data, workspaceId: s.workspaceId })
    .returning({ id: risk.id });
  return row.id;
}

export async function updateRisk(s: Scope, id: string, data: RiskInput): Promise<boolean> {
  if (!(await validRisk(s, data))) return false;
  const rows = await db
    .update(risk)
    .set({ ...data, updatedAt: new Date() })
    .where(ownedRisk(s, id))
    .returning({ id: risk.id });
  return rows.length > 0;
}

export async function setRiskStatus(s: Scope, id: string, status: RiskStatus) {
  await db
    .update(risk)
    .set({ status, closedAt: status === "open" ? null : new Date(), updatedAt: new Date() })
    .where(ownedRisk(s, id));
}

export async function deleteRisk(s: Scope, id: string) {
  const [row] = await db.delete(risk).where(ownedRisk(s, id)).returning({ objectiveId: risk.objectiveId });
  return row ?? null;
}

/** Scores several risks at once, as at the end of a pre-mortem. */
export async function scoreRisks(
  s: Scope,
  scores: { id: string; likelihood: number | null; impact: number | null; ownerId: string | null }[],
) {
  const owners = [...new Set(scores.map((x) => x.ownerId).filter((id): id is string => id !== null))];
  for (const owner of owners) if (!(await memberOfWorkspace(s.workspaceId, owner))) return false;
  await db.transaction(async (tx) => {
    for (const x of scores) {
      await tx
        .update(risk)
        .set({ likelihood: x.likelihood, impact: x.impact, ownerId: x.ownerId, updatedAt: new Date() })
        .where(ownedRisk(s, x.id));
    }
  });
  return true;
}

/* ---------- Pre-mortems ---------- */

/** Records a pre-mortem and turns each reason into an open, unscored risk on the objective. */
export async function createPremortem(
  s: Scope,
  objectiveId: string,
  data: { participants: string | null; reasons: string[] },
): Promise<string | null> {
  if (!(await ownsObjective(s, objectiveId))) return null;
  const start = Date.now();
  return db.transaction(async (tx) => {
    const [pm] = await tx
      .insert(premortem)
      .values({ workspaceId: s.workspaceId, objectiveId, createdById: s.userId, participants: data.participants })
      .returning({ id: premortem.id });
    if (data.reasons.length > 0) {
      await tx.insert(risk).values(
        // A millisecond apart, so they keep the order they were written in.
        data.reasons.map((title, i) => ({
          workspaceId: s.workspaceId,
          objectiveId,
          premortemId: pm.id,
          title,
          createdAt: new Date(start + i),
          updatedAt: new Date(start + i),
        })),
      );
    }
    return pm.id;
  });
}

export async function getPremortem(s: Scope, id: string) {
  return db.query.premortem.findFirst({
    where: and(eq(premortem.id, id), eq(premortem.workspaceId, s.workspaceId)),
    with: {
      objective: {
        columns: { id: true, title: true, description: true, period: true, status: true },
        with: { keyResults: { columns: { title: true, startValue: true, targetValue: true, unit: true } } },
      },
      createdBy: { columns: { name: true } },
      risks: { orderBy: [asc(risk.createdAt)], with: { owner: { columns: { id: true, name: true } } } },
    },
  });
}

export async function saveChanges(s: Scope, id: string, changes: string | null) {
  const rows = await db
    .update(premortem)
    .set({ changes, updatedAt: new Date() })
    .where(and(eq(premortem.id, id), eq(premortem.workspaceId, s.workspaceId)))
    .returning({ objectiveId: premortem.objectiveId });
  return rows[0]?.objectiveId ?? null;
}

export async function premortemsForObjective(s: Scope, objectiveId: string) {
  return db.query.premortem.findMany({
    where: and(eq(premortem.workspaceId, s.workspaceId), eq(premortem.objectiveId, objectiveId)),
    orderBy: [desc(premortem.createdAt)],
    columns: { id: true, createdAt: true, changes: true },
    with: { createdBy: { columns: { name: true } } },
  });
}

/** Which of these objectives have had a pre-mortem. */
export async function premortemObjectiveIds(s: Scope, objectiveIds: string[]) {
  if (objectiveIds.length === 0) return [];
  const rows = await db
    .selectDistinct({ id: premortem.objectiveId })
    .from(premortem)
    .where(and(eq(premortem.workspaceId, s.workspaceId), inArray(premortem.objectiveId, objectiveIds)));
  return rows.map((r) => r.id);
}

/** Objectives a risk can be attached to: active and candidate ones. */
export async function riskObjectiveOptions(s: Scope) {
  return db.query.objective.findMany({
    where: and(eq(objective.workspaceId, s.workspaceId), inArray(objective.status, ["active", "candidate"])),
    columns: { id: true, title: true, period: true },
    orderBy: [desc(objective.period), asc(objective.title)],
  });
}
