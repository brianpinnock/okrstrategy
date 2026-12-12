import { z } from "zod";
import { confidenceSignal } from "./confidence";
import { dateCode } from "./kpi";
import { swapRefs } from "./kpi-brief";
import { formatPercent, keyResultProgress, objectiveProgress } from "./progress";
import { forecastFacts, forecastKeyResult } from "./forecast";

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
  /** The app's tone for each reference. Grok's notes are written to match it. */
  statuses: Map<string, CheckinTone>;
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

/** Check-ins older than this count as stopped. */
export const STALE_DAYS = 14;
/** Points behind the expected pace that make an objective at risk, and off track. */
export const AT_RISK_GAP = 0.1;
export const OFF_TRACK_GAP = 0.25;
/** Within this many points of the expected pace counts as on pace. */
const ON_PACE_BAND = 0.05;

/** Where progress should be by now: stretch goals aim for about 70%, must-hit goals for 100%. */
export function expectedProgress(kind: "committed" | "stretch", elapsed: number): number {
  return elapsed * (kind === "stretch" ? 0.7 : 1);
}

/** "ahead of pace by 12 points", "behind pace by 18 points" or "on pace". */
export function paceWords(gap: number): string {
  if (Math.abs(gap) < ON_PACE_BAND) return "on pace";
  const points = Math.round(Math.abs(gap) * 100);
  return `${gap > 0 ? "ahead of" : "behind"} pace by ${points} point${points === 1 ? "" : "s"}`;
}

/** Which way the numbers should move, in words. */
export function directionWords(kr: { startValue: number; targetValue: number }): string {
  if (kr.targetValue < kr.startValue) return "lower is better: falling numbers are good news";
  if (kr.targetValue > kr.startValue) return "higher is better";
  return "hold the value at the target";
}

/** The confidence trend in words, from scores oldest first. */
export function confidenceWords(scores: number[]): string {
  if (scores.length === 0) return "no check-ins yet";
  const signal = confidenceSignal(scores);
  if (signal.status === "low") return `low (${signal.latest}/10)`;
  if (scores.length < 2) return `${signal.latest}/10, too few check-ins to call a trend`;
  if (signal.status === "falling") return `falling (from ${scores[scores.length - 2]} to ${signal.latest})`;
  const first = scores[0];
  if (signal.latest! > first) return `rising (from ${first} to ${signal.latest})`;
  if (signal.latest! < first) return `slipping (from ${first} to ${signal.latest}), not sharply`;
  return `steady at ${signal.latest}/10`;
}

export type ObjectiveStatus = {
  tone: CheckinTone;
  /** Progress minus where it should be by now, as a fraction; null before any check-in. */
  gap: number | null;
  /** The reasons for the tone, in words, for Grok to repeat. */
  reasons: string[];
};

/**
 * The app's own call on an objective, so Grok never has to work it out:
 * no_data without check-ins; off track when far behind pace or confidence is
 * low; at risk when behind pace, confidence is falling or check-ins have
 * stopped; otherwise on track.
 */
export function objectiveStatus(o: BriefObjective, elapsed: number | null, today: Date): ObjectiveStatus {
  const withCheckIns = o.keyResults.filter((kr) => kr.checkIns.length > 0);
  if (withCheckIns.length === 0) {
    return { tone: "no_data", gap: null, reasons: [o.keyResults.length === 0 ? "no key results yet" : "no check-ins yet"] };
  }
  const reasons: string[] = [];
  const gap = elapsed === null ? null : objectiveProgress(o.keyResults) - expectedProgress(o.kind, elapsed);
  if (gap !== null) reasons.push(paceWords(gap));

  const signals = o.keyResults.map((kr) =>
    confidenceSignal(kr.checkIns.slice(0, CHECKIN_BRIEF_CHECKINS).reverse().map((c) => c.confidence)),
  );
  const low = signals.filter((x) => x.status === "low").length;
  const falling = signals.filter((x) => x.status === "falling").length;
  if (low) reasons.push(`confidence is low on ${low} key result${low === 1 ? "" : "s"}`);
  if (falling) reasons.push(`confidence is falling on ${falling} key result${falling === 1 ? "" : "s"}`);

  const newest = Math.max(...withCheckIns.map((kr) => kr.checkIns[0].createdAt.getTime()));
  const days = Math.floor((today.getTime() - newest) / DAY);
  const stale = days > STALE_DAYS;
  if (stale) reasons.push(`no check-in for ${days} days`);
  const unchecked = o.keyResults.length - withCheckIns.length;
  if (unchecked) reasons.push(`${unchecked} key result${unchecked === 1 ? " has" : "s have"} no check-ins`);

  let tone: CheckinTone = "on_track";
  if ((gap !== null && gap <= -OFF_TRACK_GAP) || low > 0) tone = "off_track";
  else if ((gap !== null && gap <= -AT_RISK_GAP) || falling > 0 || stale) tone = "at_risk";
  return { tone, gap, reasons };
}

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

  const elapsed = quarterElapsed(period, today);
  const statuses = new Map<string, CheckinTone>();

  objectives.forEach((o, i) => {
    const ref = `O${i + 1}`;
    refs.set(ref, o.id);
    names.set(ref, oneLine(o.title, 160));
    const lines = [
      `${ref}: ${oneLine(o.title, 160)}${o.isTopPriority ? " (top priority)" : ""}`,
      `  Type: ${o.kind === "stretch" ? "stretch (about 70% counts as success)" : "must-hit (expected to reach 100%)"}; owner: ${oneLine(o.owner.name, 60)}`,
      `  Progress: ${formatPercent(objectiveProgress(o.keyResults))} (average of its key results)`,
    ];
    let lastCheckIn: Date | null = null;
    const krPace: string[] = [];
    const krForecast: string[] = [];
    o.keyResults.forEach((kr, j) => {
      const history = kr.checkIns.slice(0, CHECKIN_BRIEF_CHECKINS).reverse();
      lines.push(
        `  KR${j + 1}: ${oneLine(kr.title, 160)}. From ${withUnit(kr.startValue, kr.unit)} to ${withUnit(kr.targetValue, kr.unit)}, now ${withUnit(kr.currentValue, kr.unit)} (${formatPercent(keyResultProgress(kr))} of the way); ${directionWords(kr)}.`,
        `    Check-ins (oldest first, value and confidence out of 10): ${
          history.length
            ? history.map((c) => `${dateCode(c.createdAt)} ${withUnit(c.value, kr.unit)} conf ${c.confidence}`).join(", ")
            : "none"
        }. Confidence: ${confidenceWords(history.map((c) => c.confidence))}.`,
      );
      if (elapsed !== null && kr.checkIns.length > 0) {
        krPace.push(`KR${j + 1} ${paceWords(keyResultProgress(kr) - expectedProgress(o.kind, elapsed))}`);
      }
      const forecast = forecastKeyResult({
        startValue: kr.startValue,
        targetValue: kr.targetValue,
        unit: kr.unit,
        checkIns: kr.checkIns,
        period,
        successFraction: expectedProgress(o.kind, 1),
      });
      krForecast.push(`KR${j + 1} ${forecastFacts(forecast, kr.unit)}`);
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
    const status = objectiveStatus(o, elapsed, today);
    statuses.set(ref, status.tone);
    dated.push(
      [
        last ? `  Last check-in: ${Math.floor((today.getTime() - last.getTime()) / DAY)} days ago` : "  No check-ins yet",
        ...(krPace.length ? [`  Pace by key result: ${krPace.join("; ")}`] : []),
        ...(krForecast.length ? [`  Forecast by key result (from the app, trend of check-ins): ${krForecast.join("; ")}`] : []),
        `  Status (from the app, final): ${checkinToneLabel[status.tone]} – ${status.reasons.join("; ")}`,
      ].join("\n"),
    );
  });

  const prompt = [
    `Today: ${dateCode(today)}`,
    `Quarter: ${period}${elapsed === null ? "" : `, ${formatPercent(elapsed)} of the way through`}`,
    `Team: ${oneLine(scopeName, 80)}`,
    `Objectives: ${refs.size}`,
    "",
    ...stable.map((s, i) => `${s}\n${dated[i]}`),
  ].join("\n");

  return { prompt, fingerprintSource: [period, ...stable].join("\n"), refs, names, statuses };
}

/* ---------- What Grok returns ---------- */

export const checkinTones = ["off_track", "at_risk", "on_track", "no_data"] as const;
export type CheckinTone = (typeof checkinTones)[number];

export const rawCheckinBriefSchema = z.object({
  headline: z.string().min(1).max(600),
  items: z
    .array(
      z.object({
        ref: z.string().max(10),
        // The app sets the tone; anything Grok sends here is ignored.
        tone: z.enum(checkinTones).optional(),
        note: z.string().min(1).max(500),
      }),
    )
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
  statuses: Map<string, CheckinTone> = new Map(),
): CheckinBrief {
  const clean = (text: string) => swapRefs(text.trim(), "O", names);
  const seen = new Set<string>();
  const items: CheckinBrief["items"] = [];
  for (const item of raw.items) {
    const ref = item.ref.trim().toUpperCase();
    const objectiveId = refs.get(ref);
    if (!objectiveId || seen.has(objectiveId)) continue;
    seen.add(objectiveId);
    items.push({ objectiveId, tone: statuses.get(ref) ?? item.tone ?? "no_data", note: clean(item.note) });
  }
  // Most at risk first, whatever order Grok used.
  items.sort((a, b) => checkinToneRank[a.tone] - checkinToneRank[b.tone]);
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
