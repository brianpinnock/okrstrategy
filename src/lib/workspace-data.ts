import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  action,
  coreValue,
  focusOverride,
  invite,
  kpi,
  member,
  objective,
  strategyElement,
  user,
  weekReview,
  workspace,
} from "@/db/schema";
import { type DeletionPlan, planAccountDeletion } from "@/lib/account";
import type { Role } from "@/lib/roles";
import { INVITE_DAYS } from "@/lib/roles";

type Db = typeof db;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Workspaces a person belongs to, oldest first. */
export async function memberships(userId: string) {
  return db
    .select({ workspaceId: workspace.id, name: workspace.name, role: member.role })
    .from(member)
    .innerJoin(workspace, eq(member.workspaceId, workspace.id))
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt));
}

export async function createWorkspace(userId: string, name: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(workspace).values({ name }).returning({ id: workspace.id });
    await tx.insert(member).values({ workspaceId: row.id, userId, role: "owner" });
    return row.id;
  });
}

/** Namespace for the advisory lock below, so it can't collide with other locks. */
const PERSONAL_WORKSPACE_LOCK = 1;

/**
 * Gives someone who belongs to no workspace a personal one. Right after sign-up
 * the page and the header both ask at once, and each used to make one, so new
 * accounts could get two. A lock per person makes the second ask wait, then
 * find the first one's workspace.
 */
export async function ensurePersonalWorkspace(userId: string, name: string) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${PERSONAL_WORKSPACE_LOCK}, hashtext(${userId}))`);
    const existing = await tx.query.member.findFirst({ where: eq(member.userId, userId), columns: { id: true } });
    if (existing) return;
    const [row] = await tx.insert(workspace).values({ name }).returning({ id: workspace.id });
    await tx.insert(member).values({ workspaceId: row.id, userId, role: "owner" });
  });
}

export async function renameWorkspace(workspaceId: string, name: string) {
  await db.update(workspace).set({ name }).where(eq(workspace.id, workspaceId));
}

export async function listMembers(workspaceId: string) {
  return db
    .select({
      memberId: member.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      role: member.role,
      joinedAt: member.createdAt,
    })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(eq(member.workspaceId, workspaceId))
    .orderBy(asc(member.createdAt));
}

/** People in a workspace, for "who owns this" pickers. */
export async function memberOptions(workspaceId: string) {
  return db
    .select({ id: user.id, name: user.name })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(eq(member.workspaceId, workspaceId))
    .orderBy(asc(user.name));
}

export async function isMember(workspaceId: string, userId: string) {
  const row = await db.query.member.findFirst({
    where: and(eq(member.workspaceId, workspaceId), eq(member.userId, userId)),
    columns: { id: true },
  });
  return Boolean(row);
}

async function ownerCount(workspaceId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), eq(member.role, "owner")));
  return row?.n ?? 0;
}

export type MemberChange = "ok" | "not-found" | "last-owner";

/** Changes a member's role. A workspace always keeps at least one owner. */
export async function getMember(workspaceId: string, memberId: string) {
  return db.query.member.findFirst({
    where: and(eq(member.id, memberId), eq(member.workspaceId, workspaceId)),
    columns: { id: true, userId: true, role: true },
  });
}

export async function setRole(workspaceId: string, memberId: string, role: Role): Promise<MemberChange> {
  const row = await db.query.member.findFirst({
    where: and(eq(member.id, memberId), eq(member.workspaceId, workspaceId)),
    columns: { role: true },
  });
  if (!row) return "not-found";
  if (row.role === "owner" && role !== "owner" && (await ownerCount(workspaceId)) <= 1) return "last-owner";
  await db.update(member).set({ role }).where(eq(member.id, memberId));
  return "ok";
}

/**
 * Removes someone from a workspace. What they created stays: goals, KPIs and
 * check-ins belong to the workspace. Their weekly actions and reviews go.
 */
export async function removeMember(workspaceId: string, memberId: string): Promise<MemberChange> {
  const row = await db.query.member.findFirst({
    where: and(eq(member.id, memberId), eq(member.workspaceId, workspaceId)),
    columns: { role: true, userId: true },
  });
  if (!row) return "not-found";
  if (row.role === "owner" && (await ownerCount(workspaceId)) <= 1) return "last-owner";
  await db.transaction(async (tx) => {
    await tx.delete(member).where(eq(member.id, memberId));
    await tx.delete(action).where(and(eq(action.workspaceId, workspaceId), eq(action.ownerId, row.userId)));
    await tx
      .delete(weekReview)
      .where(and(eq(weekReview.workspaceId, workspaceId), eq(weekReview.ownerId, row.userId)));
  });
  return "ok";
}

/* ---------- Invitations ---------- */

export async function createInvite(
  workspaceId: string,
  createdById: string,
  data: { role: "admin" | "member"; note: string | null },
) {
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000);
  await db.insert(invite).values({ workspaceId, createdById, token, expiresAt, ...data });
  return token;
}

/** Open invitations: not used and not expired. */
export async function openInvites(workspaceId: string) {
  return db.query.invite.findMany({
    where: and(eq(invite.workspaceId, workspaceId), isNull(invite.acceptedAt), gt(invite.expiresAt, new Date())),
    columns: { id: true, token: true, role: true, note: true, expiresAt: true },
    orderBy: [desc(invite.createdAt)],
  });
}

export async function revokeInvite(workspaceId: string, inviteId: string) {
  await db.delete(invite).where(and(eq(invite.id, inviteId), eq(invite.workspaceId, workspaceId)));
}

/** An invitation that can still be used, with the workspace's name. */
export async function findInvite(token: string) {
  const row = await db.query.invite.findFirst({
    where: eq(invite.token, token),
    with: { workspace: { columns: { id: true, name: true } } },
  });
  if (!row || row.acceptedAt || row.expiresAt <= new Date()) return null;
  return row;
}

export type AcceptResult = { ok: true; workspaceId: string } | { ok: false; error: string };

export async function acceptInvite(token: string, userId: string): Promise<AcceptResult> {
  const row = await findInvite(token);
  if (!row) return { ok: false, error: "This invitation has expired or has already been used." };
  if (await isMember(row.workspaceId, userId)) return { ok: true, workspaceId: row.workspaceId };
  await db.transaction(async (tx) => {
    await tx.insert(member).values({ workspaceId: row.workspaceId, userId, role: row.role });
    await tx
      .update(invite)
      .set({ acceptedById: userId, acceptedAt: new Date() })
      .where(eq(invite.id, row.id));
  });
  return { ok: true, workspaceId: row.workspaceId };
}

/* ---------- Deleting an account ---------- */

async function deletionPlanWith(q: Db | Tx, userId: string): Promise<DeletionPlan> {
  const mine = await q.select({ workspaceId: member.workspaceId }).from(member).where(eq(member.userId, userId));
  const ids = mine.map((m) => m.workspaceId);
  if (ids.length === 0) return planAccountDeletion([]);
  const [workspaces, others] = await Promise.all([
    q.select({ id: workspace.id, name: workspace.name }).from(workspace).where(inArray(workspace.id, ids)),
    q
      .select({ workspaceId: member.workspaceId, userId: user.id, name: user.name, role: member.role })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .where(and(inArray(member.workspaceId, ids), ne(member.userId, userId)))
      .orderBy(asc(member.createdAt)),
  ]);
  return planAccountDeletion(
    workspaces.map((w) => ({
      workspaceId: w.id,
      name: w.name,
      others: others.filter((o) => o.workspaceId === w.id),
    })),
  );
}

/** What deleting this person's account would do to each of their workspaces. */
export function accountDeletionPlan(userId: string) {
  return deletionPlanWith(db, userId);
}

/**
 * Deletes an account. Workspaces only they are in go with it. In shared ones,
 * what they own passes to another owner, and their check-ins and KPI readings
 * stay without an author; their weekly plans, memberships and sessions go.
 * Refused, changing nothing, while they are the only owner of a shared workspace.
 */
export async function deleteAccount(userId: string): Promise<{ ok: true } | { ok: false; blocked: string[] }> {
  return db.transaction(async (tx) => {
    const plan = await deletionPlanWith(tx, userId);
    if (plan.blocked.length > 0) return { ok: false, blocked: plan.blocked.map((w) => w.name) };
    for (const h of plan.handOver) {
      for (const table of [objective, coreValue, strategyElement, kpi, focusOverride]) {
        await tx
          .update(table)
          .set({ ownerId: h.toUserId })
          .where(and(eq(table.workspaceId, h.workspaceId), eq(table.ownerId, userId)));
      }
    }
    const solo = plan.deleteWorkspaces.map((w) => w.workspaceId);
    if (solo.length > 0) await tx.delete(workspace).where(inArray(workspace.id, solo));
    await tx.delete(user).where(eq(user.id, userId));
    return { ok: true };
  });
}
