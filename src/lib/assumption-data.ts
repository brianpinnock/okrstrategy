import "server-only";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { assumption, kpi, kpiReading, objective, strategyElement } from "@/db/schema";
import type { AssumptionConfidence, AssumptionStatus, TripwireWhen } from "@/lib/assumption";
import type { Scope } from "@/lib/scope";
import { elementOptions } from "@/lib/kpi-data";
import { elementKinds } from "@/lib/strategy";
import { memberOfWorkspace } from "@/lib/team-data";
import { memberOptions } from "@/lib/workspace-data";

/**
 * Data access for the assumptions register. Every function takes a Scope and
 * only ever reads or changes records in that workspace.
 */

const owned = (s: Scope, id: string) => and(eq(assumption.id, id), eq(assumption.workspaceId, s.workspaceId));

export type AssumptionInput = {
  statement: string;
  why: string | null;
  elementId: string | null;
  objectiveId: string | null;
  ownerId: string | null;
  testPlan: string | null;
  confidence: AssumptionConfidence;
  reviewOn: string | null;
  kpiId: string | null;
  tripwireValue: number | null;
  tripwireWhen: TripwireWhen | null;
};

const assumptionWith = {
  element: { columns: { id: true, kind: true, text: true } },
  objective: { columns: { id: true, title: true, period: true } },
  owner: { columns: { id: true, name: true } },
  kpi: {
    columns: { id: true, name: true, unit: true },
    with: {
      readings: {
        columns: { readOn: true, value: true },
        orderBy: [desc(kpiReading.readOn), desc(kpiReading.createdAt)],
        limit: 1,
      },
    },
  },
} satisfies NonNullable<Parameters<typeof db.query.assumption.findMany>[0]>["with"];

/** The KPI's latest reading, for working out the tripwire. */
export const latestReading = (a: { kpi: { readings: { value: number }[] } | null }) => a.kpi?.readings[0]?.value ?? null;

/** Assumptions in the workspace, open ones by default. */
export async function listAssumptions(s: Scope, status: AssumptionStatus | "all" = "open") {
  return db.query.assumption.findMany({
    where:
      status === "all"
        ? eq(assumption.workspaceId, s.workspaceId)
        : and(eq(assumption.workspaceId, s.workspaceId), eq(assumption.status, status)),
    orderBy: [asc(assumption.createdAt)],
    with: assumptionWith,
  });
}

/** Assumptions that use this KPI as a tripwire. */
export async function assumptionsForKpi(s: Scope, kpiId: string) {
  return db.query.assumption.findMany({
    where: and(eq(assumption.workspaceId, s.workspaceId), eq(assumption.kpiId, kpiId)),
    orderBy: [asc(assumption.createdAt)],
    with: assumptionWith,
  });
}

/** How many open assumptions sit behind each strategy element, and behind the strategy as a whole. */
export async function openAssumptionCounts(s: Scope) {
  const rows = await db
    .select({ elementId: assumption.elementId, objectiveId: assumption.objectiveId })
    .from(assumption)
    .where(and(eq(assumption.workspaceId, s.workspaceId), eq(assumption.status, "open")));
  const byElement = new Map<string, number>();
  for (const r of rows) if (r.elementId) byElement.set(r.elementId, (byElement.get(r.elementId) ?? 0) + 1);
  return { total: rows.length, byElement };
}

export async function getAssumption(s: Scope, id: string) {
  return db.query.assumption.findFirst({ where: owned(s, id), with: assumptionWith });
}

/** The element, objective, KPI and owner must all belong to the workspace. */
async function valid(s: Scope, data: AssumptionInput) {
  if (data.elementId) {
    const row = await db.query.strategyElement.findFirst({
      where: and(eq(strategyElement.id, data.elementId), eq(strategyElement.workspaceId, s.workspaceId)),
      columns: { id: true },
    });
    if (!row) return false;
  }
  if (data.objectiveId) {
    const row = await db.query.objective.findFirst({
      where: and(eq(objective.id, data.objectiveId), eq(objective.workspaceId, s.workspaceId)),
      columns: { id: true },
    });
    if (!row) return false;
  }
  if (data.kpiId) {
    const row = await db.query.kpi.findFirst({
      where: and(eq(kpi.id, data.kpiId), eq(kpi.workspaceId, s.workspaceId)),
      columns: { id: true },
    });
    if (!row) return false;
  }
  return !data.ownerId || memberOfWorkspace(s.workspaceId, data.ownerId);
}

export async function createAssumption(s: Scope, data: AssumptionInput): Promise<string | null> {
  if (!(await valid(s, data))) return null;
  const [row] = await db
    .insert(assumption)
    .values({ ...data, workspaceId: s.workspaceId, createdById: s.userId })
    .returning({ id: assumption.id });
  return row.id;
}

export async function updateAssumption(s: Scope, id: string, data: AssumptionInput): Promise<boolean> {
  if (!(await valid(s, data))) return false;
  const rows = await db
    .update(assumption)
    .set({ ...data, updatedAt: new Date() })
    .where(owned(s, id))
    .returning({ id: assumption.id });
  return rows.length > 0;
}

/**
 * Settles an assumption as confirmed, disproved or retired, with what showed
 * it; or reopens it. Confidence follows the verdict.
 */
export async function setAssumptionStatus(s: Scope, id: string, status: AssumptionStatus, note: string | null) {
  const confidence: Partial<Record<AssumptionStatus, AssumptionConfidence>> = { confirmed: "holding", disproved: "disproved" };
  const rows = await db
    .update(assumption)
    .set({
      status,
      ...(confidence[status] ? { confidence: confidence[status] } : {}),
      resolutionNote: status === "open" ? null : note,
      resolvedAt: status === "open" ? null : new Date(),
      updatedAt: new Date(),
    })
    .where(owned(s, id))
    .returning({ id: assumption.id });
  return rows.length > 0;
}

export async function deleteAssumption(s: Scope, id: string) {
  const [row] = await db.delete(assumption).where(owned(s, id)).returning({ kpiId: assumption.kpiId });
  return row ?? null;
}

/** Statements already on the register, so suggestions don't repeat them. */
export async function assumptionStatements(s: Scope) {
  const rows = await db
    .select({ statement: assumption.statement })
    .from(assumption)
    .where(and(eq(assumption.workspaceId, s.workspaceId), inArray(assumption.status, ["open", "confirmed", "disproved"])));
  return rows.map((r) => r.statement);
}

/** Objectives an assumption can sit behind: active and candidate ones. */
export async function assumptionObjectiveOptions(s: Scope) {
  return db.query.objective.findMany({
    where: and(eq(objective.workspaceId, s.workspaceId), inArray(objective.status, ["active", "candidate"])),
    columns: { id: true, title: true, period: true },
    orderBy: [desc(objective.period), asc(objective.title)],
  });
}

/** KPIs a tripwire can watch, with their unit. */
export async function tripwireKpiOptions(s: Scope) {
  return db.query.kpi.findMany({
    where: and(eq(kpi.workspaceId, s.workspaceId), isNull(kpi.archivedAt)),
    columns: { id: true, name: true, unit: true },
    orderBy: [desc(kpi.isEngine), asc(kpi.position), asc(kpi.createdAt)],
  });
}

/** Everything the assumption form's lists need. */
export async function assumptionFormOptions(s: Scope) {
  const [elements, objectives, kpis, members] = await Promise.all([
    elementOptions(s),
    assumptionObjectiveOptions(s),
    tripwireKpiOptions(s),
    memberOptions(s.workspaceId),
  ]);
  const groups: { group: string; items: { id: string; text: string }[] }[] = [];
  for (const e of elements) {
    if (e.kind === "momentum_step") continue;
    const group = elementKinds[e.kind].label;
    const last = groups.at(-1);
    if (last?.group === group) last.items.push({ id: e.id, text: e.text });
    else groups.push({ group, items: [{ id: e.id, text: e.text }] });
  }
  return { elements: groups, objectives, kpis, members };
}
