"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/objectives/actions";
import { grokEnabled, writeKpiBrief } from "@/lib/grok";
import { dateCode, isDateCode, limitsProblem } from "@/lib/kpi";
import { briefInput, rawBriefSchema, resolveBrief } from "@/lib/kpi-brief";
import { fingerprint, saveBrief } from "@/lib/kpi-brief-data";
import * as kpis from "@/lib/kpi-data";
import { summarise } from "@/lib/kpi-view";
import { createRateLimiter } from "@/lib/rate-limit";
import { getCurrent } from "@/lib/session";

async function signedInUser() {
  const user = await getCurrent();
  if (!user) redirect("/sign-in");
  return user;
}

function refresh(kpiId?: string) {
  for (const path of ["/kpis", "/dashboard", "/strategy"]) revalidatePath(path);
  if (kpiId) revalidatePath(`/kpis/${kpiId}`);
  else revalidatePath("/kpis/[id]", "page");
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

/** An optional number: blank means none. */
const optionalNumber = (label: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const n = Number(v.replace(/,/g, ""));
      if (!Number.isFinite(n)) {
        ctx.addIssue({ code: "custom", message: `${label} must be a number` });
        return z.NEVER;
      }
      return n;
    });

const kpiSchema = z
  .object({
    name: z.string().trim().min(3, "Name the KPI").max(120, "Keep the name under 120 characters"),
    description: text(1000),
    unit: text(20),
    direction: z.enum(["up", "down"], { error: "Choose whether higher or lower is better" }),
    target: optionalNumber("The target"),
    threshold: optionalNumber("The threshold"),
    frequency: z.enum(["weekly", "monthly", "quarterly"], { error: "Choose how often to read it" }),
    elementId: text(100),
    teamId: text(100),
    ownerId: text(100),
    isEngine: z
      .string()
      .optional()
      .transform((v) => v === "on"),
  })
  .superRefine((data, ctx) => {
    const problem = limitsProblem(data);
    if (problem) ctx.addIssue({ code: "custom", path: ["threshold"], message: problem });
  });

export async function saveKpiAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const id = String(formData.get("kpiId") ?? "");
  const parsed = kpiSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: submittedValues(formData) };
  }
  if (id) {
    const ok = await kpis.updateKpi(user, id, parsed.data);
    if (!ok) return { error: "Couldn't save that KPI", values: submittedValues(formData) };
    refresh(id);
    return { savedAt: Date.now() };
  }
  const newId = await kpis.createKpi(user, parsed.data);
  if (!newId) {
    return { error: "Pick the strategy element, team and owner from the lists", values: submittedValues(formData) };
  }
  refresh(newId);
  redirect(`/kpis/${newId}`);
}

const readingSchema = z.object({
  kpiId: z.string().min(1),
  readOn: z.string().refine(isDateCode, "Pick a date"),
  value: optionalNumber("The value").pipe(z.number({ error: "Enter a value" })),
  note: text(500),
});

export async function addReadingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const parsed = readingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: submittedValues(formData) };
  }
  const { kpiId, ...data } = parsed.data;
  if (!(await kpis.addReading(user, kpiId, data))) return { error: "Couldn't find that KPI" };
  refresh(kpiId);
  return { savedAt: Date.now() };
}

export async function deleteReadingAction(formData: FormData) {
  const user = await signedInUser();
  const kpiId = await kpis.deleteReading(user, String(formData.get("readingId") ?? ""));
  if (kpiId) refresh(kpiId);
}

export async function archiveKpiAction(formData: FormData) {
  const user = await signedInUser();
  const id = String(formData.get("kpiId") ?? "");
  await kpis.setArchived(user, id, formData.get("archive") === "1");
  refresh(id);
}

export async function deleteKpiAction(formData: FormData) {
  const user = await signedInUser();
  await kpis.deleteKpi(user, String(formData.get("kpiId") ?? ""));
  refresh();
  revalidatePath("/objectives/[id]", "page");
  redirect("/kpis");
}

export async function setObjectiveKpiAction(formData: FormData) {
  const user = await signedInUser();
  const objectiveId = String(formData.get("objectiveId") ?? "");
  const kpiId = String(formData.get("kpiId") ?? "") || null;
  await kpis.setObjectiveKpi(user, objectiveId, kpiId);
  revalidatePath(`/objectives/${objectiveId}`);
  refresh();
}

/* ---------- KPI brief from Grok ---------- */

export type BriefResult = { error?: string; savedAt?: number };

// One brief serves the whole workspace, so the allowance is per workspace.
const allowBrief = createRateLimiter(6, 60 * 60 * 1000);

export async function writeBriefAction(): Promise<BriefResult> {
  const user = await signedInUser();
  if (!grokEnabled()) return { error: "Grok is not set up on this server." };

  const rows = (await kpis.listKpis(user)).map((k) => ({ ...k, summary: summarise(k) }));
  if (!rows.some((k) => k.readings.length > 0)) {
    return { error: "Record at least one reading first, so there is a trend to summarise." };
  }
  if (!allowBrief(user.workspaceId)) {
    return { error: "This workspace has had 6 briefs this hour. Try again later." };
  }

  try {
    const input = briefInput(rows, dateCode());
    const raw = rawBriefSchema.parse(await writeKpiBrief(input.prompt));
    await saveBrief(user, resolveBrief(raw, input.refs, input.names), fingerprint(rows));
  } catch (error) {
    console.error("Grok KPI brief failed", error);
    return { error: "Grok couldn't write the brief right now. Please try again." };
  }
  refresh();
  return { savedAt: Date.now() };
}
