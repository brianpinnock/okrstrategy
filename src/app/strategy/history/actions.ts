"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/objectives/actions";
import { deleteVersion, saveVersion } from "@/lib/history-data";
import { canManage } from "@/lib/roles";
import { getCurrent } from "@/lib/session";

async function signedInUser() {
  const user = await getCurrent();
  if (!user) redirect("/sign-in");
  return user;
}

const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

const versionSchema = z.object({
  label: z
    .string()
    .trim()
    .max(120, "Keep the name under 120 characters")
    .optional()
    .transform((v) => (v ? v : null)),
  note: z
    .string()
    .trim()
    .max(2000, "Keep the note under 2,000 characters")
    .optional()
    .transform((v) => (v ? v : null)),
});

/** Saves the strategy as it stands now, then opens the saved version. */
export async function saveVersionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const parsed = versionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return {
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
      values: { label: String(formData.get("label") ?? ""), note: String(formData.get("note") ?? "") },
    };
  }
  const id = await saveVersion(user, {
    label: parsed.data.label ?? `Version of ${shortDate.format(new Date())}`,
    note: parsed.data.note,
  });
  revalidatePath("/strategy/history");
  redirect(`/strategy/history/${id}`);
}

export async function deleteVersionAction(formData: FormData) {
  const user = await signedInUser();
  if (!canManage(user.role)) return;
  await deleteVersion(user, String(formData.get("id") ?? ""));
  revalidatePath("/strategy/history");
  redirect("/strategy/history");
}
