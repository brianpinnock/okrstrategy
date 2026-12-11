"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/objectives/actions";
import { canManage } from "@/lib/roles";
import { getCurrent } from "@/lib/session";
import * as teams from "@/lib/team-data";

async function current() {
  const c = await getCurrent();
  if (!c) redirect("/sign-in");
  return c;
}

function refresh() {
  for (const path of ["/people", "/dashboard", "/kpis", "/candidates"]) revalidatePath(path);
  revalidatePath("/objectives/[id]", "page");
}

const teamSchema = z.object({
  name: z.string().trim().min(2, "Name the team").max(60, "Keep it under 60 characters"),
  purpose: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => (v ? v : null)),
});

export async function createTeamAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await current();
  if (!canManage(c.role)) return { error: "Only owners and admins can create teams" };
  const parsed = teamSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: { name: String(formData.get("name") ?? "") } };
  }
  await teams.createTeam(c.workspaceId, parsed.data);
  refresh();
  return { savedAt: Date.now() };
}

/** Owners, admins and the team's own leads can change a team's people and details. */
async function canEditTeam(c: Awaited<ReturnType<typeof current>>, teamId: string) {
  return canManage(c.role) || (await teams.isLead(c, teamId));
}

export async function updateTeamAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await current();
  const teamId = String(formData.get("teamId") ?? "");
  if (!(await canEditTeam(c, teamId))) return { error: "Only admins and the team's leads can change it" };
  const parsed = teamSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  await teams.updateTeam(c.workspaceId, teamId, parsed.data);
  refresh();
  return { savedAt: Date.now() };
}

export async function deleteTeamAction(formData: FormData) {
  const c = await current();
  if (!canManage(c.role)) return;
  await teams.deleteTeam(c.workspaceId, String(formData.get("teamId") ?? ""));
  refresh();
}

export async function addTeamMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await current();
  const teamId = String(formData.get("teamId") ?? "");
  if (!(await canEditTeam(c, teamId))) return { error: "Only admins and the team's leads can add people" };
  const ok = await teams.addTeamMember(c.workspaceId, teamId, String(formData.get("userId") ?? ""));
  if (!ok) return { error: "Pick someone from the list" };
  refresh();
  return { savedAt: Date.now() };
}

export async function removeTeamMemberAction(formData: FormData) {
  const c = await current();
  const row = await teams.getTeamMember(c.workspaceId, String(formData.get("teamMemberId") ?? ""));
  if (!row) return;
  if (row.userId !== c.userId && !(await canEditTeam(c, row.teamId))) return;
  await teams.removeTeamMember(c.workspaceId, row.id);
  refresh();
}

export async function setLeadAction(formData: FormData) {
  const c = await current();
  const row = await teams.getTeamMember(c.workspaceId, String(formData.get("teamMemberId") ?? ""));
  if (!row || !canManage(c.role)) return;
  await teams.setLead(c.workspaceId, row.id, !row.isLead);
  refresh();
}
