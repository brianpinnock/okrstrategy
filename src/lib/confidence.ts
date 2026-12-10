/**
 * Reading the trend in weekly confidence scores (1 to 10), after Christina
 * Wodtke's weekly confidence ratings in Radical Focus (2015).
 */

/** A drop of this many points between check-ins counts as falling. */
export const FALL_THRESHOLD = 2;

/** At or below this, confidence is low whatever the trend. */
export const LOW_CONFIDENCE = 4;

export type ConfidenceSignal = {
  status: "none" | "ok" | "falling" | "low";
  latest: number | null;
  /** Change since the previous check-in; null with fewer than two. */
  change: number | null;
};

/** Takes check-ins oldest first. */
export function confidenceSignal(scores: number[]): ConfidenceSignal {
  if (scores.length === 0) return { status: "none", latest: null, change: null };
  const latest = scores[scores.length - 1];
  const change = scores.length > 1 ? latest - scores[scores.length - 2] : null;
  if (latest <= LOW_CONFIDENCE) return { status: "low", latest, change };
  if (change !== null && change <= -FALL_THRESHOLD) return { status: "falling", latest, change };
  return { status: "ok", latest, change };
}

/** The worst signal among several key results, for flagging an objective. */
export function worstSignal(signals: ConfidenceSignal[]): ConfidenceSignal["status"] {
  if (signals.some((s) => s.status === "low")) return "low";
  if (signals.some((s) => s.status === "falling")) return "falling";
  if (signals.some((s) => s.status === "ok")) return "ok";
  return "none";
}

export const kindLabel = { committed: "Must-hit", stretch: "Stretch" } as const;

export const kindHint = {
  committed: "Expected to reach 100%. Missing it is a surprise worth explaining.",
  stretch: "Ambitious on purpose. Reaching about 70% counts as success.",
} as const;
