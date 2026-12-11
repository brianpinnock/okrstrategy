import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { kpiBrief } from "@/db/schema";
import { type BriefKpi, type KpiBrief, briefInput, parseStoredBrief } from "@/lib/kpi-brief";
import type { Scope } from "@/lib/scope";

export function fingerprint(kpis: BriefKpi[]): string {
  const { fingerprintSource } = briefInput(kpis, "");
  return createHash("sha256").update(fingerprintSource).digest("hex");
}

export type StoredBrief = {
  brief: KpiBrief;
  fingerprint: string;
  writtenAt: Date;
  writtenBy: string | null;
};

export async function getBrief(s: Scope): Promise<StoredBrief | null> {
  const row = await db.query.kpiBrief.findFirst({
    where: eq(kpiBrief.workspaceId, s.workspaceId),
    with: { createdBy: { columns: { name: true } } },
  });
  if (!row) return null;
  const brief = parseStoredBrief(row.content);
  if (!brief) return null;
  return { brief, fingerprint: row.fingerprint, writtenAt: row.updatedAt, writtenBy: row.createdBy?.name ?? null };
}

/** Saves a new brief for the workspace, replacing the last one. */
export async function saveBrief(s: Scope, brief: KpiBrief, print: string) {
  const content = JSON.stringify(brief);
  await db
    .insert(kpiBrief)
    .values({ workspaceId: s.workspaceId, createdById: s.userId, fingerprint: print, content })
    .onConflictDoUpdate({
      target: kpiBrief.workspaceId,
      set: { createdById: s.userId, fingerprint: print, content, updatedAt: new Date() },
    });
}

export async function deleteBrief(s: Scope) {
  await db.delete(kpiBrief).where(eq(kpiBrief.workspaceId, s.workspaceId));
}
