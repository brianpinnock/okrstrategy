"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import * as weekly from "@/lib/actions-data";
import { getCurrentUser } from "@/lib/session";
import { ACTION_LIMIT, isWeekCode } from "@/lib/week";
import type { FormState } from "@/app/objectives/actions";

async function signedInUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}

function refresh() {
  revalidatePath("/week");
  revalidatePath("/dashboard");
}

const week = z.string().refine(isWeekCode, "Not a week");
const blankToNull = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

const addSchema = z.object({
  week,
  text: z.string().trim().min(3, "Describe the action").max(300, "Keep it under 300 characters"),
  keyResultId: z.string().optional().transform(blankToNull),
});

export async function addActionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const parsed = addSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return {
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
      values: { text: String(formData.get("text") ?? ""), keyResultId: String(formData.get("keyResultId") ?? "") },
    };
  }
  const result = await weekly.addAction(user.id, parsed.data);
  if (result === "limit") {
    return {
      error: `This week already has ${ACTION_LIMIT} open actions. Finish one, move one on, or drop one first.`,
      values: { text: parsed.data.text, keyResultId: parsed.data.keyResultId ?? "" },
    };
  }
  if (result === "bad-key-result") return { error: "Pick a key result from the list" };
  refresh();
  return { savedAt: Date.now() };
}

const idOf = (formData: FormData) => String(formData.get("actionId") ?? "");

export async function toggleActionAction(formData: FormData) {
  const user = await signedInUser();
  await weekly.toggleAction(user.id, idOf(formData));
  refresh();
}

export async function carryOverAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const result = await weekly.carryOver(user.id, idOf(formData));
  if (result === "limit") return { error: `Next week already has ${ACTION_LIMIT} open actions.` };
  refresh();
  return { savedAt: Date.now() };
}

export async function deleteActionAction(formData: FormData) {
  const user = await signedInUser();
  await weekly.deleteAction(user.id, idOf(formData));
  refresh();
}

const reviewSchema = z.object({
  week,
  wins: z.string().max(4000).optional().transform(blankToNull),
  learned: z.string().max(4000).optional().transform(blankToNull),
});

export async function saveWeekReviewAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const parsed = reviewSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { week: code, ...data } = parsed.data;
  await weekly.saveWeekReview(user.id, code, data);
  refresh();
  return { savedAt: Date.now() };
}
