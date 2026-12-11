"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState, ReviewResult } from "@/app/objectives/actions";
import { challengeInput, decideProblems } from "@/lib/decision";
import * as decisions from "@/lib/decision-data";
import { challengeDecision, grokEnabled } from "@/lib/grok";
import { isDateCode } from "@/lib/kpi";
import { createRateLimiter } from "@/lib/rate-limit";
import { getCurrent } from "@/lib/session";

async function signedInUser() {
  const user = await getCurrent();
  if (!user) redirect("/sign-in");
  return user;
}

function refresh(id?: string, objectiveId?: string | null) {
  for (const path of ["/decisions", "/dashboard"]) revalidatePath(path);
  if (id) revalidatePath(`/decisions/${id}`);
  else revalidatePath("/decisions/[id]", "page");
  if (objectiveId) revalidatePath(`/objectives/${objectiveId}`);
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

const optionalDate = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || isDateCode(v), "Pick a date");

const decisionSchema = z.object({
  title: z.string().trim().min(3, "Say what is being decided").max(200, "Keep the title under 200 characters"),
  context: text(4000),
  options: text(4000),
  choice: text(4000),
  consequences: text(4000),
  expected: text(2000),
  confidence: z
    .string()
    .optional()
    .transform((v) => (v ? Number(v) : null))
    .pipe(z.number().int().min(1).max(10).nullable()),
  reversibility: z.enum(["two_way", "one_way"], { error: "Choose whether it is easy or hard to reverse" }),
  dissent: text(2000),
  deciderId: text(100),
  objectiveId: text(100),
  reviewOn: optionalDate,
  supersedesId: text(100),
});

export async function saveDecisionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const id = String(formData.get("decisionId") ?? "");
  const parsed = decisionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: submittedValues(formData) };
  }
  const { supersedesId, ...data } = parsed.data;
  if (id) {
    if (!(await decisions.updateProposal(user, id, data))) {
      return { error: "Couldn't save: it may already be decided.", values: submittedValues(formData) };
    }
    refresh(id, data.objectiveId);
    return { savedAt: Date.now() };
  }
  const newId = await decisions.createDecision(user, { ...data, supersedesId });
  if (!newId) {
    return { error: "Pick the decider and objective from the lists", values: submittedValues(formData) };
  }
  refresh(newId, data.objectiveId);
  redirect(`/decisions/${newId}`);
}

export type DecideState = { problems?: string[] };

export async function decideAction(_prev: DecideState, formData: FormData): Promise<DecideState> {
  const user = await signedInUser();
  const id = String(formData.get("decisionId") ?? "");
  const d = await decisions.getDecision(user, id);
  if (!d || d.status !== "proposed") return { problems: ["This decision can no longer be decided."] };
  const problems = decideProblems(d);
  if (problems.length > 0) return { problems };
  await decisions.markDecided(user, id);
  refresh(id, d.objectiveId);
  if (d.supersedesId) revalidatePath(`/decisions/${d.supersedesId}`);
  return {};
}

export async function withdrawAction(formData: FormData) {
  const user = await signedInUser();
  const id = String(formData.get("decisionId") ?? "");
  if (formData.get("reopen") === "1") await decisions.reopenProposal(user, id);
  else await decisions.withdraw(user, id);
  refresh(id);
}

export async function deleteDecisionAction(formData: FormData) {
  const user = await signedInUser();
  await decisions.deleteProposal(user, String(formData.get("decisionId") ?? ""));
  refresh();
  redirect("/decisions");
}

const reviewSchema = z.object({
  decisionId: z.string().min(1),
  quality: z.enum(["good", "mixed", "poor"], { error: "Judge the decision itself" }),
  outcome: z.enum(["good", "mixed", "poor"], { error: "Say how it turned out" }),
  notes: text(2000),
});

export async function reviewDecisionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const parsed = reviewSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: submittedValues(formData) };
  }
  const { decisionId, ...review } = parsed.data;
  if (!(await decisions.saveReview(user, decisionId, review))) return { error: "Only decided records can be reviewed." };
  refresh(decisionId);
  return { savedAt: Date.now() };
}

export async function setReviewOnAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const id = String(formData.get("decisionId") ?? "");
  const parsed = optionalDate.safeParse(formData.get("reviewOn") ?? undefined);
  if (!parsed.success) return { fieldErrors: { reviewOn: ["Pick a date"] } };
  await decisions.setReviewOn(user, id, parsed.data);
  refresh(id);
  return { savedAt: Date.now() };
}

/* ---------- Challenge from Grok ---------- */

const allowChallenge = createRateLimiter(10, 60 * 60 * 1000);

export async function challengeDecisionAction(id: string): Promise<ReviewResult> {
  const user = await signedInUser();
  if (!grokEnabled()) return { error: "Grok is not set up on this server." };
  const d = await decisions.getDecision(user, id);
  if (!d) return { error: "Couldn't find that decision." };
  if (!d.context?.trim() && !d.choice?.trim() && !d.options?.trim()) {
    return { error: "Write the context, the options or the decision first, so there is something to challenge." };
  }
  if (!allowChallenge(user.userId)) return { error: "You've used your 10 challenges for this hour. Try again later." };
  try {
    return { review: await challengeDecision(challengeInput(d, d.objective?.title ?? null)) };
  } catch (error) {
    console.error("Grok decision challenge failed", error);
    return { error: "Grok couldn't challenge this right now. Please try again." };
  }
}
