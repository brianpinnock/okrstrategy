"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/objectives/actions";
import { ASSUMPTION_STATEMENT_MAX, newSuggestions, suggestionInput, tripwireProblem } from "@/lib/assumption";
import * as data from "@/lib/assumption-data";
import { type AssumptionSuggestion, grokEnabled, suggestAssumptions } from "@/lib/grok";
import { isDateCode } from "@/lib/kpi";
import { createRateLimiter } from "@/lib/rate-limit";
import { getCurrent } from "@/lib/session";
import { strategyReviewInput } from "@/lib/strategy-check";
import { loadCheckInput } from "@/lib/strategy-check-data";

async function signedInUser() {
  const user = await getCurrent();
  if (!user) redirect("/sign-in");
  return user;
}

function refresh(kpiId?: string | null) {
  for (const path of ["/assumptions", "/strategy", "/dashboard"]) revalidatePath(path);
  revalidatePath("/assumptions/[id]", "page");
  if (kpiId) revalidatePath(`/kpis/${kpiId}`);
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

const blankToNull = <T extends z.ZodType<unknown, string>>(schema: T) =>
  z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(schema.nullable());

const assumptionSchema = z
  .object({
    statement: z
      .string()
      .trim()
      .min(3, "Say what would have to be true")
      .max(ASSUMPTION_STATEMENT_MAX, `Keep it under ${ASSUMPTION_STATEMENT_MAX} characters`),
    why: text(2000),
    link: z
      .string()
      .optional()
      .transform((v) => ({
        elementId: v?.startsWith("e:") ? v.slice(2) : null,
        objectiveId: v?.startsWith("o:") ? v.slice(2) : null,
      })),
    ownerId: text(100),
    testPlan: text(2000),
    confidence: z.enum(["untested", "holding", "shaky", "disproved"]).default("untested"),
    reviewOn: blankToNull(z.string().refine(isDateCode, "Pick a date")),
    kpiId: text(100),
    tripwireValue: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? Number(v) : null))
      .pipe(z.number({ error: "Enter a number" }).finite("Enter a number").nullable()),
    tripwireWhen: blankToNull(z.enum(["above", "below"])),
  })
  .superRefine((v, ctx) => {
    const problem = tripwireProblem(v);
    if (problem) ctx.addIssue({ code: "custom", path: ["tripwireValue"], message: problem });
  })
  .transform(({ link, ...rest }) => ({ ...rest, ...link }));

export async function saveAssumptionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const id = String(formData.get("assumptionId") ?? "");
  const parsed = assumptionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: submittedValues(formData) };
  }
  if (id) {
    if (!(await data.updateAssumption(user, id, parsed.data))) {
      return { error: "Couldn't save that assumption", values: submittedValues(formData) };
    }
    refresh(parsed.data.kpiId);
    return { savedAt: Date.now() };
  }
  const newId = await data.createAssumption(user, parsed.data);
  if (!newId) return { error: "Pick the links and owner from the lists", values: submittedValues(formData) };
  refresh(parsed.data.kpiId);
  redirect(`/assumptions/${newId}`);
}

const statusSchema = z.object({
  status: z.enum(["open", "confirmed", "disproved", "retired"]),
  note: text(2000),
});

/** Confirm, disprove or retire an assumption with a note on what showed it; or reopen it. */
export async function setAssumptionStatusAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const id = String(formData.get("assumptionId") ?? "");
  const parsed = statusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Pick what happened" };
  const { status, note } = parsed.data;
  if (status !== "open" && !note) {
    return { fieldErrors: { note: ["Say what showed it, so the team can learn from it"] }, values: submittedValues(formData) };
  }
  if (!(await data.setAssumptionStatus(user, id, status, note))) return { error: "Couldn't find that assumption" };
  refresh(String(formData.get("kpiId") ?? "") || null);
  return { savedAt: Date.now() };
}

export async function deleteAssumptionAction(formData: FormData) {
  const user = await signedInUser();
  const row = await data.deleteAssumption(user, String(formData.get("assumptionId") ?? ""));
  refresh(row?.kpiId);
  redirect("/assumptions");
}

/* ---------- Suggestions from Grok ---------- */

export type SuggestAssumptionsResult = { suggestions?: AssumptionSuggestion[]; error?: string };

// Per person, like the pre-mortem suggestions.
const allowSuggest = createRateLimiter(10, 60 * 60 * 1000);

export async function suggestAssumptionsAction(): Promise<SuggestAssumptionsResult> {
  const user = await signedInUser();
  if (!grokEnabled()) return { error: "Grok is not set up on this server." };
  const [input, existing] = await Promise.all([loadCheckInput(user), data.assumptionStatements(user)]);
  const s = input.strategy;
  if (!s?.diagnosis && !s?.guidingPolicy && !s?.aspiration && input.elements.length === 0) {
    return { error: "Write some of your strategy first, so Grok has something to read." };
  }
  if (!allowSuggest(user.userId)) return { error: "You've used your 10 suggestions for this hour. Try again later." };
  try {
    const suggested = await suggestAssumptions(suggestionInput(strategyReviewInput(input), existing));
    return { suggestions: newSuggestions(suggested, existing) };
  } catch (error) {
    console.error("Grok assumption suggestions failed", error);
    return { error: "Grok couldn't suggest assumptions right now. Please try again." };
  }
}

const acceptSchema = z.object({
  statement: z.string().trim().min(3).max(ASSUMPTION_STATEMENT_MAX),
  why: z.string().trim().max(2000),
  test: z.string().trim().max(2000),
});

/** Adds one suggestion to the register as an open, untested assumption owned by whoever accepted it. */
export async function acceptSuggestionAction(suggestion: AssumptionSuggestion): Promise<{ id?: string; error?: string }> {
  const user = await signedInUser();
  const parsed = acceptSchema.safeParse(suggestion);
  if (!parsed.success) return { error: "That suggestion couldn't be added" };
  const id = await data.createAssumption(user, {
    statement: parsed.data.statement,
    why: parsed.data.why || null,
    testPlan: parsed.data.test || null,
    elementId: null,
    objectiveId: null,
    ownerId: user.userId,
    confidence: "untested",
    reviewOn: null,
    kpiId: null,
    tripwireValue: null,
    tripwireWhen: null,
  });
  if (!id) return { error: "That suggestion couldn't be added" };
  refresh();
  return { id };
}
