import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CalendarClock, Gauge, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { KpiSparkline, KpiStatusBadge, KpiTrend } from "@/components/kpi";
import { KpiBriefPanel } from "@/components/kpi-brief";
import { grokEnabled } from "@/lib/grok";
import { KPI_GUIDE, formatKpiValue, frequencyLabel } from "@/lib/kpi";
import { fingerprint, getBrief } from "@/lib/kpi-brief-data";
import { listKpis } from "@/lib/kpi-data";
import { summarise } from "@/lib/kpi-view";
import { requireCurrent } from "@/lib/session";
import { elementKinds } from "@/lib/strategy";

export const metadata: Metadata = { title: "KPIs" };

export default function KpisPage({ searchParams }: PageProps<"/kpis">) {
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">KPIs</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            The few measures that tell you whether the business is healthy. Objectives are for change
            and end with their quarter; KPIs keep running. When one goes off target, set an objective
            to fix it.
          </p>
        </div>
        <Link href="/kpis/new" className={buttonVariants()}>
          Add KPI
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading KPIs…</p>}>
        <KpiList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function KpiList({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const archived = params.show === "archived";
  const [rows, stored] = await Promise.all([listKpis(user, archived), archived ? null : getBrief(user)]);
  const kpis = rows.map((k) => ({ ...k, summary: summarise(k) }));
  const due = kpis.filter((k) => k.summary.due).length;

  return (
    <>
      <nav className="flex gap-3 text-sm" aria-label="KPI lists">
        <Link href="/kpis" aria-current={archived ? undefined : "page"} className={archived ? "underline" : "font-medium"}>
          In use
        </Link>
        <Link href="/kpis?show=archived" aria-current={archived ? "page" : undefined} className={archived ? "font-medium" : "underline"}>
          Archived
        </Link>
      </nav>

      {!archived && kpis.length > KPI_GUIDE && (
        <p role="status" className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
          <TriangleAlert className="size-4" />
          {kpis.length} KPIs in use. Past {KPI_GUIDE} it gets hard to tell which ones matter; consider
          archiving the ones nobody acts on.
        </p>
      )}
      {!archived && due > 0 && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <CalendarClock className="size-4" />
          {due === 1 ? "1 KPI is due a reading." : `${due} KPIs are due a reading.`}
        </p>
      )}

      {!archived && kpis.length > 0 && (
        <KpiBriefPanel
          stored={stored}
          names={new Map(kpis.map((k) => [k.id, k.name]))}
          stale={stored !== null && stored.fingerprint !== fingerprint(kpis)}
          grokEnabled={grokEnabled()}
        />
      )}

      {kpis.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-background p-10 text-center">
          <Gauge className="mx-auto size-6 text-muted-foreground" aria-hidden />
          <p className="mt-2 font-medium">{archived ? "Nothing archived" : "No KPIs yet"}</p>
          {!archived && (
            <>
              <p className="mt-1 text-sm text-muted-foreground">
                Start with the number behind your economic engine, then add one or two for each part of
                the strategy that matters most.
              </p>
              <Link href="/kpis/new" className={buttonVariants({ className: "mt-4" })}>
                Add your first KPI
              </Link>
            </>
          )}
        </div>
      ) : (
        <ul className="grid gap-3">
          {kpis.map((k) => (
            <li key={k.id}>
              <Link
                href={`/kpis/${k.id}`}
                className="grid gap-2 rounded-xl border bg-background p-5 transition-colors hover:border-foreground/30 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
              >
                <div className="grid min-w-0 gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{k.name}</span>
                    {k.isEngine && <Badge variant="outline">Economic engine</Badge>}
                    <KpiStatusBadge status={k.summary.status} />
                    {!archived && k.summary.due && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <CalendarClock className="size-3" aria-hidden /> Reading due
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    <span className="font-medium text-foreground tabular-nums">
                      {k.summary.latest ? formatKpiValue(k.summary.latest.value, k.unit) : "No readings yet"}
                    </span>
                    {k.target !== null && <span>Target {formatKpiValue(k.target, k.unit)}</span>}
                    <KpiTrend trend={k.summary.trend} direction={k.direction} />
                    <span>{frequencyLabel[k.frequency]}</span>
                    <span>
                      {k.owner.name}
                      {k.team && ` · ${k.team.name}`}
                    </span>
                  </div>
                  {(k.element || k.objectives.length > 0) && (
                    <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                      {k.element && (
                        <span>
                          {elementKinds[k.element.kind].singular}: {k.element.text}
                        </span>
                      )}
                      {k.objectives.length > 0 && (
                        <span>
                          {k.objectives.length === 1
                            ? "1 active objective moving it"
                            : `${k.objectives.length} active objectives moving it`}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <KpiSparkline
                  points={k.summary.points}
                  target={k.target}
                  threshold={k.threshold}
                  unit={k.unit}
                  name={k.name}
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        After the Balanced Scorecard (Robert Kaplan and David Norton, 1992): a few measures, each with a
        target, read on a regular rhythm.
      </p>
    </>
  );
}
