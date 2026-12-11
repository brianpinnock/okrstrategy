"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState, ReviewResult } from "@/app/objectives/actions";
import { grokEnabled, reviewStrategy, suggestPremortemReasons } from "@/lib/grok";
import { isDateCode } from "@/lib/kpi";
import { getObjective } from "@/lib/okr";
import { createRateLimiter } from "@/lib/rate-limit";
import { PREMORTEM_REASON_LIMIT, RISK_TITLE_MAX, parseReasons, premortemInput } from "@/lib/risk";
import * as risks from "@/lib/risk-data";
import { getCurrent } from "@/lib/session";
import { strategyReviewInput } from "@/lib/strategy-check";
import { loadCheckInput } from "@/lib/strategy-check-data";

async function signedInUser() {
  const user = await getCurrent();
  if (!user) redirect("/sign-in");
  return user;
}

function refresh(objectiveId?: string | null) {
  for (const path of ["/risks", "/strategy/check", "/dashboard"]) revalidatePath(path);
  revalidatePath("/risks/[id]", "page");
  revalidatePath("/premortems/[id]", "page");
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

/** A 1 to 5 score from a select; blank means not scored. */
const scale = z
  .string()
  .optional()
  .transform((v) => (v ? Number(v) : null))
  .pipe(z.number().int().min(1).max(5).nullable());

const riskSchema = z.object({
  title: z.string().trim().min(3, "Say what could go wrong").max(RISK_TITLE_MAX, `Keep it under ${RISK_TITLE_MAX} characters`),
  detail: text(2000),
  objectiveId: text(100),
  ownerId: text(100),
  likelihood: scale,
  impact: scale,
  response: z
    .enum(["reduce", "avoid", "share", "accept", ""])
    .optional()
    .transform((v) => (v ? v : null)),
  mitigation: text(2000),
  reviewOn: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || isDateCode(v), "Pick a date"),
});

export async function saveRiskAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const id = String(formData.get("riskId") ?? "");
  const parsed = riskSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: submittedValues(formData) };
  }
  if (id) {
    if (!(await risks.updateRisk(user, id, parsed.data))) {
      return { error: "Couldn't save that risk", values: submittedValues(formData) };
    }
    refresh(parsed.data.objectiveId);
    return { savedAt: Date.now() };
  }
  const newId = await risks.createRisk(user, parsed.data);
  if (!newId) return { error: "Pick the objective and owner from the lists", values: submittedValues(formData) };
  refresh(parsed.data.objectiveId);
  redirect(`/risks/${newId}`);
}

export async function setRiskStatusAction(formData: FormData) {
  const user = await signedInUser();
  const id = String(formData.get("riskId") ?? "");
  const status = z.enum(["open", "closed", "happened"]).safeParse(formData.get("status"));
  if (!status.success) return;
  await risks.setRiskStatus(user, id, status.data);
  refresh(String(formData.get("objectiveId") ?? "") || null);
}

export async function deleteRiskAction(formData: FormData) {
  const user = await signedInUser();
  const row = await risks.deleteRisk(user, String(formData.get("riskId") ?? ""));
  refresh(row?.objectiveId);
  redirect(row?.objectiveId ? `/objectives/${row.objectiveId}` : "/risks");
}

/* ---------- Pre-mortems ---------- */

const premortemSchema = z.object({
  objectiveId: z.string().min(1),
  participants: text(300),
  reasons: z
    .string()
    .transform(parseReasons)
    .pipe(
      z
        .array(z.string())
        .min(1, "Write at least one reason, one per line")
        .max(PREMORTEM_REASON_LIMIT, `Keep it to the ${PREMORTEM_REASON_LIMIT} strongest reasons`),
    ),
});

export async function createPremortemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const parsed = premortemSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: submittedValues(formData) };
  }
  const { objectiveId, ...data } = parsed.data;
  const id = await risks.createPremortem(user, objectiveId, data);
  if (!id) return { error: "Couldn't find that objective" };
  refresh(objectiveId);
  redirect(`/premortems/${id}`);
}

const scoresSchema = z.array(
  z.object({ id: z.string().min(1), likelihood: scale, impact: scale, ownerId: text(100) }),
);

export async function scoreRisksAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const ids = formData.getAll("riskId").map(String);
  const parsed = scoresSchema.safeParse(
    ids.map((id) => ({
      id,
      likelihood: formData.get(`likelihood-${id}`) ?? undefined,
      impact: formData.get(`impact-${id}`) ?? undefined,
      ownerId: formData.get(`owner-${id}`) ?? undefined,
    })),
  );
  if (!parsed.success) return { error: "Pick each score from the lists" };
  if (!(await risks.scoreRisks(user, parsed.data))) return { error: "Pick owners from the list" };
  const premortemId = String(formData.get("premortemId") ?? "");
  const objectiveId = premortemId ? await risks.saveChanges(user, premortemId, text(2000).parse(formData.get("changes") ?? undefined)) : null;
  refresh(objectiveId);
  return { savedAt: Date.now() };
}

export type SuggestResult = { reasons?: string[]; error?: string };

// Suggestions are cheap and per person, like the draft checks.
const allowSuggest = createRateLimiter(10, 60 * 60 * 1000);

export async function suggestReasonsAction(objectiveId: string, written: string): Promise<SuggestResult> {
  const user = await signedInUser();
  if (!grokEnabled()) return { error: "Grok is not set up on this server." };
  const objective = await getObjective(user, objectiveId);
  if (!objective) return { error: "Couldn't find that objective" };
  if (!allowSuggest(user.userId)) return { error: "You've used your 10 suggestions for this hour. Try again later." };
  const already = parseReasons(written.slice(0, 5000));
  try {
    const suggested = await suggestPremortemReasons(premortemInput(objective, already));
    const seen = new Set(already.map((r) => r.toLowerCase()));
    return { reasons: suggested.filter((r) => !seen.has(r.trim().toLowerCase())) };
  } catch (error) {
    console.error("Grok pre-mortem suggestions failed", error);
    return { error: "Grok couldn't suggest reasons right now. Please try again." };
  }
}

/* ---------- Strategy review from Grok ---------- */

// The review reads the whole workspace's strategy, so the allowance is per workspace.
const allowStrategyReview = createRateLimiter(6, 60 * 60 * 1000);

export async function reviewStrategyAction(): Promise<ReviewResult> {
  const user = await signedInUser();
  if (!grokEnabled()) return { error: "Grok is not set up on this server." };
  const input = await loadCheckInput(user);
  const s = input.strategy;
  if (!s?.diagnosis && !s?.guidingPolicy && input.elements.length === 0) {
    return { error: "Write a diagnosis or a guiding policy first, so there is something to review." };
  }
  if (!allowStrategyReview(user.workspaceId)) {
    return { error: "This workspace has had 6 strategy reviews this hour. Try again later." };
  }
  try {
    return { review: await reviewStrategy(strategyReviewInput(input)) };
  } catch (error) {
    console.error("Grok strategy review failed", error);
    return { error: "Grok couldn't review the strategy right now. Please try again." };
  }
}
