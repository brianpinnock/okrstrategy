import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { SaveVersionForm } from "@/components/history-forms";
import { VersionKindBadge, dateTime } from "@/components/history";
import { closedPeriods, listVersions } from "@/lib/history-data";
import { requireCurrent } from "@/lib/session";

export const metadata: Metadata = { title: "Strategy history" };

export default function HistoryPage() {
  return (
    <div className="grid max-w-3xl gap-6">
      <Link href="/strategy" className="text-sm text-muted-foreground hover:underline">
        ← Strategy
      </Link>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Strategy history</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Dated copies of the strategy as it stood: purpose, values, the strategy itself, and the goals for the year
          and quarter with their targets and owners. Save one after a planning day or a big change. One is saved
          automatically when the last objective of a period is closed. Compare any two to see what changed, or set a
          plan against what actually happened.
        </p>
      </div>
      <details className="rounded-xl border bg-background p-4 sm:p-5">
        <summary className="cursor-pointer font-medium">Save a version now</summary>
        <div className="mt-3">
          <SaveVersionForm />
        </div>
      </details>
      <Suspense fallback={<p className="text-muted-foreground">Loading history…</p>}>
        <Versions />
      </Suspense>
    </div>
  );
}

async function Versions() {
  const user = await requireCurrent();
  const [versions, closed] = await Promise.all([listVersions(user), closedPeriods(user)]);
  if (versions.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No versions yet. Save one above, or close the last objective of a quarter and one will be saved for you.
      </p>
    );
  }
  // Closed periods that at least one version covers, so there is a plan to set against them.
  const plannable = closed.filter((p) => versions.some((v) => v.periods.includes(p)));
  return (
    <>
      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-medium">Versions</h2>
          <Link href="/strategy/history/compare" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Compare versions
          </Link>
        </div>
        <ol className="grid gap-2">
          {versions.map((v, i) => (
            <li key={v.id} className="grid gap-1.5 rounded-xl border bg-background p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Link href={`/strategy/history/${v.id}`} className="min-w-0 break-words font-medium hover:underline">
                  {v.label}
                </Link>
                <VersionKindBadge kind={v.kind} />
              </div>
              <p className="text-xs text-muted-foreground">
                {dateTime.format(v.createdAt)}
                {v.createdBy && ` · ${v.createdBy}`}
                {v.periods.length > 0 && ` · ${v.periods.join(" and ")}, ${v.objectives} goal${v.objectives === 1 ? "" : "s"}`}
              </p>
              {v.note && <p className="break-words text-sm">{v.note}</p>}
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <Link href={`/strategy/history/compare?from=${v.id}&to=now`} className="underline">
                  Compare with today
                </Link>
                {versions[i + 1] && (
                  <Link href={`/strategy/history/compare?from=${versions[i + 1].id}&to=${v.id}`} className="underline">
                    What changed since the one before
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>
      {plannable.length > 0 && (
        <section className="grid gap-2">
          <h2 className="text-lg font-medium">Plan against actual</h2>
          <p className="text-sm text-muted-foreground">
            For a closed period, see what the plan promised next to the final grades and what the review said.
          </p>
          <ul className="flex flex-wrap gap-2">
            {plannable.map((p) => (
              <li key={p}>
                <Link href={`/strategy/history/plan?period=${p}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  {p}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
