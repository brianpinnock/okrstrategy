import { ArrowRightLeft, CircleCheck, CircleDashed, CircleSlash, DoorClosed, DoorOpen } from "lucide-react";
import { type DecisionStatus, type Reversibility, reversibilityLabel, statusLabel } from "@/lib/decision";
import { cn } from "@/lib/utils";

const statusStyle: Record<DecisionStatus, { icon: typeof CircleCheck; className: string }> = {
  proposed: { icon: CircleDashed, className: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200" },
  decided: { icon: CircleCheck, className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
  superseded: { icon: ArrowRightLeft, className: "bg-muted text-muted-foreground" },
  withdrawn: { icon: CircleSlash, className: "bg-muted text-muted-foreground" },
};

const pill = "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap";

/** Status with an icon and words, never colour alone. */
export function DecisionStatusBadge({ status }: { status: DecisionStatus }) {
  const { icon: Icon, className } = statusStyle[status];
  return (
    <span className={cn(pill, className)}>
      <Icon className="size-3" aria-hidden />
      {statusLabel[status]}
    </span>
  );
}

export function ReversibilityBadge({ value }: { value: Reversibility }) {
  const Icon = value === "one_way" ? DoorClosed : DoorOpen;
  return (
    <span
      className={cn(pill, value === "one_way" ? "border border-amber-400 text-amber-900 dark:text-amber-200" : "border text-muted-foreground")}
    >
      <Icon className="size-3" aria-hidden />
      {reversibilityLabel[value].label}
    </span>
  );
}
