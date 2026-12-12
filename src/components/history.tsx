import { CircleCheck, CircleDashed, CircleMinus, CirclePlus, CircleSlash, CircleX, Pencil, TrendingUp, Zap, Hand } from "lucide-react";
import type { ChangeType, KeyResultOutcome, Outcome } from "@/lib/strategy-history";
import { outcomeLabel } from "@/lib/strategy-history";
import { cn } from "@/lib/utils";

const pill = "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap";

export const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const dateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** How a version was saved, with an icon and words. */
export function VersionKindBadge({ kind }: { kind: "manual" | "period_close" }) {
  const Icon = kind === "manual" ? Hand : Zap;
  return (
    <span className={cn(pill, "border text-muted-foreground")}>
      <Icon className="size-3" aria-hidden />
      {kind === "manual" ? "Saved by hand" : "Saved at period close"}
    </span>
  );
}

const changeStyle: Record<ChangeType, { icon: typeof CirclePlus; label: string; className: string }> = {
  added: { icon: CirclePlus, label: "Added", className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
  removed: { icon: CircleMinus, label: "Removed", className: "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200" },
  changed: { icon: Pencil, label: "Changed", className: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200" },
};

export function ChangeBadge({ type }: { type: ChangeType }) {
  const { icon: Icon, label, className } = changeStyle[type];
  return (
    <span className={cn(pill, className)}>
      <Icon className="size-3" aria-hidden />
      {label}
    </span>
  );
}

const outcomeStyle: Record<Outcome, { icon: typeof CirclePlus; className: string }> = {
  delivered: { icon: CircleCheck, className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
  progress: { icon: TrendingUp, className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  missed: { icon: CircleX, className: "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200" },
  open: { icon: CircleDashed, className: "bg-muted text-muted-foreground" },
  dropped: { icon: CircleSlash, className: "bg-muted text-muted-foreground" },
  added: { icon: CirclePlus, className: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200" },
};

/** How a promised objective turned out, with an icon and words. */
export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  const { icon: Icon, className } = outcomeStyle[outcome];
  return (
    <span className={cn(pill, className)}>
      <Icon className="size-3" aria-hidden />
      {outcomeLabel[outcome]}
    </span>
  );
}

const krStyle: Record<KeyResultOutcome["status"], { icon: typeof CirclePlus; label: string; className: string }> = {
  met: { icon: CircleCheck, label: "Target met", className: "text-emerald-800 dark:text-emerald-300" },
  short: { icon: CircleX, label: "Fell short", className: "text-rose-800 dark:text-rose-300" },
  dropped: { icon: CircleSlash, label: "Dropped", className: "text-muted-foreground" },
  added: { icon: CirclePlus, label: "Added later", className: "text-sky-800 dark:text-sky-300" },
};

export function KeyResultStatus({ status }: { status: KeyResultOutcome["status"] }) {
  const { icon: Icon, label, className } = krStyle[status];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-medium whitespace-nowrap", className)}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}
