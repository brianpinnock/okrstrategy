import "server-only";
import { z } from "zod";

/**
 * Drafts OKRs with Grok through xAI's OpenAI-compatible API.
 * Turned on by setting XAI_API_KEY; XAI_MODEL picks the model.
 */

const API_URL = "https://api.x.ai/v1/chat/completions";
// A non-reasoning model: drafts in about 2 seconds instead of about 20.
const DEFAULT_MODEL = "grok-4.20-0309-non-reasoning";

export function grokEnabled() {
  return Boolean(process.env.XAI_API_KEY);
}

export const draftSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().max(2000),
  keyResults: z
    .array(
      z.object({
        title: z.string().min(3).max(200),
        startValue: z.number().finite(),
        targetValue: z.number().finite(),
        unit: z.string().max(20),
      }),
    )
    .min(1)
    .max(5),
});

export type OkrDraft = z.infer<typeof draftSchema>;

// JSON Schema sent to Grok so its answer always has this shape.
const responseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "description", "keyResults"],
  properties: {
    title: { type: "string", description: "Short, inspiring objective. No numbers." },
    description: { type: "string", description: "One or two sentences on why it matters." },
    keyResults: {
      type: "array",
      minItems: 2,
      maxItems: 4,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "startValue", "targetValue", "unit"],
        properties: {
          title: { type: "string", description: "Measurable outcome, not a task." },
          startValue: { type: "number" },
          targetValue: { type: "number" },
          unit: { type: "string", description: "Short unit such as %, clients, R or days." },
        },
      },
    },
  },
};

const SYSTEM_PROMPT = `You help teams write OKRs (Objectives and Key Results).
Turn the user's goal into one objective for the given period (a quarter such as 2027-Q1, or a whole year such as 2027), with 2 to 4 key results.
Rules:
- The objective is qualitative, ambitious and short (under 12 words).
- Each key result is a measurable outcome, not an activity or task.
- Give realistic start and target numbers. If the goal does not say, use 0 as the start and a sensible stretch target.
- Use a short unit for each key result.
- Write in plain English.`;

export async function draftOkr(goal: string, period: string): Promise<OkrDraft> {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) throw new Error("Grok is not configured");

  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.XAI_MODEL || DEFAULT_MODEL,
      temperature: 0.4,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Period: ${period}\nGoal: ${goal}` },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "okr_draft", strict: true, schema: responseSchema },
      },
    }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    // Log the detail on the server; never send it to the browser.
    console.error("xAI request failed", response.status, await response.text().catch(() => ""));
    throw new Error("Grok request failed");
  }

  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("Grok returned an empty answer");

  return draftSchema.parse(JSON.parse(content));
}

/* ---------- Reviewing a draft ---------- */

export const reviewSchema = z.object({
  summary: z.string().max(400),
  issues: z
    .array(
      z.object({
        part: z.string().max(80),
        problem: z.string().max(400),
        suggestion: z.string().max(400),
      }),
    )
    .max(5),
});

export type OkrReview = z.infer<typeof reviewSchema>;

const reviewResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "issues"],
  properties: {
    summary: { type: "string", description: "One sentence verdict on the draft." },
    issues: {
      type: "array",
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["part", "problem", "suggestion"],
        properties: {
          part: { type: "string", description: 'Which part: "Objective" or "Key result 2", etc.' },
          problem: { type: "string" },
          suggestion: { type: "string", description: "A concrete rewrite or fix." },
        },
      },
    },
  },
};

const REVIEW_PROMPT = `You review draft OKRs (Objectives and Key Results) and point out the most important problems.
Check for:
- Key results that are tasks or activities rather than measurable outcomes.
- Business-as-usual work dressed up as an objective.
- Targets that look like sandbagging (too safe) or are not measurable.
- Key results that would not prove the objective was achieved, or that miss an obvious counter-measure (quality, cost).
- Vague or jargon-heavy wording.
Give at most 5 issues, most important first. If the draft is good, say so and return no issues.
Write in plain English. Keep each problem and suggestion to one or two sentences.`;

export async function reviewOkr(
  draft: { title: string; keyResults: { title: string; startValue: number; targetValue: number; unit: string | null }[] },
  period: string,
): Promise<OkrReview> {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) throw new Error("Grok is not configured");

  const lines = [
    `Period: ${period}`,
    `Objective: ${draft.title}`,
    ...draft.keyResults.map(
      (kr, i) => `Key result ${i + 1}: ${kr.title} (from ${kr.startValue} to ${kr.targetValue}${kr.unit ? ` ${kr.unit}` : ""})`,
    ),
  ];

  const response = await fetch(API_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.XAI_MODEL || DEFAULT_MODEL,
      temperature: 0.2,
      messages: [
        { role: "system", content: REVIEW_PROMPT },
        { role: "user", content: lines.join("\n") },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "okr_review", strict: true, schema: reviewResponseSchema },
      },
    }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    console.error("xAI review failed", response.status, await response.text().catch(() => ""));
    throw new Error("Grok request failed");
  }
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("Grok returned an empty answer");
  return reviewSchema.parse(JSON.parse(content));
}
