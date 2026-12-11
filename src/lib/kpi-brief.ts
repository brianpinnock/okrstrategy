import { z } from "zod";
import {
  type Direction,
  type KpiStatus,
  type Trend,
  formatKpiValue,
} from "./kpi";

/**
 * The KPI brief: Grok's short written read of the workspace's KPI trends.
 * This file is pure (no database, no network) so it can be tested.
 */

export const BRIEF_MAX_KPIS = 20;
export const BRIEF_READINGS = 12;

export type BriefKpi = {
  id: string;
  name: string;
  unit: string | null;
  direction: Direction;
  target: number | null;
  threshold: number | null;
  frequency: "weekly" | "monthly" | "quarterly";
  isEngine: boolean;
  team: { name: string } | null;
  element: { text: string } | null;
  objectives: { title: string }[];
  /** Newest first, as the database returns them. */
  readings: { readOn: string; value: number; note: string | null }[];
  summary: { status: KpiStatus; trend: Trend; due: boolean };
};

export type BriefInput = {
  /** What Grok is sent. */
  prompt: string;
  /** The same data without anything that changes by date alone, for spotting a stale brief. */
  fingerprintSource: string;
  /** Short reference ("K1") to KPI id. */
  refs: Map<string, string>;
  /** Short reference to KPI name, to swap any reference Grok leaves in its text. */
  names: Map<string, string>;
};

/** Status in words Grok cannot misread: "Watch" alone was taken to mean on target. */
const statusMeaning: Record<KpiStatus, string> = {
  on_target: "On target (the target has been reached)",
  watch: "Watch (not yet at the target, but better than the threshold)",
  off_target: "Off target (worse than the threshold)",
  no_target: "No target set",
  no_data: "No readings yet",
};

/** First reading against the latest, allowing for whether higher or lower is better. */
export function seriesTrend(values: number[], direction: Direction): string {
  if (values.length < 3) return "too few readings to call a trend";
  const first = values[0];
  const last = values[values.length - 1];
  if (first === last) return "flat";
  const better = direction === "up" ? last > first : last < first;
  return better ? "improving" : "worsening";
}

const oneLine = (s: string, max = 200) => s.replace(/\s+/g, " ").trim().slice(0, max);

/** Turns KPIs into plain text for Grok, each with a short reference. */
export function briefInput(kpis: BriefKpi[], today: string): BriefInput {
  const refs = new Map<string, string>();
  const names = new Map<string, string>();
  const blocks: { stable: string; dated: string }[] = [];

  kpis.slice(0, BRIEF_MAX_KPIS).forEach((k, i) => {
    const ref = `K${i + 1}`;
    refs.set(ref, k.id);
    names.set(ref, oneLine(k.name, 120));
    const fmt = (v: number) => formatKpiValue(v, k.unit);
    const points = [...k.readings].slice(0, BRIEF_READINGS).reverse();
    const notes = k.readings
      .filter((r) => r.note && r.note.trim())
      .slice(0, 3)
      .map((r) => `${r.readOn}: ${oneLine(r.note!)}`);

    const lines = [
      `${ref}: ${oneLine(k.name, 120)}${k.isEngine ? " (economic engine)" : ""}`,
      `  Better when: ${k.direction === "up" ? "higher" : "lower"}`,
      `  Target: ${k.target === null ? "none" : fmt(k.target)}; threshold: ${k.threshold === null ? "none" : fmt(k.threshold)}`,
      `  Read: ${k.frequency}`,
      `  Status: ${statusMeaning[k.summary.status]}`,
      `  Change since the reading before: ${k.summary.trend === "none" ? "not enough readings" : k.summary.trend}`,
      `  Over all readings shown: ${seriesTrend(points.map((p) => p.value), k.direction)}`,
      `  Readings (oldest first): ${points.length ? points.map((p) => `${p.readOn} ${fmt(p.value)}`).join(", ") : "none"}`,
    ];
    if (notes.length) lines.push(`  Recent notes: ${notes.join(" | ")}`);
    if (k.team) lines.push(`  Team: ${oneLine(k.team.name, 80)}`);
    if (k.element) lines.push(`  Tracks strategy: ${oneLine(k.element.text)}`);
    lines.push(
      `  Active objectives moving it: ${k.objectives.length ? k.objectives.map((o) => oneLine(o.title, 120)).join("; ") : "none"}`,
    );
    blocks.push({ stable: lines.join("\n"), dated: k.summary.due ? "  A new reading is due." : "" });
  });

  const prompt = [
    `Today: ${today}`,
    `KPIs: ${refs.size}${kpis.length > refs.size ? ` (the first ${refs.size} of ${kpis.length})` : ""}`,
    "",
    ...blocks.map((b) => (b.dated ? `${b.stable}\n${b.dated}` : b.stable)),
  ].join("\n");

  return { prompt, fingerprintSource: blocks.map((b) => b.stable).join("\n"), refs, names };
}

/* ---------- What Grok returns ---------- */

export const briefTones = ["concern", "watch", "good", "no_data"] as const;
export type BriefTone = (typeof briefTones)[number];

export const rawBriefSchema = z.object({
  headline: z.string().min(1).max(600),
  items: z
    .array(z.object({ ref: z.string().max(10), tone: z.enum(briefTones), note: z.string().min(1).max(500) }))
    .max(BRIEF_MAX_KPIS),
  suggestions: z.array(z.object({ text: z.string().min(1).max(400), ref: z.string().max(10) })).max(3),
});
export type RawBrief = z.infer<typeof rawBriefSchema>;

/** The brief as stored: references swapped for KPI ids. */
export const briefSchema = z.object({
  headline: z.string(),
  items: z.array(z.object({ kpiId: z.string(), tone: z.enum(briefTones), note: z.string() })),
  suggestions: z.array(z.object({ text: z.string(), kpiId: z.string().nullable() })),
  kpiCount: z.number().int(),
});
export type KpiBrief = z.infer<typeof briefSchema>;

/** Swaps Grok's references for KPI ids, dropping any it made up and any repeats. */
export function resolveBrief(
  raw: RawBrief,
  refs: Map<string, string>,
  names: Map<string, string> = new Map(),
): KpiBrief {
  const clean = (text: string) => swapRefs(text.trim(), "K", names);
  const seen = new Set<string>();
  const items: KpiBrief["items"] = [];
  for (const item of raw.items) {
    const kpiId = refs.get(item.ref.trim().toUpperCase());
    if (!kpiId || seen.has(kpiId)) continue;
    seen.add(kpiId);
    items.push({ kpiId, tone: item.tone, note: clean(item.note) });
  }
  return {
    headline: clean(raw.headline),
    items,
    suggestions: raw.suggestions.map((s) => ({
      text: clean(s.text),
      kpiId: refs.get(s.ref.trim().toUpperCase()) ?? null,
    })),
    kpiCount: refs.size,
  };
}

/**
 * Replaces references such as "K1" or "(O2)" left in Grok's text with the names
 * they stand for. Unknown references are left alone.
 */
export function swapRefs(text: string, prefix: "K" | "O", names: Map<string, string>): string {
  const ref = new RegExp(`\\b${prefix}\\d+\\b`);
  // "(O2)" after a name adds nothing, so it is dropped; a bare "O2" becomes the name.
  const inBrackets = new RegExp(` ?\\(${ref.source}\\)`, "g");
  const bare = new RegExp(ref.source, "g");
  return text
    .replace(inBrackets, (match) => (names.has(match.replace(/[ ()]/g, "")) ? "" : match))
    .replace(bare, (match) => {
      const name = names.get(match);
      return name ? `“${name}”` : match;
    });
}

/** Reads a stored brief, or null if it can't be read. */
export function parseStoredBrief(content: string): KpiBrief | null {
  try {
    const parsed = briefSchema.safeParse(JSON.parse(content));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const toneLabel: Record<BriefTone, string> = {
  concern: "Needs attention",
  watch: "Keep an eye on",
  good: "Going well",
  no_data: "Not enough data",
};

/** Worst first. */
export const toneRank: Record<BriefTone, number> = { concern: 0, watch: 1, no_data: 2, good: 3 };
