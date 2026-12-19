import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@/lib/roles";
import type { Scope } from "@/lib/scope";
import { ensurePersonalWorkspace, memberships } from "@/lib/workspace-data";
import { auth } from "./auth";

export type CurrentUser = { id: string; name: string; email: string };

/** The workspace picked in the switcher; checked against membership on every request. */
export const WORKSPACE_COOKIE = "okr_workspace";

/** The signed-in user, or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const result = await auth.api.getSession({ headers: await headers() });
  if (!result) return null;
  const { id, name, email } = result.user;
  return { id, name, email };
}

/** The signed-in user; sends visitors who are not signed in to the sign-in page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}

export type Current = CurrentUser &
  Scope & {
    role: Role;
    workspaceName: string;
    workspaces: { workspaceId: string; name: string; role: Role }[];
  };

/**
 * The signed-in user and the workspace they are working in: the one picked
 * in the switcher if they still belong to it, otherwise their first. Someone
 * with no workspace at all (a new account) gets a personal one.
 */
export async function getCurrent(): Promise<Current | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  let workspaces = await memberships(user.id);
  if (workspaces.length === 0) {
    await ensurePersonalWorkspace(user.id, `${user.name}’s workspace`);
    workspaces = await memberships(user.id);
  }
  const picked = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const current = workspaces.find((w) => w.workspaceId === picked) ?? workspaces[0];
  return {
    ...user,
    userId: user.id,
    workspaceId: current.workspaceId,
    workspaceName: current.name,
    role: current.role,
    workspaces,
  };
}

export async function requireCurrent(): Promise<Current> {
  const current = await getCurrent();
  if (!current) redirect("/sign-in");
  return current;
}
