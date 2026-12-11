import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CalendarClock, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiChart, KpiStatusBadge, KpiTrend } from "@/components/kpi";
import { KpiForm, ReadingForm } from "@/components/kpi-forms";
import { BriefToneBadge, writtenLine } from "@/components/kpi-brief";
import { getBrief } from "@/lib/kpi-brief-data";
import { ConfidenceBadge, TripwireBadge, AssumptionStatusBadge } from "@/components/assumption";
import { describeTripwire, tripwireState } from "@/lib/assumption";
import { assumptionsForKpi, latestReading } from "@/lib/assumption-data";
import { dateCode, directionLabel, formatKpiValue, frequencyLabel, kpiStatus, parseDateCode } from "@/lib/kpi";
import { elementOptions, getKpi } from "@/lib/kpi-data";
import { summarise } from "@/lib/kpi-view";
import { getStrategy } from "@/lib/okr";
import { requireCurrent } from "@/lib/session";
import { teamOptions } from "@/lib/team-data";
import { memberOptions } from "@/lib/workspace-data";
import { elementKinds } from "@/lib/strategy";
import { archiveKpiAction, deleteKpiAction, deleteReadingAction } from "../actions";

export const metadata: Metadata = { title: "KPI" };

export default function KpiPage({ params }: PageProps<"/kpis/[id]">) {
  return (
    <div className="grid gap-6">
      <Link href="/kpis" className="text-sm text-muted-foreground hover:underline">
        ← KPIs
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">Loading KPI…</p>}>
        <KpiDetail params={params} />
      </Suspense>
    </div>
  );
}

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

const levelName = { annual: "Annual goal", quarterly: "Objective" } as const;
const objectiveStatus = { candidate: "Candidate", active: "Active", parked: "Not doing", closed: "Closed" } as const;

async function KpiDetail({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }] = await Promise.all([requireCurrent(), params]);
  const [k, elements, { strategy }, teams, members, stored, assumptions] = await Promise.all([
    getKpi(user, id),
    elementOptions(user),
    getStrategy(user),
    teamOptions(user.workspaceId),
    memberOptions(user.workspaceId),
    getBrief(user),
    assumptionsForKpi(user, id),
  ]);
  if (!k) notFound();
  const briefItem = stored?.brief.items.find((i) => i.kpiId === k.id) ?? null;
  const briefStale =
    stored !== null &&
    (k.updatedAt > stored.writtenAt || k.readings.some((r) => r.updatedAt > stored.writtenAt));
  const summary = summarise(k);
  const archived = k.archivedAt !== null;
  const activeObjectives = k.objectives.filter((o) => o.status === "active" || o.status === "candidate");
  const struggling = summary.status === "off_target" || summary.status === "watch";

  return (
    <>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{k.name}</h1>
          {k.isEngine && <Badge variant="outline">Economic engine</Badge>}
          {archived && <Badge variant="secondary">Archived</Badge>}
        </div>
        {k.description && <p className="max-w-2xl text-sm text-muted-foreground">{k.description}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span className="text-2xl font-semibold text-foreground tabular-nums">
            {summary.latest ? formatKpiValue(summary.latest.value, k.unit) : "No readings yet"}
          </span>
          <KpiStatusBadge status={summary.status} />
          <KpiTrend trend={summary.trend} direction={k.direction} />
        </div>
        <p className="text-sm text-muted-foreground">
          {k.target !== null ? `Target ${formatKpiValue(k.target, k.unit)}` : "No target set"}
          {k.threshold !== null && ` · threshold ${formatKpiValue(k.threshold, k.unit)}`} ·{" "}
          {directionLabel[k.direction].toLowerCase()} · read {frequencyLabel[k.frequency].toLowerCase()} · owned
          by {k.owner.name}
          {k.team && ` (${k.team.name})`}
          {k.element && (
            <>
              {" "}
              · tracks {elementKinds[k.element.kind].singular.toLowerCase()}: {k.element.text}
            </>
          )}
        </p>
      </div>

      {briefItem && stored && !archived && (
        <section aria-label="Grok's read on this KPI" className="grid gap-1.5 rounded-xl border bg-background p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">From the KPI brief</span>
            <BriefToneBadge tone={briefItem.tone} />
          </div>
          <p className="max-w-3xl text-sm">{briefItem.note}</p>
          <p className="text-xs text-muted-foreground">
            {writtenLine(stored.writtenAt, stored.writtenBy)}
            {briefStale && " · readings have changed since"} ·{" "}
            <Link href="/kpis" className="underline">
              see the full brief
            </Link>
          </p>
        </section>
      )}

      {struggling && activeObjectives.length === 0 && !archived && (
        <section className="grid gap-2 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
          <p className="text-sm font-medium">
            This KPI is {summary.status === "watch" ? "close to its threshold" : "off target"} and no
            objective is working on it.
          </p>
          <p className="text-sm text-muted-foreground">
            If fixing it matters this quarter, add a candidate objective and link it to this KPI. If not,
            that is a choice too.
          </p>
          <Link
            href="/objectives/new"
            className={buttonVariants({ variant: "outline", size: "sm", className: "justify-self-start" })}
          >
            Add a candidate objective
          </Link>
        </section>
      )}

      {!archived && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              Record a reading
              {summary.due && (
                <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                  <CalendarClock className="size-3" aria-hidden /> Due
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ReadingForm kpiId={k.id} today={dateCode()} unit={k.unit} />
          </CardContent>
        </Card>
      )}

      <section className="grid gap-3">
        <h2 className="text-lg font-medium">Readings</h2>
        {summary.points.length >= 2 && (
          <div className="rounded-xl border bg-background p-4">
            <KpiChart points={summary.points} target={k.target} threshold={k.threshold} unit={k.unit} name={k.name} />
          </div>
        )}
        {k.readings.length === 0 ? (
          <p className="text-sm text-muted-foreground">No readings yet. Record the current value to start the trend.</p>
        ) : (
          <div className="relative overflow-x-auto rounded-xl border bg-background">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr className="border-b">
                  <th scope="col" className="px-4 py-2 font-medium">Date</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Value</th>
                  <th scope="col" className="px-4 py-2 font-medium">Status</th>
                  <th scope="col" className="px-4 py-2 font-medium">Note</th>
                  <th scope="col" className="px-4 py-2"><span className="sr-only">Delete</span></th>
                </tr>
              </thead>
              <tbody>
                {k.readings.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="px-4 py-2 whitespace-nowrap">{longDate.format(parseDateCode(r.readOn))}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatKpiValue(r.value, k.unit)}</td>
                    <td className="px-4 py-2">
                      <KpiStatusBadge status={kpiStatus(k, r.value)} />
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{r.note}</td>
                    <td className="px-2 py-1 text-right">
                      <form action={deleteReadingAction}>
                        <input type="hidden" name="readingId" value={r.id} />
                        <Button type="submit" variant="ghost" size="icon-sm" aria-label={`Delete reading for ${r.readOn}`}>
                          <Trash2 />
                        </Button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-medium">Goals moving this KPI</h2>
        {k.objectives.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            None. Link an objective to this KPI from the objective&rsquo;s own page.
          </p>
        ) : (
          <ul className="grid gap-1 text-sm">
            {k.objectives.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-2">
                <Link href={`/objectives/${o.id}`} className="underline">
                  {o.title}
                </Link>
                <Badge variant="secondary">{o.period}</Badge>
                <span className="text-xs text-muted-foreground">
                  {levelName[o.level]} · {objectiveStatus[o.status]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-medium">Assumptions watching this KPI</h2>
        {assumptions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            None. An assumption can use this KPI as a tripwire: an alert when a reading says it may no longer hold.{" "}
            <Link href="/assumptions/new" className="underline">
              Add an assumption
            </Link>
          </p>
        ) : (
          <ul className="grid gap-2">
            {assumptions.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/assumptions/${a.id}`}
                  className="grid gap-1 rounded-xl border bg-background px-4 py-3 text-sm transition-colors hover:border-foreground/30"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <TripwireBadge state={tripwireState(a, latestReading(a))} />
                    <ConfidenceBadge confidence={a.confidence} />
                    <AssumptionStatusBadge status={a.status} />
                  </span>
                  <span className="font-medium">{a.statement}</span>
                  <span className="text-muted-foreground">{describeTripwire(a, a.kpi)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Edit KPI</CardTitle>
        </CardHeader>
        <CardContent>
          <KpiForm
            kpiId={k.id}
            initial={{
              name: k.name,
              description: k.description ?? "",
              unit: k.unit ?? "",
              direction: k.direction,
              target: k.target === null ? "" : String(k.target),
              threshold: k.threshold === null ? "" : String(k.threshold),
              frequency: k.frequency,
              elementId: k.elementId ?? "",
              isEngine: k.isEngine,
              teamId: k.teamId ?? "",
              ownerId: k.ownerId,
            }}
            elements={elements.map((e) => ({ id: e.id, group: elementKinds[e.kind].label, text: e.text }))}
            engine={strategy?.economicEngine ?? null}
            teams={teams}
            members={members}
            currentUserId={user.userId}
          />
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        <form action={archiveKpiAction}>
          <input type="hidden" name="kpiId" value={k.id} />
          <input type="hidden" name="archive" value={archived ? "0" : "1"} />
          <Button type="submit" variant="outline">
            {archived ? "Bring back into use" : "Archive"}
          </Button>
        </form>
        <form action={deleteKpiAction}>
          <input type="hidden" name="kpiId" value={k.id} />
          <Button type="submit" variant="ghost" className="text-destructive">
            Delete KPI and its readings
          </Button>
        </form>
      </div>
    </>
  );
}
