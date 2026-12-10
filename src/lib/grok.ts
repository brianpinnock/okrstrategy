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
