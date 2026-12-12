import "server-only";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { keyResult, objective, strategySnapshot } from "@/db/schema";
import { currentYear, periodYear } from "@/lib/cascade";
import { targetMix } from "@/lib/horizon";
import { getIdentity, getStrategy } from "@/lib/okr";
import { currentPeriod } from "@/lib/progress";
import type { Scope } from "@/lib/scope";
import {
  SNAPSHOT_VERSION,
  type Snapshot,
  type SnapshotObjective,
  parseSnapshot,
} from "@/lib/strategy-history";

/**
 * Data access for strategy history. Every function takes a Scope and only
 * ever reads or writes snapshots in that workspace. Snapshots are never
 * changed once saved.
 */

const owned = (s: Scope, id: string) => and(eq(strategySnapshot.id, id), eq(strategySnapshot.workspaceId, s.workspaceId));

/** Goals in the given periods (in every state but candidate), shaped for a snapshot. */
async function goalsIn(s: Scope, periods: string[]): Promise<SnapshotObjective[]> {
  if (periods.length === 0) return [];
  const rows = await db.query.objective.findMany({
    where: and(
      eq(objective.workspaceId, s.workspaceId),
      inArray(objective.period, periods),
      inArray(objective.status, ["active", "closed", "parked"]),
    ),
    orderBy: [desc(objective.isTopPriority), asc(objective.createdAt)],
    with: {
      owner: { columns: { name: true } },
      team: { columns: { name: true } },
      keyResults: { orderBy: [asc(keyResult.createdAt)] },
    },
  });
  return rows.map((o) => ({
    id: o.id,
    title: o.title,
    level: o.level,
    period: o.period,
    status: o.status,
    kind: o.kind,
    horizon: o.horizon,
    owner: o.owner?.name ?? null,
    team: o.team?.name ?? null,
    parentId: o.parentId,
    choiceId: o.choiceId,
    isTopPriority: o.isTopPriority,
    finalScore: o.finalScore,
    reviewWhatHappened: o.reviewWhatHappened,
    reviewWhy: o.reviewWhy,
    reviewNextTime: o.reviewNextTime,
    keyResults: o.keyResults.map((k) => ({
      id: k.id,
      title: k.title,
      startValue: k.startValue,
      targetValue: k.targetValue,
      currentValue: k.currentValue,
      unit: k.unit,
    })),
  }));
}

/** This year and this quarter: the periods a hand-saved version covers. */
export const currentPeriods = () => [currentYear(), currentPeriod()];

/** The strategy as it stands right now, in snapshot form. Nothing is saved. */
export async function buildSnapshot(s: Scope, periods = currentPeriods()): Promise<Snapshot> {
  const [{ identity, values }, { strategy, elements }, goals, parked] = await Promise.all([
    getIdentity(s),
    getStrategy(s),
    goalsIn(s, periods),
    db.query.objective.findMany({
      where: and(eq(objective.workspaceId, s.workspaceId), eq(objective.status, "parked")),
      columns: { id: true, title: true, period: true, parkedReason: true },
      orderBy: [desc(objective.parkedAt)],
    }),
  ]);
  return {
    version: SNAPSHOT_VERSION,
    periods,
    identity: {
      purpose: identity?.purpose ?? null,
      longTermGoal: identity?.longTermGoal ?? null,
      longTermYear: identity?.longTermYear ?? null,
      vividDescription: identity?.vividDescription ?? null,
    },
    values: values.map((v) => ({ name: v.name, behaviours: v.behaviours })),
    strategy: {
      diagnosis: strategy?.diagnosis ?? null,
      crux: strategy?.crux ?? null,
      guidingPolicy: strategy?.guidingPolicy ?? null,
      aspiration: strategy?.aspiration ?? null,
      economicEngine: strategy?.economicEngine ?? null,
      economicEngineWhy: strategy?.economicEngineWhy ?? null,
    },
    elements: elements.map((e) => ({ id: e.id, kind: e.kind, text: e.text })),
    horizonTarget: targetMix(strategy),
    notDoing: parked.map((p) => ({ id: p.id, title: p.title, period: p.period, reason: p.parkedReason })),
    // Parked goals are listed under not doing instead.
    objectives: goals.filter((g) => g.status !== "parked"),
  };
}

export type VersionInput = { label: string; note: string | null };

/** Saves the strategy as it stands now as a new version. Returns its id. */
export async function saveVersion(s: Scope, input: VersionInput, periods = currentPeriods()) {
  const content = await buildSnapshot(s, periods);
  const [row] = await db
    .insert(strategySnapshot)
    .values({
      workspaceId: s.workspaceId,
      label: input.label,
      note: input.note,
      kind: "manual",
      content: JSON.stringify(content),
      createdById: s.userId,
    })
    .returning({ id: strategySnapshot.id });
  return row.id;
}

/**
 * Called after an objective is closed. When that leaves its period with no
 * active objectives, saves a version marking the end of the period, once.
 * Returns the new version's id, or null when nothing was saved.
 */
export async function snapshotIfPeriodClosed(s: Scope, objectiveId: string) {
  const goal = await db.query.objective.findFirst({
    where: and(eq(objective.id, objectiveId), eq(objective.workspaceId, s.workspaceId)),
    columns: { period: true, status: true },
  });
  if (!goal || goal.status !== "closed") return null;
  const { period } = goal;
  const [{ n: stillActive }] = await db
    .select({ n: count() })
    .from(objective)
    .where(and(eq(objective.workspaceId, s.workspaceId), eq(objective.period, period), eq(objective.status, "active")));
  if (stillActive > 0) return null;
  const already = await db.query.strategySnapshot.findFirst({
    where: and(
      eq(strategySnapshot.workspaceId, s.workspaceId),
      eq(strategySnapshot.kind, "period_close"),
      eq(strategySnapshot.period, period),
    ),
    columns: { id: true },
  });
  if (already) return null;
  const year = periodYear(period);
  const periods = year === period ? [period] : [year, period];
  const content = await buildSnapshot(s, periods);
  const [row] = await db
    .insert(strategySnapshot)
    .values({
      workspaceId: s.workspaceId,
      label: `End of ${period}`,
      note: "Saved automatically when the last objective of the period was closed.",
      kind: "period_close",
      period,
      content: JSON.stringify(content),
      createdById: s.userId,
    })
    .returning({ id: strategySnapshot.id });
  return row.id;
}

export type VersionSummary = {
  id: string;
  label: string;
  note: string | null;
  kind: "manual" | "period_close";
  period: string | null;
  createdAt: Date;
  createdBy: string | null;
  periods: string[];
  objectives: number;
};

/** Every saved version, newest first, with a short summary of what each holds. */
export async function listVersions(s: Scope): Promise<VersionSummary[]> {
  const rows = await db.query.strategySnapshot.findMany({
    where: eq(strategySnapshot.workspaceId, s.workspaceId),
    orderBy: [desc(strategySnapshot.createdAt)],
    with: { createdBy: { columns: { name: true } } },
  });
  return rows.map((r) => {
    const parsed = parseSnapshot(r.content);
    const snap = "snapshot" in parsed ? parsed.snapshot : null;
    return {
      id: r.id,
      label: r.label,
      note: r.note,
      kind: r.kind,
      period: r.period,
      createdAt: r.createdAt,
      createdBy: r.createdBy?.name ?? null,
      periods: snap?.periods ?? [],
      objectives: snap?.objectives.length ?? 0,
    };
  });
}

/** One saved version with its snapshot read back, or null if it is not in this workspace. */
export async function getVersion(s: Scope, id: string) {
  const row = await db.query.strategySnapshot.findFirst({
    where: owned(s, id),
    with: { createdBy: { columns: { name: true } } },
  });
  if (!row) return null;
  const parsed = parseSnapshot(row.content);
  return {
    id: row.id,
    label: row.label,
    note: row.note,
    kind: row.kind,
    period: row.period,
    createdAt: row.createdAt,
    createdBy: row.createdBy?.name ?? null,
    ...("snapshot" in parsed ? { snapshot: parsed.snapshot, error: null } : { snapshot: null, error: parsed.error }),
  };
}

/** A period's goals as they stand today, including parked ones, for setting against a plan. */
export async function actualsFor(s: Scope, period: string) {
  return goalsIn(s, [period]);
}

/** Quarters and years whose goals have all been closed, newest first. */
export async function closedPeriods(s: Scope) {
  const rows = await db
    .select({ period: objective.period, status: objective.status, n: count() })
    .from(objective)
    .where(and(eq(objective.workspaceId, s.workspaceId), inArray(objective.status, ["active", "closed"])))
    .groupBy(objective.period, objective.status);
  const active = new Set(rows.filter((r) => r.status === "active").map((r) => r.period));
  return [...new Set(rows.filter((r) => r.status === "closed" && !active.has(r.period)).map((r) => r.period))].sort().reverse();
}

/** Deletes a version. Owners and admins only; the caller checks the role. */
export async function deleteVersion(s: Scope, id: string) {
  await db.delete(strategySnapshot).where(owned(s, id));
}
