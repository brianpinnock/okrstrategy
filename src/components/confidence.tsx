import { TriangleAlert } from "lucide-react";
import { type ConfidenceSignal, kindLabel } from "@/lib/confidence";
import { Badge } from "@/components/ui/badge";

const W = 96;
const H = 28;
const PAD = 4;
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/**
 * Confidence over recent check-ins, oldest to newest, on a fixed 1–10 scale.
 * One series, so no legend; each point has a hover title, and the check-in
 * list beside it is the table view.
 */
export function ConfidenceSparkline({ points }: { points: { confidence: number; at: Date }[] }) {
  if (points.length < 2) return null;
  const x = (i: number) => PAD + (i * (W - PAD * 2)) / (points.length - 1);
  const y = (v: number) => PAD + ((10 - v) * (H - PAD * 2)) / 9;
  const path = points.map((p, i) => `${x(i)},${y(p.confidence)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <svg
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Confidence over the last ${points.length} check-ins: ${points.map((p) => p.confidence).join(", ")} out of 10`}
      className="shrink-0 overflow-visible text-foreground/70"
    >
      <line x1={PAD} x2={W - PAD} y1={y(5.5)} y2={y(5.5)} className="stroke-border" strokeDasharray="2 3" />
      <polyline points={path} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(points.length - 1)} cy={y(last.confidence)} r={4} fill="currentColor" className="stroke-background" strokeWidth={2} />
      {points.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.confidence)} r={8} fill="transparent">
          <title>{`${day.format(p.at)}: confidence ${p.confidence}/10`}</title>
        </circle>
      ))}
    </svg>
  );
}

/** Amber warning, always with an icon and words, never colour alone. */
export function ConfidenceAlert({ signal }: { signal: ConfidenceSignal["status"] | ConfidenceSignal }) {
  const status = typeof signal === "string" ? signal : signal.status;
  if (status !== "falling" && status !== "low") return null;
  const detail =
    typeof signal === "string" || signal.latest === null
      ? ""
      : status === "falling"
        ? ` (${signal.change} to ${signal.latest}/10)`
        : ` (${signal.latest}/10)`;
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      <TriangleAlert className="size-3" aria-hidden />
      {status === "falling" ? "Confidence falling" : "Low confidence"}
      {detail}
    </span>
  );
}

export function KindBadge({ kind }: { kind: "committed" | "stretch" }) {
  return (
    <Badge variant="outline">{kindLabel[kind]}</Badge>
  );
}
