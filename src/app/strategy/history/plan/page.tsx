import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { KindBadge } from "@/components/confidence";
import { KeyResultStatus, OutcomeBadge, shortDate } from "@/components/history";
import { actualsFor, closedPeriods, getVersion, listVersions } from "@/lib/history-data";
import { formatKpiValue } from "@/lib/kpi";
import { requireCurrent } from "@/lib/session";
import { type KeyResultOutcome, planSummaryLine, planVsActual } from "@/lib/strategy-history";

export const metadata: Metadata = { title: "Plan against actual" };

const select = "h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm";

export default function PlanPage({ searchParams }: PageProps<"/strategy/history/plan">) {
  return (
    <div className="grid max-w-3xl gap-6">
      <Link href="/strategy/history" className="text-sm text-muted-foreground hover:underline">
        ← Strategy history
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Plan searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Plan({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const [versions, closed] = await Promise.all([listVersions(user), closedPeriods(user)]);
  const param = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : undefined);
  const periods = closed.filter((p) => versions.some((v) => v.periods.includes(p)));
  const requested = param("period");
  const period = requested && /^\d{4}(-Q[1-4])?$/.test(requested) ? requested : periods[0];

  const heading = (
    <div className="grid gap-1">
      <h1 className="text-2xl font-semibold tracking-tight">Plan against actual{period ? `, ${period}` : ""}</h1>
      <p className="max-w-prose text-sm text-muted-foreground">
        What a saved version promised for the period, set against the final grades and what each closing review
        said. Key results are judged against the target that was promised, even if it moved later.
      </p>
    </div>
  );
  if (!period) {
    return (
      <>
        {heading}
        <p className="text-sm text-muted-foreground">
          No closed period has a saved version yet. Save a version at the start of a quarter, then close its
          objectives at the end.
        </p>
      </>
    );
  }

  // The plan is the earliest version covering the period, preferring one saved by hand over one saved at the close.
  const covering = versions.filter((v) => v.periods.includes(period));
  const byHand = covering.filter((v) => v.kind === "manual");
  const fallback = (byHand.length ? byHand : covering).at(-1);
  const chosen = covering.find((v) => v.id === param("version")) ?? fallback;
  const [version, actual] = await Promise.all([chosen ? getVersion(user, chosen.id) : null, actualsFor(user, period)]);

  return (
    <>
      {heading}
      <form className="grid gap-3 rounded-xl border bg-background p-4 sm:grid-cols-[auto_1fr_auto] sm:items-end">
        <label className="grid gap-1.5 text-sm font-medium">
          Period
          <select name="period" defaultValue={period} className={select}>
            {[...new Set([period, ...periods])].map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          The plan
          <select name="version" defaultValue={chosen?.id} className={select}>
            {covering.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label} ({shortDate.format(v.createdAt)})
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="outline">
          Show
        </Button>
      </form>
      {!version ? (
        <p className="text-sm text-muted-foreground">No saved version covers {period}.</p>
      ) : !version.snapshot ? (
        <p role="alert" className="text-sm text-destructive">
          {version.error}
        </p>
      ) : (
        <Results {...planVsActual(version.snapshot, period, actual)} closed={closed.includes(period)} />
      )}
    </>
  );
}

function Results({ rows, summary, closed }: ReturnType<typeof planVsActual> & { closed: boolean }) {
  return (
    <>
      <section className="grid gap-1 rounded-xl border bg-background p-4">
        <p className="font-medium">{planSummaryLine(summary)}</p>
        {summary.average !== null && (
          <p className="text-sm text-muted-foreground">Average grade of what was closed: {summary.average.toFixed(2)}</p>
        )}
        {!closed && <p className="text-sm text-muted-foreground">This period still has open objectives.</p>}
      </section>
      <ul className="grid gap-3">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-3 rounded-xl border bg-background p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="break-words font-medium">{r.title}</span>
                <KindBadge kind={r.kind} />
              </span>
              <span className="flex items-center gap-2">
                {r.finalScore !== null && <span className="text-lg font-semibold tabular-nums">{r.finalScore.toFixed(1)}</span>}
                <OutcomeBadge outcome={r.outcome} />
              </span>
            </div>
            {r.owner && <p className="-mt-2 text-xs text-muted-foreground">Owner: {r.owner}</p>}
            {r.keyResults.length > 0 && (
              <div className="grid gap-2">
                <h3 className="sr-only">Key results</h3>
                <ul className="grid gap-2">
                  {r.keyResults.map((k, i) => (
                    <li key={i} className="grid gap-0.5 border-l-2 pl-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span className="min-w-0 break-words">{k.title}</span>
                        <KeyResultStatus status={k.status} />
                      </div>
                      <span className="text-xs text-muted-foreground">{krLine(k)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(r.whatHappened || r.why || r.nextTime) && (
              <div className="grid gap-1 text-sm">
                {r.whatHappened && <p className="break-words">What happened: {r.whatHappened}</p>}
                {r.why && <p className="break-words text-muted-foreground">Why: {r.why}</p>}
                {r.nextTime && <p className="break-words text-muted-foreground">Next time: {r.nextTime}</p>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** One line on a key result: what was promised and where it ended. */
function krLine(k: KeyResultOutcome): string {
  const v = (n: number) => formatKpiValue(n, k.unit);
  if (k.status === "dropped") return `Promised ${v(k.plannedTarget!)}; dropped before the end`;
  if (k.status === "added") return `Not in the plan. Target ${v(k.finalTarget!)}, ended at ${v(k.finalValue!)}`;
  const moved = k.finalTarget !== k.plannedTarget ? ` (target later moved to ${v(k.finalTarget!)})` : "";
  return `Promised ${v(k.plannedTarget!)} from ${v(k.startValue)}; ended at ${v(k.finalValue!)}${moved}`;
}
