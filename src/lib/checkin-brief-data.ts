import "server-only";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { checkIn, checkinBrief, keyResult, objective } from "@/db/schema";
import {
  type BriefObjective,
  type CheckinBrief,
  checkinBriefInput,
  parseStoredCheckinBrief,
  scopeKey,
} from "@/lib/checkin-brief";
import type { Scope } from "@/lib/scope";

/** The active quarterly objectives of one team (or none) in a period, with their check-ins. */
export async function briefObjectives(s: Scope, teamId: string | null, period: string): Promise<BriefObjective[]> {
  return db.query.objective.findMany({
    where: and(
      eq(objective.workspaceId, s.workspaceId),
      eq(objective.status, "active"),
      eq(objective.level, "quarterly"),
      eq(objective.period, period),
      teamId ? eq(objective.teamId, teamId) : isNull(objective.teamId),
    ),
    orderBy: [desc(objective.isTopPriority), asc(objective.createdAt)],
    columns: { id: true, title: true, kind: true, isTopPriority: true },
    with: {
      owner: { columns: { name: true } },
      keyResults: {
        orderBy: [asc(keyResult.createdAt)],
        columns: { title: true, startValue: true, targetValue: true, currentValue: true, unit: true },
        with: {
          checkIns: {
            columns: { value: true, confidence: true, note: true, createdAt: true },
            orderBy: [desc(checkIn.createdAt)],
            limit: 8,
          },
        },
      },
    },
  });
}

export function checkinFingerprint(objectives: BriefObjective[], period: string): string {
  const { fingerprintSource } = checkinBriefInput(objectives, period, "", new Date(0));
  return createHash("sha256").update(fingerprintSource).digest("hex");
}

export type StoredCheckinBrief = {
  brief: CheckinBrief;
  fingerprint: string;
  writtenAt: Date;
  writtenBy: string | null;
};

export async function getCheckinBrief(
  s: Scope,
  teamId: string | null,
  period: string,
): Promise<StoredCheckinBrief | null> {
  const row = await db.query.checkinBrief.findFirst({
    where: and(
      eq(checkinBrief.workspaceId, s.workspaceId),
      eq(checkinBrief.scopeKey, scopeKey(teamId)),
      eq(checkinBrief.period, period),
    ),
    with: { createdBy: { columns: { name: true } } },
  });
  if (!row) return null;
  const brief = parseStoredCheckinBrief(row.content);
  if (!brief) return null;
  return { brief, fingerprint: row.fingerprint, writtenAt: row.updatedAt, writtenBy: row.createdBy?.name ?? null };
}

export async function saveCheckinBrief(
  s: Scope,
  teamId: string | null,
  period: string,
  brief: CheckinBrief,
  print: string,
) {
  const content = JSON.stringify(brief);
  await db
    .insert(checkinBrief)
    .values({ workspaceId: s.workspaceId, scopeKey: scopeKey(teamId), period, createdById: s.userId, fingerprint: print, content })
    .onConflictDoUpdate({
      target: [checkinBrief.workspaceId, checkinBrief.scopeKey, checkinBrief.period],
      set: { createdById: s.userId, fingerprint: print, content, updatedAt: new Date() },
    });
}
