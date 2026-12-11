import Link from "next/link";
import { CircleCheck, CircleDot } from "lucide-react";
import { type IssueStatus, issueStatusLabel, linkKindLabel } from "@/lib/meeting";
import { cn } from "@/lib/utils";

const pill = "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap";

/** Open or solved, with an icon and words, never colour alone. */
export function IssueStatusBadge({ status }: { status: IssueStatus }) {
  const Icon = status === "solved" ? CircleCheck : CircleDot;
  return (
    <span
      className={cn(
        pill,
        status === "solved"
          ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
          : "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
      )}
    >
      <Icon className="size-3" aria-hidden />
      {issueStatusLabel[status]}
    </span>
  );
}

type Linked = {
  objective: { id: string; title: string } | null;
  keyResult: { id: string; title: string; objectiveId: string } | null;
  kpi: { id: string; name: string } | null;
  risk: { id: string; title: string } | null;
};

/** What the issue is about, as a link, or nothing. */
export function IssueAbout({ issue, className }: { issue: Linked; className?: string }) {
  const target = issue.keyResult
    ? { kind: "key_result" as const, label: issue.keyResult.title, href: `/objectives/${issue.keyResult.objectiveId}` }
    : issue.objective
      ? { kind: "objective" as const, label: issue.objective.title, href: `/objectives/${issue.objective.id}` }
      : issue.kpi
        ? { kind: "kpi" as const, label: issue.kpi.name, href: `/kpis/${issue.kpi.id}` }
        : issue.risk
          ? { kind: "risk" as const, label: issue.risk.title, href: `/risks/${issue.risk.id}` }
          : null;
  if (!target) return null;
  return (
    <Link href={target.href} className={cn("min-w-0 break-words text-muted-foreground hover:underline", className)}>
      {linkKindLabel[target.kind]}: {target.label}
    </Link>
  );
}
