import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { checkIn, keyResult, objective } from "@/db/schema";
import { expectedProgress } from "@/lib/checkin-brief";
import { type Forecast, forecastKeyResult } from "@/lib/forecast";
import type { Scope } from "@/lib/scope";

/**
 * Forecasts for every key result of the given objectives, keyed by key result
 * id. Objectives outside the workspace are ignored. Uses all of each key
 * result's check-ins, so the trend covers the whole period.
 */
export async function forecastsForObjectives(s: Scope, objectiveIds: string[]): Promise<Map<string, Forecast>> {
  const forecasts = new Map<string, Forecast>();
  if (objectiveIds.length === 0) return forecasts;
  const krs = await db
    .select({
      id: keyResult.id,
      startValue: keyResult.startValue,
      targetValue: keyResult.targetValue,
      unit: keyResult.unit,
      period: objective.period,
      kind: objective.kind,
    })
    .from(keyResult)
    .innerJoin(objective, eq(keyResult.objectiveId, objective.id))
    .where(and(eq(objective.workspaceId, s.workspaceId), inArray(objective.id, objectiveIds)));
  if (krs.length === 0) return forecasts;

  const rows = await db
    .select({ keyResultId: checkIn.keyResultId, value: checkIn.value, createdAt: checkIn.createdAt })
    .from(checkIn)
    .where(inArray(checkIn.keyResultId, krs.map((kr) => kr.id)))
    .orderBy(asc(checkIn.createdAt));
  const byKr = new Map<string, { value: number; createdAt: Date }[]>();
  for (const r of rows) {
    const list = byKr.get(r.keyResultId) ?? [];
    list.push(r);
    byKr.set(r.keyResultId, list);
  }

  for (const kr of krs) {
    forecasts.set(
      kr.id,
      forecastKeyResult({
        startValue: kr.startValue,
        targetValue: kr.targetValue,
        unit: kr.unit,
        checkIns: byKr.get(kr.id) ?? [],
        period: kr.period,
        successFraction: expectedProgress(kr.kind, 1),
      }),
    );
  }
  return forecasts;
}
