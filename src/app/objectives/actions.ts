"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { draftOkr, grokEnabled, type OkrDraft } from "@/lib/grok";
import * as okr from "@/lib/okr";
import { createRateLimiter } from "@/lib/rate-limit";
import { getCurrentUser } from "@/lib/session";

export type FormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  /** What was submitted, so a form that failed validation keeps the user's input. */
  values?: Record<string, string>;
  /** Changes after each success so the form can reset itself. */
  savedAt?: number;
};

const optionalText = z
  .string()
  .trim()
  .max(2000)
  .transform((v) => (v === "" ? null : v));

const number = (label: string) =>
  z.coerce.number({ error: `${label} must be a number` }).finite();

async function signedInUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}

function submittedValues(formData: FormData) {
  const values: Record<string, string> = {};
  formData.forEach((value, key) => {
    if (typeof value === "string" && !key.startsWith("$")) values[key] = value;
  });
  return values;
}

function invalid(error: z.ZodError, formData: FormData): FormState {
  return { fieldErrors: z.flattenError(error).fieldErrors, values: submittedValues(formData) };
}

/* ---------- Objectives ---------- */

const objectiveSchema = z.object({
  title: z.string().trim().min(3, "Give the objective a title").max(200),
  description: optionalText,
  period: z
    .string()
    .trim()
    .regex(/^\d{4}-Q[1-4]$/, "Use the format 2027-Q1"),
});

/** Key results sent with a new objective, as JSON in a hidden "keyResults" field. */
const keyResultListSchema = z
  .array(
    z
      .object({
        title: z.string().trim().min(3, "Each key result needs a title").max(200),
        startValue: number("Start"),
        targetValue: number("Target"),
        unit: z.string().trim().max(20).transform((v) => (v === "" ? null : v)),
      })
      .refine((v) => v.startValue !== v.targetValue, {
        message: "Each key result's target must differ from its start",
      }),
  )
  .max(10);

function parseKeyResults(raw: FormDataEntryValue | null) {
  if (typeof raw !== "string" || raw === "") return { success: true as const, data: [] };
  try {
    return keyResultListSchema.safeParse(JSON.parse(raw));
  } catch {
    return { success: false as const, error: null };
  }
}

export async function createObjectiveAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await signedInUser();
  const parsed = objectiveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);

  const keyResults = parseKeyResults(formData.get("keyResults"));
  if (!keyResults.success) {
    const message = keyResults.error?.issues[0]?.message ?? "Check the key results";
    return { error: message, values: submittedValues(formData) };
  }

  const id = await okr.createObjective(user.id, parsed.data, keyResults.data);
  revalidatePath("/dashboard");
  redirect(`/objectives/${id}`);
}

export async function deleteObjectiveAction(formData: FormData) {
  const user = await signedInUser();
  const id = String(formData.get("objectiveId") ?? "");
  await okr.deleteObjective(user.id, id);
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

/* ---------- Key results ---------- */

const keyResultSchema = z
  .object({
    objectiveId: z.string().min(1),
    title: z.string().trim().min(3, "Describe the key result").max(200),
    startValue: number("Start"),
    targetValue: number("Target"),
    unit: optionalText.pipe(z.string().max(20, "Keep the unit short").nullable()),
  })
  .refine((v) => v.startValue !== v.targetValue, {
    message: "Target must be different from the start",
    path: ["targetValue"],
  });

export async function addKeyResultAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await signedInUser();
  const parsed = keyResultSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);

  const { objectiveId, ...data } = parsed.data;
  const ok = await okr.addKeyResult(user.id, objectiveId, data);
  if (!ok) return { error: "Objective not found" };

  revalidatePath(`/objectives/${objectiveId}`);
  revalidatePath("/dashboard");
  return { savedAt: Date.now() };
}

/* ---------- Check-ins ---------- */

const checkInSchema = z.object({
  keyResultId: z.string().min(1),
  value: number("Value"),
  confidence: z.coerce
    .number()
    .int()
    .min(1, "Confidence is 1 to 10")
    .max(10, "Confidence is 1 to 10"),
  note: optionalText,
});

export async function addCheckInAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await signedInUser();
  const parsed = checkInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);

  const { keyResultId, ...data } = parsed.data;
  const objectiveId = await okr.addCheckIn(user.id, keyResultId, data);
  if (!objectiveId) return { error: "Key result not found" };

  revalidatePath(`/objectives/${objectiveId}`);
  revalidatePath("/dashboard");
  return { savedAt: Date.now() };
}

/* ---------- Draft with Grok ---------- */

export type DraftResult = { draft?: OkrDraft; error?: string };

// Each person can ask Grok for 10 drafts an hour, to keep API costs predictable.
const allowDraft = createRateLimiter(10, 60 * 60 * 1000);

const draftRequestSchema = z.object({
  goal: z.string().trim().min(5, "Describe your goal in a few words").max(500, "Keep the goal under 500 characters"),
  period: z.string().trim().regex(/^\d{4}-Q[1-4]$/, "Set the quarter first, e.g. 2027-Q1"),
});

export async function draftObjectiveAction(goal: string, period: string): Promise<DraftResult> {
  const user = await signedInUser();
  if (!grokEnabled()) return { error: "Grok is not set up on this server." };

  const parsed = draftRequestSchema.safeParse({ goal, period });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  if (!allowDraft(user.id)) {
    return { error: "You've used your 10 Grok drafts for this hour. Try again later." };
  }

  try {
    return { draft: await draftOkr(parsed.data.goal, parsed.data.period) };
  } catch (error) {
    console.error("Grok draft failed", error);
    return { error: "Grok couldn't draft that right now. Please try again." };
  }
}
