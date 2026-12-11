"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/objectives/actions";
import { addActionFor } from "@/lib/actions-data";
import { grokEnabled, writeMeetingBrief } from "@/lib/grok";
import { commitmentSummary, meetingBriefInput, meetingBriefSchema } from "@/lib/meeting";
import { agenda, saveMeetingBrief, saveMeetingNotes, startMeeting } from "@/lib/meeting-data";
import { currentPeriod } from "@/lib/progress";
import { createRateLimiter } from "@/lib/rate-limit";
import { getCurrent } from "@/lib/session";
import { teamInWorkspace, teamOptions } from "@/lib/team-data";
import { ACTION_LIMIT, isoWeek } from "@/lib/week";

async function signedInUser() {
  const user = await getCurrent();
  if (!user) redirect("/sign-in");
  return user;
}

function refresh() {
  for (const path of ["/meeting", "/week", "/dashboard"]) revalidatePath(path);
}

/** "workspace" for the whole workspace, otherwise a team id in this workspace; undefined if it isn't one. */
async function teamFrom(workspaceId: string, value: FormDataEntryValue | string | null) {
  const v = typeof value === "string" ? value : "";
  const teamId = !v || v === "workspace" ? null : v;
  return (await teamInWorkspace(workspaceId, teamId)) ? teamId : undefined;
}

const blankToNull = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

export async function startMeetingAction(formData: FormData) {
  const user = await signedInUser();
  const teamId = await teamFrom(user.workspaceId, formData.get("team"));
  if (teamId === undefined) return;
  await startMeeting(user, teamId, isoWeek());
  refresh();
}

const notesSchema = z.object({
  attendees: z.string().max(1000, "Keep it under 1,000 characters").optional().transform(blankToNull),
  notes: z.string().max(8000, "Keep the notes under 8,000 characters").optional().transform(blankToNull),
});

export async function saveMeetingNotesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const teamId = await teamFrom(user.workspaceId, formData.get("team"));
  if (teamId === undefined) return { error: "That team no longer exists." };
  const parsed = notesSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  await saveMeetingNotes(user, teamId, isoWeek(), parsed.data);
  refresh();
  return { savedAt: Date.now() };
}

const commitmentSchema = z.object({
  ownerId: z.string().min(1, "Pick a person"),
  text: z.string().trim().min(3, "Describe the action").max(300, "Keep it under 300 characters"),
  keyResultId: z.string().optional().transform(blankToNull),
});

/** Adds a commitment for this week to one person's plan, with the same limit as their own page. */
export async function addCommitmentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const parsed = commitmentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return {
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
      values: { text: String(formData.get("text") ?? ""), keyResultId: String(formData.get("keyResultId") ?? "") },
    };
  }
  const { ownerId, ...data } = parsed.data;
  const result = await addActionFor(user, ownerId, { ...data, week: isoWeek() });
  if (result === "limit") {
    return {
      error: `They already have ${ACTION_LIMIT} open actions this week. Finish, move or drop one first.`,
      values: { text: data.text, keyResultId: data.keyResultId ?? "" },
    };
  }
  if (result === "bad-key-result") return { error: "Pick a key result from the list" };
  if (result === "bad-owner") return { error: "Pick someone in this workspace" };
  refresh();
  return { savedAt: Date.now() };
}

/* ---------- Agenda notes from Grok ---------- */

export type MeetingBriefResult = { error?: string; savedAt?: number };

const allowMeetingBrief = createRateLimiter(10, 60 * 60 * 1000);

/** Asks Grok for a short read of the agenda and discussion questions, saved on this week's meeting. */
export async function writeMeetingBriefAction(team: string): Promise<MeetingBriefResult> {
  const user = await signedInUser();
  if (!grokEnabled()) return { error: "Grok is not set up on this server." };
  const teamId = await teamFrom(user.workspaceId, team);
  if (teamId === undefined) return { error: "That team no longer exists." };
  const teamName = teamId === null ? "Whole workspace" : (await teamOptions(user.workspaceId)).find((t) => t.id === teamId)?.name;

  const week = isoWeek();
  const period = currentPeriod();
  const a = await agenda(user, teamId, week, period);
  if (a.scoreboard.length === 0 && a.kpis.length === 0 && a.openIssues.length === 0) {
    return { error: "There are no objectives, KPIs or issues for this team yet, so there is nothing to read." };
  }
  if (!allowMeetingBrief(user.workspaceId)) {
    return { error: "This workspace has had 10 agenda drafts this hour. Try again later." };
  }

  const commitments = commitmentSummary(a.people, a.lastWeek, a.thisWeek);
  const total = commitments.reduce((n, r) => n + r.total, 0);
  const input = meetingBriefInput({
    teamName: teamName ?? "Team",
    week,
    period,
    completion: total ? { done: commitments.reduce((n, r) => n + r.done, 0), total } : null,
    objectives: a.scoreboard.map((o) => ({
      title: o.title,
      progress: o.progress,
      tone: o.status.tone,
      reasons: o.status.reasons,
    })),
    kpis: a.kpis.map((k) => ({ name: k.name, status: k.summary.status })),
    attention: a.attention,
    issues: a.openIssues,
  });

  try {
    const brief = meetingBriefSchema.parse(await writeMeetingBrief(input));
    await saveMeetingBrief(user, teamId, week, JSON.stringify(brief));
  } catch (error) {
    console.error("Grok meeting brief failed", error);
    return { error: "Grok couldn't draft the notes right now. Please try again." };
  }
  revalidatePath("/meeting");
  return { savedAt: Date.now() };
}
