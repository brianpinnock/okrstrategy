import { z } from "zod";
import { confidenceSignal } from "./confidence";
import { dateCode } from "./kpi";
import { swapRefs } from "./kpi-brief";
import { formatPercent, keyResultProgress, objectiveProgress } from "./progress";

/**
 * The check-in brief: Grok's short read of how a team's objectives are going
 * this quarter, from their key results' weekly check-ins (progress, confidence
 * and notes). Pure (no database, no network) so it can be tested.
 */

export const CHECKIN_BRIEF_CHECKINS = 8;

export type BriefObjective = {
  id: string;
  title: string;
  kind: "committed" | "stretch";
  isTopPriority: boolean;
  owner: { name: string };
  keyResults: {
    title: string;
    startValue: number;
    targetValue: number;
    currentValue: number;
    unit: string | null;
    /** Newest first, as the database returns them. */
    checkIns: { value: number; confidence: number; note: string | null; createdAt: Date }[];
  }[];
};

export type CheckinBriefInput = {
  prompt: string;
  /** The same data without anything that changes by date alone. */
  fingerprintSource: string;
  /** Short reference ("O1") to objective id. */
  refs: Map<string, string>;
  /** Short reference to objective title, to swap any reference Grok leaves in its text. */
  names: Map<string, string>;
};

const oneLine = (s: string, max = 200) => s.replace(/\s+/g, " ").trim().slice(0, max);
const withUnit = (v: number, unit: string | null) => `${Number(v.toFixed(2))}${unit ? ` ${unit}` : ""}`;

/** How far through a quarter period ("2027-Q1") a date is, from 0 to 1. */
export function quarterElapsed(period: string, today: Date): number | null {
  const m = /^(\d{4})-Q([1-4])$/.exec(period);
  if (!m) return null;
  const year = Number(m[1]);
  const q = Number(m[2]);
  const start = Date.UTC(year, (q - 1) * 3, 1);
  const end = Date.UTC(year, q * 3, 1);
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.min(1, Math.max(0, (now - start) / (end - start)));
}

const DAY = 24 * 60 * 60 * 1000;

/** Turns a quarter's objectives into plain text for Grok, each with a short reference. */
export function checkinBriefInput(
  objectives: BriefObjective[],
  period: string,
  scopeName: string,
  today: Date,
): CheckinBriefInput {
  const refs = new Map<string, string>();
  const names = new Map<string, string>();
  const stable: string[] = [];
  const dated: string[] = [];

  objectives.forEach((o, i) => {
    const ref = `O${i + 1}`;
    refs.set(ref, o.id);
    names.set(ref, oneLine(o.title, 160));
    const lines = [
      `${ref}: ${oneLine(o.title, 160)}${o.isTopPriority ? " (top priority)" : ""}`,
      `  Type: ${o.kind === "stretch" ? "stretch (about 70% counts as success)" : "must-hit (expected to reach 100%)"}; owner: ${oneLine(o.owner.name, 60)}`,
      `  Progress: ${formatPercent(objectiveProgress(o.keyResults))}`,
    ];
    let lastCheckIn: Date | null = null;
    o.keyResults.forEach((kr, j) => {
      const history = kr.checkIns.slice(0, CHECKIN_BRIEF_CHECKINS).reverse();
      const signal = confidenceSignal(history.map((c) => c.confidence));
      lines.push(
        `  KR${j + 1}: ${oneLine(kr.title, 160)}. From ${withUnit(kr.startValue, kr.unit)} to ${withUnit(kr.targetValue, kr.unit)}, now ${withUnit(kr.currentValue, kr.unit)} (${formatPercent(keyResultProgress(kr))}).`,
        `    Check-ins (oldest first, value and confidence out of 10): ${
          history.length
            ? history.map((c) => `${dateCode(c.createdAt)} ${withUnit(c.value, kr.unit)} conf ${c.confidence}`).join(", ")
            : "none"
        }${signal.status === "low" ? "; confidence is low" : signal.status === "falling" ? "; confidence is falling" : ""}`,
      );
      const notes = kr.checkIns
        .filter((c) => c.note && c.note.trim())
        .slice(0, 3)
        .map((c) => `${dateCode(c.createdAt)}: ${oneLine(c.note!)}`);
      if (notes.length) lines.push(`    Recent notes: ${notes.join(" | ")}`);
      const newest = kr.checkIns[0]?.createdAt;
      if (newest && (!lastCheckIn || newest > lastCheckIn)) lastCheckIn = newest;
    });
    if (o.keyResults.length === 0) lines.push("  No key results yet.");
    stable.push(lines.join("\n"));
    const last = lastCheckIn as Date | null;
    dated.push(
      last
        ? `  Last check-in: ${Math.floor((today.getTime() - last.getTime()) / DAY)} days ago`
        : "  No check-ins yet",
    );
  });

  const elapsed = quarterElapsed(period, today);
  const prompt = [
    `Today: ${dateCode(today)}`,
    `Quarter: ${period}${elapsed === null ? "" : `, ${formatPercent(elapsed)} of the way through`}`,
    `Team: ${oneLine(scopeName, 80)}`,
    `Objectives: ${refs.size}`,
    "",
    ...stable.map((s, i) => `${s}\n${dated[i]}`),
  ].join("\n");

  return { prompt, fingerprintSource: [period, ...stable].join("\n"), refs, names };
}

/* ---------- What Grok returns ---------- */

export const checkinTones = ["off_track", "at_risk", "on_track", "no_data"] as const;
export type CheckinTone = (typeof checkinTones)[number];

export const rawCheckinBriefSchema = z.object({
  headline: z.string().min(1).max(600),
  items: z
    .array(z.object({ ref: z.string().max(10), tone: z.enum(checkinTones), note: z.string().min(1).max(500) }))
    .max(20),
  suggestions: z.array(z.object({ text: z.string().min(1).max(400), ref: z.string().max(10) })).max(3),
});
export type RawCheckinBrief = z.infer<typeof rawCheckinBriefSchema>;

export const checkinBriefSchema = z.object({
  headline: z.string(),
  items: z.array(z.object({ objectiveId: z.string(), tone: z.enum(checkinTones), note: z.string() })),
  suggestions: z.array(z.object({ text: z.string(), objectiveId: z.string().nullable() })),
});
export type CheckinBrief = z.infer<typeof checkinBriefSchema>;

/** Swaps Grok's references for objective ids, dropping made-up ones and repeats. */
export function resolveCheckinBrief(
  raw: RawCheckinBrief,
  refs: Map<string, string>,
  names: Map<string, string> = new Map(),
): CheckinBrief {
  const clean = (text: string) => swapRefs(text.trim(), "O", names);
  const seen = new Set<string>();
  const items: CheckinBrief["items"] = [];
  for (const item of raw.items) {
    const objectiveId = refs.get(item.ref.trim().toUpperCase());
    if (!objectiveId || seen.has(objectiveId)) continue;
    seen.add(objectiveId);
    items.push({ objectiveId, tone: item.tone, note: clean(item.note) });
  }
  return {
    headline: clean(raw.headline),
    items,
    suggestions: raw.suggestions.map((s) => ({
      text: clean(s.text),
      objectiveId: refs.get(s.ref.trim().toUpperCase()) ?? null,
    })),
  };
}

export function parseStoredCheckinBrief(content: string): CheckinBrief | null {
  try {
    const parsed = checkinBriefSchema.safeParse(JSON.parse(content));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const checkinToneLabel: Record<CheckinTone, string> = {
  off_track: "Off track",
  at_risk: "At risk",
  on_track: "On track",
  no_data: "Not enough check-ins",
};

export const checkinToneRank: Record<CheckinTone, number> = { off_track: 0, at_risk: 1, no_data: 2, on_track: 3 };

/** The key a brief is stored under: a team id, or "workspace" for goals with no team. */
export const scopeKey = (teamId: string | null) => teamId ?? "workspace";
