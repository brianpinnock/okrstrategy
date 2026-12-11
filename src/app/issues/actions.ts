"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/objectives/actions";
import * as issues from "@/lib/issue-data";
import { parseLinkKey } from "@/lib/meeting";
import { getCurrent } from "@/lib/session";

async function signedInUser() {
  const user = await getCurrent();
  if (!user) redirect("/sign-in");
  return user;
}

function refresh(id?: string) {
  for (const path of ["/issues", "/meeting"]) revalidatePath(path);
  if (id) revalidatePath(`/issues/${id}`);
}

function submittedValues(formData: FormData) {
  const values: Record<string, string> = {};
  formData.forEach((value, key) => {
    if (typeof value === "string" && !key.startsWith("$")) values[key] = value;
  });
  return values;
}

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

/** "workspace" (or nothing) for the whole workspace, otherwise a team id. */
const teamField = z
  .string()
  .optional()
  .transform((v) => (!v || v === "workspace" ? null : v));

const issueSchema = z.object({
  title: z.string().trim().min(3, "Say what the issue is").max(200, "Keep the title under 200 characters"),
  detail: text(4000),
  team: teamField,
  ownerId: text(100),
  link: z
    .string()
    .optional()
    .transform((v) => parseLinkKey(v)),
});

export async function saveIssueAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const id = String(formData.get("issueId") ?? "");
  const parsed = issueSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: submittedValues(formData) };
  }
  const { team, ...rest } = parsed.data;
  const data = { ...rest, teamId: team };
  if (id) {
    if (!(await issues.updateIssue(user, id, data))) {
      return { error: "Couldn't save. Pick the team, owner and link from the lists.", values: submittedValues(formData) };
    }
    refresh(id);
    return { savedAt: Date.now() };
  }
  const newId = await issues.createIssue(user, data);
  if (!newId) return { error: "Pick the team, owner and link from the lists.", values: submittedValues(formData) };
  refresh(newId);
  return { savedAt: Date.now() };
}

/** One click from the meeting's "Needs attention" list. Does nothing if it is already on the list. */
export async function raiseIssueAction(formData: FormData) {
  const user = await signedInUser();
  const parsed = z
    .object({ title: z.string().trim().min(3).max(200), team: teamField, link: z.string().optional() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const link = parseLinkKey(parsed.data.link);
  if (link && (await issues.openIssueFor(user, parsed.data.team, link))) return;
  await issues.createIssue(user, { title: parsed.data.title, detail: null, teamId: parsed.data.team, ownerId: null, link });
  refresh();
}

const solveSchema = z.object({
  issueId: z.string().min(1),
  resolution: z
    .string()
    .trim()
    .min(3, "Write down what you decided")
    .max(2000, "Keep it under 2,000 characters"),
});

export async function solveIssueAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const parsed = solveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: submittedValues(formData) };
  }
  if (!(await issues.solveIssue(user, parsed.data.issueId, parsed.data.resolution))) {
    return { error: "This issue is already solved." };
  }
  refresh(parsed.data.issueId);
  return { savedAt: Date.now() };
}

const idOf = (formData: FormData) => String(formData.get("issueId") ?? "");

export async function reopenIssueAction(formData: FormData) {
  const user = await signedInUser();
  await issues.reopenIssue(user, idOf(formData));
  refresh(idOf(formData));
}

export async function rankIssueAction(formData: FormData) {
  const user = await signedInUser();
  const direction = formData.get("direction");
  if (direction !== "up" && direction !== "down" && direction !== "top") return;
  await issues.rankIssue(user, idOf(formData), direction);
  refresh();
}

export async function deleteIssueAction(formData: FormData) {
  const user = await signedInUser();
  const issue = await issues.getIssue(user, idOf(formData));
  await issues.deleteIssue(user, idOf(formData));
  refresh();
  redirect(`/issues?team=${issue?.teamId ?? "workspace"}`);
}
