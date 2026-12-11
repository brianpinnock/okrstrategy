/** Workspace roles and what each may do. */

export type Role = "owner" | "admin" | "member";

/** How long an invitation link stays valid. */
export const INVITE_DAYS = 7;

export const roleLabel: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

export const roleHint: Record<Role, string> = {
  owner: "Everything admins can do, plus adding and removing owners",
  admin: "Invites and removes people, renames the workspace",
  member: "Works on strategy, goals, KPIs and their own week",
};

/** Owners and admins manage people and settings. */
export function canManage(role: Role): boolean {
  return role === "owner" || role === "admin";
}

/** Only owners can make or unmake owners. */
export function canAssign(actor: Role, from: Role, to: Role): boolean {
  if (!canManage(actor)) return false;
  if (from === "owner" || to === "owner") return actor === "owner";
  return true;
}
