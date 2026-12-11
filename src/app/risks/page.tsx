import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { RiskHeatMap, RiskLevelBadge, RiskStatusBadge } from "@/components/risk";
import { dateCode, parseDateCode } from "@/lib/kpi";
import { reviewDue, riskAlerts, sortRisks } from "@/lib/risk";
import { listRisks } from "@/lib/risk-data";
import { requireCurrent } from "@/lib/session";

export const metadata: Metadata = { title: "Risks" };

const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function RisksPage({ searchParams }: PageProps<"/risks">) {
  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Risks</h1>
          <p className="max-w-prose text-sm text-muted-foreground">
            What could stop your goals, how likely it is and how much it would hurt. Most come from pre-mortems: open
            an objective and imagine it has already failed.
          </p>
        </div>
        <Link href="/risks/new" className={buttonVariants()}>
          Add risk
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading risks…</p>}>
        <RiskList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function RiskList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const showClosed = params.show === "closed";
  const all = await listRisks(user, "all");
  const open = all.filter((r) => r.status === "open");
  const closed = all.filter((r) => r.status !== "open");
  const today = dateCode();
  const alerts = riskAlerts(open, today);
  const rows = showClosed ? [...closed].sort((a, b) => (b.closedAt?.getTime() ?? 0) - (a.closedAt?.getTime() ?? 0)) : sortRisks(open);

  return (
    <>
      {!showClosed && open.length > 0 && (
        <div className="grid gap-6 md:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] md:items-start">
          <RiskHeatMap risks={open} />
          <ul className="grid gap-1 text-sm">
            <li>
              <span className="font-medium">{open.length}</span> open, <span className="font-medium">{alerts.high.length}</span> high
            </li>
            {alerts.highWithoutOwner.length > 0 && (
              <li className="text-red-700 dark:text-red-400">
                {alerts.highWithoutOwner.length} high {alerts.highWithoutOwner.length === 1 ? "risk has" : "risks have"} no owner
              </li>
            )}
            {alerts.highWithoutPlan.length > 0 && (
              <li className="text-amber-700 dark:text-amber-400">
                {alerts.highWithoutPlan.length} high {alerts.highWithoutPlan.length === 1 ? "risk has" : "risks have"} no plan
              </li>
            )}
            {alerts.reviewDue.length > 0 && (
              <li className="text-amber-700 dark:text-amber-400">
                {alerts.reviewDue.length} due for review
              </li>
            )}
            {alerts.unscored.length > 0 && (
              <li className="text-muted-foreground">{alerts.unscored.length} not scored yet</li>
            )}
          </ul>
        </div>
      )}

      <nav aria-label="Which risks" className="flex gap-4 text-sm">
        <Link href="/risks" aria-current={showClosed ? undefined : "page"} className={showClosed ? "underline" : "font-medium"}>
          Open ({open.length})
        </Link>
        <Link href="/risks?show=closed" aria-current={showClosed ? "page" : undefined} className={showClosed ? "font-medium" : "underline"}>
          Closed or happened ({closed.length})
        </Link>
      </nav>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {showClosed
            ? "Nothing closed yet."
            : "No open risks. Run a pre-mortem from any objective's page, or add one here."}
        </p>
      ) : (
        <ul className="grid gap-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link
                href={`/risks/${r.id}`}
                className="grid gap-1 rounded-xl border bg-background px-4 py-3 text-sm transition-colors hover:border-foreground/30"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <RiskLevelBadge risk={r} />
                  <RiskStatusBadge status={r.status} />
                  <span className="font-medium">{r.title}</span>
                </span>
                <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground">
                  <span>{r.objective ? `${r.objective.period} · ${r.objective.title}` : "The strategy as a whole"}</span>
                  <span>{r.owner ? r.owner.name : "No owner"}</span>
                  {r.reviewOn && (
                    <span className={reviewDue(r, today) ? "text-amber-700 dark:text-amber-400" : undefined}>
                      {reviewDue(r, today) ? "Review due " : "Review "}
                      {shortDate.format(parseDateCode(r.reviewOn))}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
