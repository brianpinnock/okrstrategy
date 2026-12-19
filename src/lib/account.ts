import type { Role } from "@/lib/roles";

/** One of the person's workspaces, with everyone else in it (earliest joined first). */
export type MembershipForDeletion = {
  workspaceId: string;
  name: string;
  others: { userId: string; name: string; role: Role }[];
};

export type DeletionPlan = {
  /** Only this person is in it: the workspace and everything in it goes. */
  deleteWorkspaces: { workspaceId: string; name: string }[];
  /** Shared: what they own (objectives, KPIs, values, strategy) passes to another owner. */
  handOver: { workspaceId: string; name: string; toUserId: string; toName: string }[];
  /** Shared, and they are its only owner: someone else must be made an owner first. */
  blocked: { workspaceId: string; name: string }[];
};

/**
 * What deleting an account does to each workspace the person is in. A shared
 * workspace keeps its work: it is handed to the longest-standing other owner.
 * A workspace always keeps an owner, so if no one else owns it, deleting waits.
 */
export function planAccountDeletion(memberships: MembershipForDeletion[]): DeletionPlan {
  const plan: DeletionPlan = { deleteWorkspaces: [], handOver: [], blocked: [] };
  for (const m of memberships) {
    const { workspaceId, name } = m;
    if (m.others.length === 0) {
      plan.deleteWorkspaces.push({ workspaceId, name });
      continue;
    }
    const heir = m.others.find((o) => o.role === "owner");
    if (heir) plan.handOver.push({ workspaceId, name, toUserId: heir.userId, toName: heir.name });
    else plan.blocked.push({ workspaceId, name });
  }
  return plan;
}
