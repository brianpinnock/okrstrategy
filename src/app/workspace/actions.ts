"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/objectives/actions";
import { auth } from "@/lib/auth";
import { type Role, canAssign, canManage } from "@/lib/roles";
import { WORKSPACE_COOKIE, getCurrent, getCurrentUser } from "@/lib/session";
import * as ws from "@/lib/workspace-data";

async function current() {
  const c = await getCurrent();
  if (!c) redirect("/sign-in");
  return c;
}

async function rememberWorkspace(workspaceId: string) {
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

/** Everything shown depends on the workspace, so refresh the lot. */
function refreshAll() {
  revalidatePath("/", "layout");
}

const name = z.string().trim().min(2, "Name the workspace").max(80, "Keep it under 80 characters");

export async function switchWorkspaceAction(formData: FormData) {
  const c = await current();
  const id = String(formData.get("workspaceId") ?? "");
  if (!c.workspaces.some((w) => w.workspaceId === id)) return;
  await rememberWorkspace(id);
  refreshAll();
  redirect("/dashboard");
}

export async function createWorkspaceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await current();
  const parsed = name.safeParse(formData.get("name"));
  if (!parsed.success) return { fieldErrors: { name: [parsed.error.issues[0].message] } };
  const id = await ws.createWorkspace(c.userId, parsed.data);
  await rememberWorkspace(id);
  refreshAll();
  redirect("/workspace");
}

export async function renameWorkspaceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await current();
  if (!canManage(c.role)) return { error: "Only owners and admins can rename the workspace" };
  const parsed = name.safeParse(formData.get("name"));
  if (!parsed.success) return { fieldErrors: { name: [parsed.error.issues[0].message] } };
  await ws.renameWorkspace(c.workspaceId, parsed.data);
  refreshAll();
  return { savedAt: Date.now() };
}

const inviteSchema = z.object({
  role: z.enum(["admin", "member"]),
  note: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v ? v : null)),
});

export async function createInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await current();
  if (!canManage(c.role)) return { error: "Only owners and admins can invite people" };
  const parsed = inviteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Choose a role" };
  await ws.createInvite(c.workspaceId, c.userId, parsed.data);
  revalidatePath("/workspace");
  return { savedAt: Date.now() };
}

export async function revokeInviteAction(formData: FormData) {
  const c = await current();
  if (!canManage(c.role)) return;
  await ws.revokeInvite(c.workspaceId, String(formData.get("inviteId") ?? ""));
  revalidatePath("/workspace");
}

export async function setRoleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await current();
  const target = await ws.getMember(c.workspaceId, String(formData.get("memberId") ?? ""));
  const role = z.enum(["owner", "admin", "member"]).safeParse(formData.get("role"));
  if (!target || !role.success) return { error: "Couldn't find that member" };
  if (!canAssign(c.role, target.role, role.data as Role)) {
    return { error: "You can't make that change. Only owners can add or remove owners." };
  }
  const result = await ws.setRole(c.workspaceId, target.id, role.data);
  if (result === "last-owner") return { error: "A workspace needs at least one owner" };
  refreshAll();
  return { savedAt: Date.now() };
}

export async function removeMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await current();
  const target = await ws.getMember(c.workspaceId, String(formData.get("memberId") ?? ""));
  if (!target) return { error: "Couldn't find that member" };
  const self = target.userId === c.userId;
  const allowed = self || (canManage(c.role) && (target.role !== "owner" || c.role === "owner"));
  if (!allowed) return { error: "You can't remove this person" };
  const result = await ws.removeMember(c.workspaceId, target.id);
  if (result === "last-owner") {
    return { error: "A workspace needs at least one owner. Make someone else an owner first." };
  }
  refreshAll();
  if (self) redirect("/dashboard");
  return { savedAt: Date.now() };
}

export async function acceptInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  const token = String(formData.get("token") ?? "");
  if (!user) redirect(`/sign-in?next=/join/${encodeURIComponent(token)}`);
  const result = await ws.acceptInvite(token, user.id);
  if (!result.ok) return { error: result.error };
  await rememberWorkspace(result.workspaceId);
  refreshAll();
  redirect("/dashboard");
}

/** Deletes the signed-in person's account, after they confirm their password. */
export async function deleteAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const password = String(formData.get("password") ?? "");
  if (!password) return { fieldErrors: { password: ["Enter your password to confirm"] } };
  const requestHeaders = await headers();
  try {
    await auth.api.verifyPassword({ body: { password }, headers: requestHeaders });
  } catch {
    return { fieldErrors: { password: ["That password isn't right"] } };
  }
  const result = await ws.deleteAccount(user.id);
  if (!result.ok) {
    return {
      error: `You're the only owner of ${result.blocked.join(", ")}. Make someone else an owner first, or remove the other people.`,
    };
  }
  // The session went with the account; this clears its cookie.
  await auth.api.signOut({ headers: requestHeaders }).catch(() => {});
  (await cookies()).delete(WORKSPACE_COOKIE);
  redirect("/");
}
