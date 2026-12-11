import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { AssumptionStatusBadge, ConfidenceBadge, TripwireBadge } from "@/components/assumption";
import { AssumptionForm, ResolveAssumptionForm } from "@/components/assumption-forms";
import { deleteAssumptionAction } from "@/app/assumptions/actions";
import { describeTripwire, reviewDue, statusLabel, tripwireState } from "@/lib/assumption";
import { assumptionFormOptions, getAssumption, latestReading } from "@/lib/assumption-data";
import { dateCode, formatKpiValue, parseDateCode } from "@/lib/kpi";
import { requireCurrent } from "@/lib/session";
import { elementKinds } from "@/lib/strategy";

export const metadata: Metadata = { title: "Assumption" };

export default function AssumptionPage({ params }: PageProps<"/assumptions/[id]">) {
  return (
    <div className="grid max-w-2xl gap-6">
      <Link href="/assumptions" className="text-sm text-muted-foreground hover:underline">
        ← Assumptions
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">Loading assumption…</p>}>
        <AssumptionDetail params={params} />
      </Suspense>
    </div>
  );
}

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

async function AssumptionDetail({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireCurrent()]);
  const a = await getAssumption(user, id);
  if (!a) notFound();
  const options = await assumptionFormOptions(user);
  // Keep a closed objective selectable if the assumption already sits behind it.
  const objectives =
    a.objective && !options.objectives.some((o) => o.id === a.objective!.id) ? [a.objective, ...options.objectives] : options.objectives;
  const today = dateCode();
  const latest = latestReading(a);
  const state = tripwireState(a, latest);
  const tripwire = describeTripwire(a, a.kpi);

  return (
    <>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <TripwireBadge state={state} />
          <ConfidenceBadge confidence={a.confidence} />
          <AssumptionStatusBadge status={a.status} />
          {reviewDue(a, today) && <span className="text-xs text-amber-700 dark:text-amber-400">Review due</span>}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{a.statement}</h1>
        <p className="text-sm text-muted-foreground">
          {a.element ? (
            <>
              Sits behind {elementKinds[a.element.kind].singular}:{" "}
              <Link href="/strategy" className="underline">
                {a.element.text}
              </Link>
            </>
          ) : a.objective ? (
            <>
              Sits behind{" "}
              <Link href={`/objectives/${a.objective.id}`} className="underline">
                {a.objective.title}
              </Link>{" "}
              ({a.objective.period})
            </>
          ) : (
            "Sits behind the strategy as a whole"
          )}
        </p>
      </div>

      {tripwire && a.kpi && (
        <section
          className={
            state === "tripped"
              ? "grid gap-1 rounded-xl border border-red-300 bg-red-50 p-4 text-sm dark:border-red-800 dark:bg-red-950/40"
              : "grid gap-1 rounded-xl border bg-background p-4 text-sm"
          }
        >
          <p className="font-medium">{tripwire}</p>
          <p className="text-muted-foreground">
            {latest === null ? (
              "No reading yet."
            ) : (
              <>
                Latest reading: {formatKpiValue(latest, a.kpi.unit)} on {longDate.format(parseDateCode(a.kpi.readings[0].readOn))}.{" "}
              </>
            )}
            {state === "tripped" && "It has gone off: look at the evidence, then settle the assumption or change the plan. "}
            <Link href={`/kpis/${a.kpi.id}`} className="underline">
              Open the KPI
            </Link>
          </p>
        </section>
      )}

      {a.status !== "open" && (
        <section className="grid gap-1 rounded-xl border bg-background p-4 text-sm">
          <p className="font-medium">
            {statusLabel[a.status]}
            {a.resolvedAt && ` on ${longDate.format(a.resolvedAt)}`}
          </p>
          {a.resolutionNote && <p className="whitespace-pre-line">{a.resolutionNote}</p>}
        </section>
      )}

      <AssumptionForm
        assumptionId={a.id}
        elements={options.elements}
        objectives={objectives}
        kpis={options.kpis}
        members={options.members}
        today={today}
        initial={{
          statement: a.statement,
          why: a.why ?? "",
          link: a.elementId ? `e:${a.elementId}` : a.objectiveId ? `o:${a.objectiveId}` : "",
          ownerId: a.ownerId ?? "",
          testPlan: a.testPlan ?? "",
          confidence: a.confidence,
          reviewOn: a.reviewOn ?? "",
          kpiId: a.kpiId ?? "",
          tripwireWhen: a.tripwireWhen ?? "",
          tripwireValue: a.tripwireValue === null ? "" : String(a.tripwireValue),
        }}
      />

      <div className="grid gap-4 border-t pt-6">
        <ResolveAssumptionForm assumptionId={a.id} kpiId={a.kpiId} status={a.status} />
        <form action={deleteAssumptionAction}>
          <input type="hidden" name="assumptionId" value={a.id} />
          <Button type="submit" variant="ghost" size="sm" className="text-destructive">
            Delete assumption
          </Button>
        </form>
      </div>
    </>
  );
}
