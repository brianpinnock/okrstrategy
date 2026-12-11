import "server-only";
import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import type { Scope } from "@/lib/scope";
import { kpi, kpiReading, objective, strategyElement } from "@/db/schema";
import type { Direction, Frequency } from "@/lib/kpi";
import { type ElementKind, elementKinds } from "@/lib/strategy";
import { memberOfWorkspace, teamInWorkspace } from "@/lib/team-data";

/** The team and owner must belong to the workspace. */
async function validPeople(s: Scope, data: KpiInput) {
  if (!(await teamInWorkspace(s.workspaceId, data.teamId))) return false;
  return !data.ownerId || memberOfWorkspace(s.workspaceId, data.ownerId);
}

/**
 * Data access for KPIs. Every function takes a Scope (who is acting, in which workspace) and
 * only ever returns or changes records in that workspace.
 */

const ownedKpi = (s: Scope, id: string) => and(eq(kpi.id, id), eq(kpi.workspaceId, s.workspaceId));

export type KpiInput = {
  name: string;
  description: string | null;
  unit: string | null;
  direction: Direction;
  target: number | null;
  threshold: number | null;
  frequency: Frequency;
  elementId: string | null;
  isEngine: boolean;
  teamId: string | null;
  ownerId: string | null;
};

/** Active (or archived) KPIs with their last 12 readings, newest first. */
export async function listKpis(s: Scope, archived = false) {
  return db.query.kpi.findMany({
    where: and(eq(kpi.workspaceId, s.workspaceId), archived ? isNotNull(kpi.archivedAt) : isNull(kpi.archivedAt)),
    orderBy: [desc(kpi.isEngine), asc(kpi.position), asc(kpi.createdAt)],
    with: {
      readings: {
        columns: { readOn: true, value: true, note: true },
        orderBy: [desc(kpiReading.readOn), desc(kpiReading.createdAt)],
        limit: 12,
      },
      element: { columns: { id: true, kind: true, text: true } },
      owner: { columns: { id: true, name: true } },
      team: { columns: { id: true, name: true } },
      objectives: {
        where: eq(objective.status, "active"),
        columns: { id: true, title: true },
      },
    },
  });
}

export async function getKpi(s: Scope, id: string) {
  return db.query.kpi.findFirst({
    where: ownedKpi(s, id),
    with: {
      readings: { orderBy: [desc(kpiReading.readOn), desc(kpiReading.createdAt)], limit: 52 },
      element: { columns: { id: true, kind: true, text: true } },
      owner: { columns: { id: true, name: true } },
      team: { columns: { id: true, name: true } },
      objectives: {
        columns: { id: true, title: true, period: true, status: true, level: true },
        orderBy: [desc(objective.period)],
      },
    },
  });
}

async function ownsElement(s: Scope, elementId: string | null) {
  if (!elementId) return true;
  const row = await db.query.strategyElement.findFirst({
    where: and(eq(strategyElement.id, elementId), eq(strategyElement.workspaceId, s.workspaceId)),
    columns: { id: true },
  });
  return Boolean(row);
}

/** Only one KPI measures the economic engine; marking another unmarks the rest. */
async function clearEngine(s: Scope, exceptId?: string) {
  const rows = await db.query.kpi.findMany({
    where: and(eq(kpi.workspaceId, s.workspaceId), eq(kpi.isEngine, true)),
    columns: { id: true },
  });
  for (const row of rows) {
    if (row.id !== exceptId) await db.update(kpi).set({ isEngine: false }).where(eq(kpi.id, row.id));
  }
}

export async function createKpi(s: Scope, data: KpiInput): Promise<string | null> {
  if (!(await ownsElement(s, data.elementId)) || !(await validPeople(s, data))) return null;
  if (data.isEngine) await clearEngine(s);
  const [row] = await db
    .insert(kpi)
    .values({ ...data, ownerId: data.ownerId ?? s.userId, workspaceId: s.workspaceId })
    .returning({ id: kpi.id });
  return row.id;
}

export async function updateKpi(s: Scope, id: string, data: KpiInput): Promise<boolean> {
  if (!(await ownsElement(s, data.elementId)) || !(await validPeople(s, data))) return false;
  if (data.isEngine) await clearEngine(s, id);
  const { ownerId, ...rest } = data;
  const result = await db
    .update(kpi)
    .set({ ...rest, ...(ownerId ? { ownerId } : {}) })
    .where(ownedKpi(s, id))
    .returning({ id: kpi.id });
  return result.length > 0;
}

/** Records a value. A second reading for the same date replaces the first. */
export async function addReading(
  s: Scope,
  kpiId: string,
  data: { readOn: string; value: number; note: string | null },
): Promise<boolean> {
  const owner = await db.query.kpi.findFirst({ where: ownedKpi(s, kpiId), columns: { id: true } });
  if (!owner) return false;
  const existing = await db.query.kpiReading.findFirst({
    where: and(eq(kpiReading.kpiId, kpiId), eq(kpiReading.readOn, data.readOn)),
    columns: { id: true },
  });
  if (existing) {
    await db.update(kpiReading).set({ ...data, authorId: s.userId }).where(eq(kpiReading.id, existing.id));
  } else {
    await db.insert(kpiReading).values({ kpiId, authorId: s.userId, ...data });
  }
  return true;
}

export async function deleteReading(s: Scope, readingId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: kpiReading.id, kpiId: kpiReading.kpiId })
    .from(kpiReading)
    .innerJoin(kpi, eq(kpiReading.kpiId, kpi.id))
    .where(and(eq(kpiReading.id, readingId), eq(kpi.workspaceId, s.workspaceId)));
  if (!row) return null;
  await db.delete(kpiReading).where(eq(kpiReading.id, row.id));
  return row.kpiId;
}

export async function setArchived(s: Scope, id: string, archived: boolean) {
  await db
    .update(kpi)
    .set({ archivedAt: archived ? new Date() : null, ...(archived ? { isEngine: false } : {}) })
    .where(ownedKpi(s, id));
}

export async function deleteKpi(s: Scope, id: string) {
  await db.delete(kpi).where(ownedKpi(s, id));
}

/** Active KPIs an objective can be set to move. */
export async function kpiOptions(s: Scope) {
  return db.query.kpi.findMany({
    where: and(eq(kpi.workspaceId, s.workspaceId), isNull(kpi.archivedAt)),
    columns: { id: true, name: true },
    orderBy: [desc(kpi.isEngine), asc(kpi.position), asc(kpi.createdAt)],
  });
}

/** Strategy elements a KPI can track, in the order the strategy reads. */
export async function elementOptions(s: Scope) {
  const rows = await db.query.strategyElement.findMany({
    where: eq(strategyElement.workspaceId, s.workspaceId),
    columns: { id: true, kind: true, text: true, position: true },
  });
  const order = Object.keys(elementKinds) as ElementKind[];
  return rows.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.position - b.position);
}

/** Links an objective to the KPI it is meant to move, or unlinks it. */
export async function setObjectiveKpi(s: Scope, objectiveId: string, kpiId: string | null) {
  if (kpiId) {
    const owner = await db.query.kpi.findFirst({ where: ownedKpi(s, kpiId), columns: { id: true } });
    if (!owner) return false;
  }
  await db
    .update(objective)
    .set({ kpiId })
    .where(and(eq(objective.id, objectiveId), eq(objective.workspaceId, s.workspaceId)));
  return true;
}
