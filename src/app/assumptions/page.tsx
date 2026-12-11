import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OctagonAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { AssumptionStatusBadge, ConfidenceBadge, TripwireBadge } from "@/components/assumption";
import {
  assumptionAlerts,
  describeTripwire,
  reviewDue,
  sortAssumptions,
  tripwireState,
} from "@/lib/assumption";
import { latestReading, listAssumptions } from "@/lib/assumption-data";
import { dateCode, formatKpiValue, parseDateCode } from "@/lib/kpi";
import { requireCurrent } from "@/lib/session";
import { elementKinds } from "@/lib/strategy";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Assumptions" };

const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function AssumptionsPage({ searchParams }: PageProps<"/assumptions">) {
  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Assumptions</h1>
          <p className="max-w-prose text-sm text-muted-foreground">
            What would have to be true for your strategy to work. Write each one down, say how you will test it, and
            set a KPI tripwire that tells you when it may have stopped holding.
          </p>
        </div>
        <Link href="/assumptions/new" className={buttonVariants()}>
          Add assumption
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading assumptions…</p>}>
        <AssumptionList searchParams={searchParams} />
      </Suspense>
      <p className="text-xs text-muted-foreground/80">
        After A.G. Lafley and Roger Martin, Playing to Win (2013), and Rita McGrath and Ian MacMillan,
        &ldquo;Discovery-Driven Planning&rdquo; (HBR, 1995)
      </p>
    </div>
  );
}

const filters = {
  open: "Open",
  tripped: "Tripped",
  due: "Review due",
  settled: "Settled",
} as const;
type Filter = keyof typeof filters;

async function AssumptionList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const all = await listAssumptions(user, "all");
  const today = dateCode();
  const show: Filter = typeof params.show === "string" && params.show in filters ? (params.show as Filter) : "open";
  const element = typeof params.element === "string" ? params.element : null;
  const objective = typeof params.objective === "string" ? params.objective : null;

  const linked = all.filter((a) => (!element || a.elementId === element) && (!objective || a.objectiveId === objective));
  const open = linked.filter((a) => a.status === "open");
  const settled = linked.filter((a) => a.status !== "open");
  const alerts = assumptionAlerts(linked, today, latestReading);
  const counts: Record<Filter, number> = {
    open: open.length,
    tripped: alerts.tripped.length,
    due: alerts.reviewDue.length,
    settled: settled.length,
  };
  const rows =
    show === "settled"
      ? [...settled].sort((a, b) => (b.resolvedAt?.getTime() ?? 0) - (a.resolvedAt?.getTime() ?? 0))
      : sortAssumptions(show === "tripped" ? alerts.tripped : show === "due" ? alerts.reviewDue : open, today, latestReading);

  const linkName = element
    ? all.find((a) => a.element?.id === element)?.element?.text
    : objective
      ? all.find((a) => a.objective?.id === objective)?.objective?.title
      : null;
  const query = (f: Filter) => {
    const q = new URLSearchParams();
    if (f !== "open") q.set("show", f);
    if (element) q.set("element", element);
    if (objective) q.set("objective", objective);
    const s = q.toString();
    return s ? `/assumptions?${s}` : "/assumptions";
  };
  const newHref = element ? `/assumptions/new?element=${element}` : objective ? `/assumptions/new?objective=${objective}` : "/assumptions/new";

  return (
    <>
      {alerts.tripped.length > 0 && show !== "tripped" && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-4 text-sm dark:border-red-800 dark:bg-red-950/40"
        >
          <OctagonAlert className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden />
          <span>
            <span className="font-medium">
              {alerts.tripped.length === 1 ? "1 tripwire has gone off." : `${alerts.tripped.length} tripwires have gone off.`}
            </span>{" "}
            The KPI says {alerts.tripped.length === 1 ? "an assumption" : "some assumptions"} may no longer hold. Look at
            the evidence, then confirm, disprove or change the plan.
          </span>
        </p>
      )}

      {(element || objective) && (
        <p className="text-sm">
          Showing assumptions behind <span className="font-medium">{linkName ?? (element ? "this choice" : "this objective")}</span>
          {" · "}
          <Link href="/assumptions" className="underline">
            show all
          </Link>
        </p>
      )}

      <nav aria-label="Which assumptions" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {(Object.keys(filters) as Filter[]).map((f) => (
          <Link
            key={f}
            href={query(f)}
            aria-current={show === f ? "page" : undefined}
            className={cn(show === f ? "font-medium" : "underline", f === "tripped" && counts.tripped > 0 && "text-red-700 dark:text-red-400")}
          >
            {filters[f]} ({counts[f]})
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {show === "settled"
            ? "Nothing confirmed, disproved or retired yet."
            : show === "tripped"
              ? "No tripwires have gone off."
              : show === "due"
                ? "No reviews are due."
                : (
                  <>
                    No open assumptions yet. Ask what would have to be true for each strategic choice to work, and{" "}
                    <Link href={newHref} className="underline">
                      add the first
                    </Link>
                    .
                  </>
                )}
        </p>
      ) : (
        <ul className="grid gap-2">
          {rows.map((a) => {
            const latest = latestReading(a);
            const state = tripwireState(a, latest);
            const due = reviewDue(a, today);
            const tripwire = describeTripwire(a, a.kpi);
            return (
              <li key={a.id}>
                <Link
                  href={`/assumptions/${a.id}`}
                  className={cn(
                    "grid gap-1.5 rounded-xl border bg-background px-4 py-3 text-sm transition-colors hover:border-foreground/30",
                    state === "tripped" && "border-red-300 dark:border-red-800",
                  )}
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <TripwireBadge state={state === "tripped" ? state : "none"} />
                    <ConfidenceBadge confidence={a.confidence} />
                    <AssumptionStatusBadge status={a.status} />
                  </span>
                  <span className="font-medium">{a.statement}</span>
                  {tripwire && (
                    <span className={state === "tripped" ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}>
                      {tripwire}
                      {latest !== null && a.kpi ? ` · latest ${formatKpiValue(latest, a.kpi.unit)}` : " · no reading yet"}
                    </span>
                  )}
                  <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground">
                    <span>
                      {a.element
                        ? `${elementKinds[a.element.kind].singular}: ${a.element.text}`
                        : a.objective
                          ? `${a.objective.period} · ${a.objective.title}`
                          : "The strategy as a whole"}
                    </span>
                    <span>{a.owner ? a.owner.name : "No owner"}</span>
                    {a.reviewOn && a.status === "open" && (
                      <span className={due ? "text-amber-700 dark:text-amber-400" : undefined}>
                        {due ? "Review due " : "Review "}
                        {shortDate.format(parseDateCode(a.reviewOn))}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
