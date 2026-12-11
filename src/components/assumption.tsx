import { Ban, CircleCheck, CircleDashed, CircleHelp, CircleX, Gauge, OctagonAlert, ThumbsUp, TriangleAlert } from "lucide-react";
import {
  type AssumptionConfidence,
  type AssumptionStatus,
  type TripwireState,
  confidenceLabel,
  statusLabel,
  tripwireStateLabel,
} from "@/lib/assumption";
import { cn } from "@/lib/utils";

const badge = "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap";

const confidenceStyle: Record<AssumptionConfidence, { icon: typeof CircleCheck; className: string }> = {
  untested: { icon: CircleHelp, className: "bg-muted text-muted-foreground" },
  holding: { icon: ThumbsUp, className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
  shaky: { icon: TriangleAlert, className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  disproved: { icon: CircleX, className: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200" },
};

/** What the evidence says so far, with an icon and words, never colour alone. */
export function ConfidenceBadge({ confidence }: { confidence: AssumptionConfidence }) {
  const { icon: Icon, className } = confidenceStyle[confidence];
  return (
    <span className={cn(badge, className)}>
      <Icon className="size-3" aria-hidden />
      {confidenceLabel[confidence].label}
    </span>
  );
}

const statusIcon: Record<Exclude<AssumptionStatus, "open">, typeof CircleCheck> = {
  confirmed: CircleCheck,
  disproved: CircleX,
  retired: Ban,
};

/** Shown once an assumption is settled; open ones need no badge. */
export function AssumptionStatusBadge({ status }: { status: AssumptionStatus }) {
  if (status === "open") return null;
  const Icon = statusIcon[status];
  return (
    <span className={cn(badge, "border bg-background text-foreground")}>
      <Icon className="size-3" aria-hidden />
      {statusLabel[status]}
    </span>
  );
}

const tripwireIcon: Record<Exclude<TripwireState, "none">, typeof CircleCheck> = {
  tripped: OctagonAlert,
  armed: Gauge,
  no_data: CircleDashed,
};

/** The tripwire's state. "Tripped" is loud on purpose: the KPI says the assumption may no longer hold. */
export function TripwireBadge({ state }: { state: TripwireState }) {
  if (state === "none") return null;
  const Icon = tripwireIcon[state];
  return (
    <span
      className={cn(
        badge,
        state === "tripped"
          ? "bg-red-600 text-white dark:bg-red-500 dark:text-red-950"
          : "bg-muted text-muted-foreground",
      )}
    >
      <Icon className="size-3" aria-hidden />
      {tripwireStateLabel[state]}
    </span>
  );
}
