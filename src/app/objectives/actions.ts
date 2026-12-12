"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { periodMatchesLevel } from "@/lib/cascade";
import { KEY_RESULT_LIMIT, OBJECTIVE_LIMIT } from "@/lib/focus";
import { type ElementKind, elementKinds } from "@/lib/strategy";
import { checkinBriefInput, rawCheckinBriefSchema, resolveCheckinBrief } from "@/lib/checkin-brief";
import { briefObjectives, checkinFingerprint, saveCheckinBrief } from "@/lib/checkin-brief-data";
import { draftOkr, grokEnabled, reviewOkr, writeCheckinBrief, type OkrDraft, type OkrReview } from "@/lib/grok";
import { DEFAULT_MIX, parseHorizon, validateMix } from "@/lib/horizon";
import { snapshotIfPeriodClosed } from "@/lib/history-data";
import * as okr from "@/lib/okr";
import { createRateLimiter } from "@/lib/rate-limit";
import { currentPeriod } from "@/lib/progress";
import { getCurrent } from "@/lib/session";
import { teamOptions } from "@/lib/team-data";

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

/** Like optionalText, but the field may be missing from the form altogether. */
const maybeText = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .transform((v) => (v ? v : null));

const number = (label: string) =>
  z.coerce.number({ error: `${label} must be a number` }).finite();

async function signedInUser() {
  const user = await getCurrent();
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

/** Refreshes every page that lists goals, plus the goal's own page. */
function refresh(objectiveId?: string) {
  for (const path of ["/dashboard", "/candidates", "/not-doing", "/strategy", "/review", "/people"]) {
    revalidatePath(path);
  }
  if (objectiveId) revalidatePath(`/objectives/${objectiveId}`);
}

const score = (label: string) =>
  z.coerce
    .number({ error: `Score ${label} from 1 to 10` })
    .int(`Score ${label} from 1 to 10`)
    .min(1, `Score ${label} from 1 to 10`)
    .max(10, `Score ${label} from 1 to 10`);

const reason = (message: string) => z.string().trim().min(3, message).max(1000);

/* ---------- Candidates and objectives ---------- */

/** A year ("2027") for an annual goal, or a quarter ("2027-Q1") for a quarterly objective. */
const anyPeriod = z
  .string()
  .trim()
  .regex(/^\d{4}(-Q[1-4])?$/, "Use a year like 2027 or a quarter like 2027-Q1");

const candidateSchema = z
  .object({
    title: z.string().trim().min(3, "Give the objective a title").max(200),
    description: optionalText,
    level: z.enum(["annual", "quarterly"]).default("quarterly"),
    kind: z.enum(["committed", "stretch"]).default("committed"),
    horizon: z
      .enum(["core", "emerging", "options", ""])
      .optional()
      .transform((v) => (v ? v : null)),
    parentId: maybeText,
    choiceId: maybeText,
    teamId: maybeText,
    ownerId: maybeText,
    period: anyPeriod,
    impact: score("impact"),
    confidence: score("confidence"),
    effort: score("effort"),
  })
  .refine((v) => periodMatchesLevel(v.level, v.period), {
    message: "Use a year like 2027 for an annual goal, or a quarter like 2027-Q1",
    path: ["period"],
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
  .max(KEY_RESULT_LIMIT, `Keep it to ${KEY_RESULT_LIMIT} key results. You can add more later with a reason.`);

function parseKeyResults(raw: FormDataEntryValue | null) {
  if (typeof raw !== "string" || raw === "") return { success: true as const, data: [] };
  try {
    return keyResultListSchema.safeParse(JSON.parse(raw));
  } catch {
    return { success: false as const, error: null };
  }
}

export async function createCandidateAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await signedInUser();
  const parsed = candidateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);

  const keyResults = parseKeyResults(formData.get("keyResults"));
  if (!keyResults.success) {
    const message = keyResults.error?.issues[0]?.message ?? "Check the key results";
    return { error: message, values: submittedValues(formData) };
  }

  const id = await okr.createCandidate(user, parsed.data, keyResults.data);
  if (!id) {
    return { error: "Pick the goal, choice, team and owner from the lists", values: submittedValues(formData) };
  }
  refresh();
  redirect(`/objectives/${id}`);
}

const scoresSchema = z.object({
  objectiveId: z.string().min(1),
  impact: score("impact"),
  confidence: score("confidence"),
  effort: score("effort"),
});

export async function updateScoresAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await signedInUser();
  const parsed = scoresSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const { objectiveId, ...scores } = parsed.data;
  await okr.updateScores(user, objectiveId, scores);
  refresh(objectiveId);
  return { savedAt: Date.now() };
}

export type ActivateState = FormState & {
  askWhatItReplaces?: { id: string; title: string }[];
  askOverride?: { count: number; limit: number };
};

const activateSchema = z.object({
  objectiveId: z.string().min(1),
  period: anyPeriod,
  replaces: maybeText,
  addedReason: maybeText,
  overrideReason: maybeText,
});

export async function activateAction(
  prev: ActivateState,
  formData: FormData,
): Promise<ActivateState> {
  const user = await signedInUser();
  const parsed = activateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ...prev, ...invalid(parsed.error, formData), error: parsed.error.issues[0]?.message };
  }

  const { objectiveId, ...input } = parsed.data;
  const result = await okr.activateCandidate(user, objectiveId, input);
  if (!result.ok) {
    return {
      error: result.error,
      askWhatItReplaces: result.askWhatItReplaces,
      askOverride: result.askOverride,
      values: submittedValues(formData),
    };
  }
  refresh(objectiveId);
  return { savedAt: Date.now() };
}

export async function setTopPriorityAction(formData: FormData) {
  const user = await signedInUser();
  const id = String(formData.get("objectiveId") ?? "");
  await okr.setTopPriority(user, id);
  refresh(id);
}

const parkSchema = z.object({
  objectiveId: z.string().min(1),
  reason: reason("Say why you're not doing it"),
});

export async function parkAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const parsed = parkSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  await okr.park(user, parsed.data.objectiveId, parsed.data.reason);
  refresh(parsed.data.objectiveId);
  return { savedAt: Date.now() };
}

export async function reconsiderAction(formData: FormData) {
  const user = await signedInUser();
  const id = String(formData.get("objectiveId") ?? "");
  await okr.reconsider(user, id);
  refresh(id);
}

const notDoingSchema = z.object({
  title: z.string().trim().min(3, "Name the thing you're not doing").max(200),
  reason: reason("Say why you're not doing it"),
});

export async function createNotDoingAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await signedInUser();
  const parsed = notDoingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  await okr.createNotDoing(user, { ...parsed.data, period: currentPeriod() });
  refresh();
  return { savedAt: Date.now() };
}

export async function setParentAction(formData: FormData) {
  const user = await signedInUser();
  const id = String(formData.get("objectiveId") ?? "");
  const parentId = String(formData.get("parentId") ?? "") || null;
  await okr.setParent(user, id, parentId);
  refresh(id);
  if (parentId) revalidatePath(`/objectives/${parentId}`);
  revalidatePath("/strategy");
}

const closeSchema = z.object({
  objectiveId: z.string().min(1),
  finalScore: z.coerce
    .number({ error: "Grade it from 0 to 1" })
    .min(0, "Grade it from 0 to 1")
    .max(1, "Grade it from 0 to 1"),
  reviewWhatHappened: z.string().trim().min(3, "Say briefly what happened").max(2000),
  reviewWhy: optionalText,
  reviewNextTime: optionalText,
});

export async function closeObjectiveAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const parsed = closeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const { objectiveId, ...data } = parsed.data;
  const ok = await okr.closeObjective(user, objectiveId, {
    ...data,
    finalScore: Math.round(data.finalScore * 10) / 10,
  });
  if (!ok) return { error: "Only active objectives can be closed" };
  // Closing the last open objective of a period saves a version of the strategy as it ended.
  if (await snapshotIfPeriodClosed(user, objectiveId)) revalidatePath("/strategy/history");
  refresh(objectiveId);
  revalidatePath("/review");
  return { savedAt: Date.now() };
}

export async function reopenObjectiveAction(formData: FormData) {
  const user = await signedInUser();
  const id = String(formData.get("objectiveId") ?? "");
  await okr.reopenObjective(user, id);
  refresh(id);
  revalidatePath("/review");
}

export async function setKindAction(formData: FormData) {
  const user = await signedInUser();
  const id = String(formData.get("objectiveId") ?? "");
  const kind = formData.get("kind") === "stretch" ? "stretch" : "committed";
  await okr.setKind(user, id, kind);
  refresh(id);
}

export async function setHorizonAction(formData: FormData) {
  const user = await signedInUser();
  const id = String(formData.get("objectiveId") ?? "");
  await okr.setHorizon(user, id, parseHorizon(formData.get("horizon")));
  refresh(id);
  revalidatePath("/strategy/horizons");
}

const mixSchema = z.object({
  core: z.coerce.number(),
  emerging: z.coerce.number(),
  options: z.coerce.number(),
});

/** Saves the target mix, or puts back the 70/20/10 rule of thumb. */
export async function saveHorizonTargetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const mix = formData.get("useDefault") === "1" ? DEFAULT_MIX : mixSchema.safeParse(Object.fromEntries(formData)).data;
  const error = mix ? validateMix(mix) : "Use whole numbers from 0 to 100";
  if (!mix || error) return { error: error ?? undefined, values: submittedValues(formData) };
  await okr.saveHorizonTarget(user, mix);
  revalidatePath("/strategy/horizons");
  revalidatePath("/strategy");
  revalidatePath("/strategy/check");
  revalidatePath("/strategy/one-page");
  return { savedAt: Date.now() };
}

export async function setChoiceAction(formData: FormData) {
  const user = await signedInUser();
  const id = String(formData.get("objectiveId") ?? "");
  const choiceId = String(formData.get("choiceId") ?? "") || null;
  await okr.setChoice(user, id, choiceId);
  refresh(id);
}

export async function setOwnershipAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await signedInUser();
  const id = String(formData.get("objectiveId") ?? "");
  const ownerId = String(formData.get("ownerId") ?? "");
  const teamId = String(formData.get("teamId") ?? "") || null;
  const result = await okr.setOwnership(user, id, { ownerId, teamId });
  if (result === "team-full") {
    return {
      error: `That team already has ${OBJECTIVE_LIMIT} active objectives this quarter. Park one there first, or keep this where it is.`,
    };
  }
  if (result !== "ok") return { error: "Pick a team and an owner from the lists" };
  refresh(id);
  revalidatePath("/people");
  return { savedAt: Date.now() };
}

/* ---------- Strategy core ---------- */

const strategySchema = z.object({
  diagnosis: optionalText,
  crux: optionalText,
  guidingPolicy: optionalText,
  aspiration: optionalText,
  economicEngine: optionalText.pipe(z.string().max(80, "Keep the denominator short").nullable()),
  economicEngineWhy: optionalText,
});

/** One list of strategy elements. Blank rows are dropped rather than rejected. */
const elementList = (kind: ElementKind) =>
  z
    .array(z.object({ id: z.string().optional(), text: z.string().trim().max(500) }))
    .default([])
    .transform((rows) => rows.filter((r) => r.text !== ""))
    .refine((rows) => rows.length <= elementKinds[kind].max, {
      message: `Keep ${elementKinds[kind].label.toLowerCase()} to ${elementKinds[kind].max} or fewer`,
    });

const elementListsSchema = z.object({
  coherent_action: elementList("coherent_action"),
  where_to_play: elementList("where_to_play"),
  how_to_win: elementList("how_to_win"),
  capability: elementList("capability"),
  management_system: elementList("management_system"),
  momentum_step: elementList("momentum_step"),
});

export async function saveStrategyAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await signedInUser();
  const parsed = strategySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);

  let lists;
  try {
    lists = elementListsSchema.safeParse(JSON.parse(String(formData.get("lists") ?? "{}")));
  } catch {
    return { error: "Check the lists", values: submittedValues(formData) };
  }
  if (!lists.success) {
    return { error: lists.error.issues[0]?.message ?? "Check the lists", values: submittedValues(formData) };
  }

  await okr.saveStrategy(user, parsed.data, lists.data);
  refresh();
  redirect("/strategy");
}

/* ---------- Purpose, values and long-term goal ---------- */

const identitySchema = z.object({
  purpose: optionalText,
  longTermGoal: optionalText,
  longTermYear: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(
      z
        .number({ error: "Use a year like 2040" })
        .int("Use a year like 2040")
        .min(2000, "Use a year like 2040")
        .max(2200, "Use a year like 2040")
        .nullable(),
    ),
  vividDescription: optionalText,
});

const valueListSchema = z
  .array(
    z.object({
      name: z.string().trim().min(2, "Each value needs a name").max(80),
      behaviours: z.string().trim().max(1000).transform((v) => (v === "" ? null : v)),
    }),
  )
  .max(10, "Keep it to ten values or fewer");

export async function saveIdentityAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await signedInUser();
  const parsed = identitySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);

  let values;
  try {
    values = valueListSchema.safeParse(JSON.parse(String(formData.get("values") ?? "[]")));
  } catch {
    return { error: "Check the values", values: submittedValues(formData) };
  }
  if (!values.success) {
    return { error: values.error.issues[0]?.message ?? "Check the values", values: submittedValues(formData) };
  }

  await okr.saveIdentity(user, parsed.data, values.data);
  revalidatePath("/strategy");
  redirect("/strategy");
}

export async function deleteObjectiveAction(formData: FormData) {
  const user = await signedInUser();
  const id = String(formData.get("objectiveId") ?? "");
  await okr.deleteObjective(user, id);
  refresh();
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
    overrideReason: maybeText,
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

  const { objectiveId, overrideReason, ...data } = parsed.data;
  const result = await okr.addKeyResult(user, objectiveId, data, overrideReason);
  if (result === "not-found") return { error: "Objective not found" };
  if (result === "needs-override") {
    return {
      fieldErrors: {
        overrideReason: [`This would be more than ${KEY_RESULT_LIMIT} key results. Say why it's worth it.`],
      },
      values: submittedValues(formData),
    };
  }

  refresh(objectiveId);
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
  const objectiveId = await okr.addCheckIn(user, keyResultId, data);
  if (!objectiveId) return { error: "Key result not found" };

  refresh(objectiveId);
  return { savedAt: Date.now() };
}

/* ---------- Draft with Grok ---------- */

export type DraftResult = { draft?: OkrDraft; error?: string };

// Each person can ask Grok for 10 drafts an hour, to keep API costs predictable.
const allowDraft = createRateLimiter(10, 60 * 60 * 1000);

const draftRequestSchema = z.object({
  goal: z.string().trim().min(5, "Describe your goal in a few words").max(500, "Keep the goal under 500 characters"),
  period: z.string().trim().regex(/^\d{4}(-Q[1-4])?$/, "Set the period first, e.g. 2027 or 2027-Q1"),
});

export async function draftObjectiveAction(goal: string, period: string): Promise<DraftResult> {
  const user = await signedInUser();
  if (!grokEnabled()) return { error: "Grok is not set up on this server." };

  const parsed = draftRequestSchema.safeParse({ goal, period });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  if (!allowDraft(user.userId)) {
    return { error: "You've used your 10 Grok drafts for this hour. Try again later." };
  }

  try {
    return { draft: await draftOkr(parsed.data.goal, parsed.data.period) };
  } catch (error) {
    console.error("Grok draft failed", error);
    return { error: "Grok couldn't draft that right now. Please try again." };
  }
}

/* ---------- Check with Grok ---------- */

export type ReviewResult = { review?: OkrReview; error?: string };

// Reviews have their own hourly allowance, separate from drafts.
const allowReview = createRateLimiter(10, 60 * 60 * 1000);

const reviewRequestSchema = z.object({
  title: z.string().trim().min(3, "Write the objective first").max(200),
  period: z.string().trim().regex(/^\d{4}(-Q[1-4])?$/, "Set the period first"),
  keyResults: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        startValue: z.coerce.number().finite(),
        targetValue: z.coerce.number().finite(),
        unit: z.string().trim().max(20).transform((v) => (v === "" ? null : v)),
      }),
    )
    .max(KEY_RESULT_LIMIT),
});

export async function reviewDraftAction(input: unknown): Promise<ReviewResult> {
  const user = await signedInUser();
  if (!grokEnabled()) return { error: "Grok is not set up on this server." };

  const parsed = reviewRequestSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the draft" };

  if (!allowReview(user.userId)) {
    return { error: "You've used your 10 Grok checks for this hour. Try again later." };
  }
  try {
    const { period: p, ...draft } = parsed.data;
    return { review: await reviewOkr(draft, p) };
  } catch (error) {
    console.error("Grok review failed", error);
    return { error: "Grok couldn't check that right now. Please try again." };
  }
}

/* ---------- Check-in brief from Grok ---------- */

export type CheckinBriefResult = { error?: string; savedAt?: number };

// Each team has its own brief, so a workspace gets a bigger allowance than for the KPI brief.
const allowCheckinBrief = createRateLimiter(10, 60 * 60 * 1000);

/** Writes the brief for this quarter's objectives of one team, or ("workspace") of goals with no team. */
export async function writeCheckinBriefAction(team: string): Promise<CheckinBriefResult> {
  const user = await signedInUser();
  if (!grokEnabled()) return { error: "Grok is not set up on this server." };

  const teams = await teamOptions(user.workspaceId);
  const teamId = team === "workspace" ? null : team;
  const teamName = teamId === null ? "Whole workspace" : teams.find((t) => t.id === teamId)?.name;
  if (!teamName) return { error: "That team no longer exists." };

  const period = currentPeriod();
  const objectives = await briefObjectives(user, teamId, period);
  if (objectives.length === 0) return { error: `No active objectives for ${period} to summarise.` };
  if (!objectives.some((o) => o.keyResults.some((kr) => kr.checkIns.length > 0))) {
    return { error: "No check-ins yet this quarter, so there is nothing to summarise." };
  }
  if (!allowCheckinBrief(user.workspaceId)) {
    return { error: "This workspace has had 10 check-in briefs this hour. Try again later." };
  }

  try {
    const input = checkinBriefInput(objectives, period, teamName, new Date());
    const raw = rawCheckinBriefSchema.parse(await writeCheckinBrief(input.prompt));
    await saveCheckinBrief(user, teamId, period, resolveCheckinBrief(raw, input.refs, input.names, input.statuses), checkinFingerprint(objectives, period));
  } catch (error) {
    console.error("Grok check-in brief failed", error);
    return { error: "Grok couldn't write the brief right now. Please try again." };
  }
  revalidatePath("/dashboard");
  revalidatePath("/objectives/[id]", "page");
  return { savedAt: Date.now() };
}
