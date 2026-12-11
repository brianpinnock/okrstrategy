/**
 * Horizon tags: which horizon of growth a goal belongs to, and whether the
 * current goals are spread across them the way the workspace intends.
 *
 * After Mehrdad Baghai, Stephen Coley and David White, The Alchemy of Growth
 * (McKinsey, 1999): three horizons that run at the same time, not one after
 * another. Steve Blank ("McKinsey's Three Horizons Model defined innovation
 * for years. Here's why it no longer applies", HBR, 2019) points out that the
 * horizons are about the kind of innovation as much as about time, so the
 * names here describe the work, not a date.
 *
 * The 70/20/10 target is a common rule of thumb, not a law. This file is pure
 * so it can be tested.
 */

/** Kept in step with the `horizon` column's values in src/db/schema.ts. */
export const horizons = ["core", "emerging", "options"] as const;
export type Horizon = (typeof horizons)[number];

export const horizonInfo: Record<Horizon, { label: string; hint: string }> = {
  core: { label: "Core", hint: "Defend and extend today's business" },
  emerging: { label: "Emerging", hint: "Build the next business" },
  options: { label: "Options", hint: "Explore future bets" },
};

/** Whole percentages for each horizon. A target adds up to 100. */
export type Mix = Record<Horizon, number>;

export const DEFAULT_MIX: Mix = { core: 70, emerging: 20, options: 10 };

/** How many points off target a horizon can be before the mix counts as off. */
export const MIX_TOLERANCE = 20;
/** From this many points off, the verdict says the mix leans one way. */
export const MIX_LEAN = 10;

export function parseHorizon(value: unknown): Horizon | null {
  return typeof value === "string" && (horizons as readonly string[]).includes(value) ? (value as Horizon) : null;
}

/** The workspace's target mix, or the rule of thumb when none is saved. */
export function targetMix(
  row: { horizonCore: number | null; horizonEmerging: number | null; horizonOptions: number | null } | null,
): Mix {
  if (!row || row.horizonCore === null || row.horizonEmerging === null || row.horizonOptions === null) {
    return DEFAULT_MIX;
  }
  return { core: row.horizonCore, emerging: row.horizonEmerging, options: row.horizonOptions };
}

export const isDefaultMix = (mix: Mix) => horizons.every((h) => mix[h] === DEFAULT_MIX[h]);

/** Checks a target the user typed: whole numbers from 0 to 100 that add up to 100. */
export function validateMix(mix: Mix): string | null {
  if (horizons.some((h) => !Number.isInteger(mix[h]) || mix[h] < 0 || mix[h] > 100)) {
    return "Use whole numbers from 0 to 100";
  }
  const sum = horizons.reduce((n, h) => n + mix[h], 0);
  return sum === 100 ? null : `The three must add up to 100. They add up to ${sum}.`;
}

/**
 * Rounds shares to whole percentages that still add up to 100, giving the
 * leftover points to the largest remainders.
 */
export function roundMix(shares: Record<Horizon, number>): Mix {
  const total = horizons.reduce((n, h) => n + shares[h], 0);
  if (total <= 0) return { core: 0, emerging: 0, options: 0 };
  const exact = horizons.map((h) => ({ h, v: (shares[h] / total) * 100 }));
  const mix = Object.fromEntries(exact.map(({ h, v }) => [h, Math.floor(v)])) as Mix;
  let left = 100 - horizons.reduce((n, h) => n + mix[h], 0);
  for (const { h } of [...exact].sort((a, b) => (b.v % 1) - (a.v % 1) || horizons.indexOf(a.h) - horizons.indexOf(b.h))) {
    if (left <= 0) break;
    mix[h] += 1;
    left -= 1;
  }
  return mix;
}

export type GoalForMix = { horizon: Horizon | null; progress: number };

export type MixResult = {
  /** Goals looked at, tagged or not. */
  total: number;
  /** Goals with no horizon yet. They are left out of the percentages. */
  untagged: number;
  counts: Record<Horizon, number>;
  /** Share of tagged goals in each horizon, or null when none is tagged. */
  byCount: Mix | null;
  /** Share of progress made, by horizon, or null when no tagged goal has moved. */
  byProgress: Mix | null;
};

export function horizonMix(goals: GoalForMix[]): MixResult {
  const counts: Record<Horizon, number> = { core: 0, emerging: 0, options: 0 };
  const progress: Record<Horizon, number> = { core: 0, emerging: 0, options: 0 };
  let untagged = 0;
  for (const g of goals) {
    if (!g.horizon) {
      untagged += 1;
      continue;
    }
    counts[g.horizon] += 1;
    progress[g.horizon] += Math.min(1, Math.max(0, g.progress));
  }
  const tagged = goals.length - untagged;
  const moved = horizons.reduce((n, h) => n + progress[h], 0);
  return {
    total: goals.length,
    untagged,
    counts,
    byCount: tagged > 0 ? roundMix(counts) : null,
    byProgress: moved > 0 ? roundMix(progress) : null,
  };
}

export type Verdict = {
  /**
   * none: nothing tagged. ok: within MIX_LEAN points everywhere. lean: some
   * horizon is MIX_LEAN or more away. off: some horizon is more than the tolerance away.
   */
  tone: "none" | "ok" | "lean" | "off";
  text: string;
  /** The horizon furthest from target, if any is tagged. */
  furthest: Horizon | null;
};

const lower = (h: Horizon) => horizonInfo[h].label.toLowerCase();

/** A plain-words reading of the mix by count against the target. */
export function mixVerdict(result: MixResult, target: Mix, tolerance = MIX_TOLERANCE): Verdict {
  const actual = result.byCount;
  if (!actual) {
    return {
      tone: "none",
      text: result.total === 0 ? "No goals to weigh yet" : "No goal has a horizon yet",
      furthest: null,
    };
  }
  // Furthest from target; ties go to the earlier horizon.
  const furthest = horizons.reduce((a, b) =>
    Math.abs(actual[b] - target[b]) > Math.abs(actual[a] - target[a]) ? b : a,
  );
  const gap = actual[furthest] - target[furthest];
  const figures = `${actual[furthest]}% against a ${target[furthest]}% target`;
  if (Math.abs(gap) >= MIX_LEAN) {
    return {
      tone: Math.abs(gap) > tolerance ? "off" : "lean",
      text: `${gap > 0 ? "Heavy" : "Light"} on ${lower(furthest)}: ${figures}`,
      furthest,
    };
  }
  if (gap === 0) return { tone: "ok", text: "On target in every horizon", furthest: null };
  return {
    tone: "ok",
    text: `Close to target. Furthest off is ${lower(furthest)}: ${figures}`,
    furthest,
  };
}

/** True when there are tagged goals but none of them builds or explores beyond today's business. */
export function noFutureBets(result: MixResult): boolean {
  return result.total > 0 && result.counts.emerging === 0 && result.counts.options === 0;
}

/** "Core 3 · Emerging 1 · Options 0 · 2 untagged", for one line of text. */
export function mixLine(result: MixResult): string {
  const parts = horizons.map((h) => `${horizonInfo[h].label} ${result.counts[h]}`);
  if (result.untagged > 0) parts.push(`${result.untagged} untagged`);
  return parts.join(" · ");
}
