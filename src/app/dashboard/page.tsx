import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Star, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CheckinBriefPanel } from "@/components/checkin-brief";
import { briefObjectives, checkinFingerprint, getCheckinBrief } from "@/lib/checkin-brief-data";
import { scopeKey } from "@/lib/checkin-brief";
import { grokEnabled } from "@/lib/grok";
import type { Scope } from "@/lib/scope";
import { buttonVariants } from "@/components/ui/button";
import { ProgressBar } from "@/components/progress-bar";
import { currentYear } from "@/lib/cascade";
import { confidenceSignal, worstSignal } from "@/lib/confidence";
import { ConfidenceAlert, KindBadge } from "@/components/confidence";
import { HorizonBadge, HorizonText } from "@/components/horizon";
import { OBJECTIVE_LIMIT } from "@/lib/focus";
import { weekProgress } from "@/lib/actions-data";
import { listKpis } from "@/lib/kpi-data";
import { byStatus, summarise } from "@/lib/kpi-view";
import { formatKpiValue } from "@/lib/kpi";
import { KpiStatusBadge } from "@/components/kpi";
import { countByStatus, listObjectives } from "@/lib/okr";
import { isoWeek } from "@/lib/week";
import { currentPeriod, objectiveProgress } from "@/lib/progress";
import { requireCurrent } from "@/lib/session";
import { myTeamIds, teamOptions } from "@/lib/team-data";
import { type TeamScope, parseTeamScope, scopeTeamId } from "@/lib/teams";
import { memberOptions } from "@/lib/workspace-data";
import { cn } from "@/lib/utils";
import { RiskLevelBadge } from "@/components/risk";
import { dateCode } from "@/lib/kpi";
import { riskAlerts, sortRisks } from "@/lib/risk";
import { listRisks } from "@/lib/risk-data";
import { decisionCode, reviewDue as decisionReviewDue } from "@/lib/decision";
import { listDecisions } from "@/lib/decision-data";
import { TripwireBadge } from "@/components/assumption";
import { assumptionAlerts, describeTripwire, sortAssumptions } from "@/lib/assumption";
import { latestReading, listAssumptions } from "@/lib/assumption-data";
import { ChanceBadge } from "@/components/forecast";
import { type Forecast, weakestForecast } from "@/lib/forecast";
import { forecastsForObjectives } from "@/lib/forecast-data";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <div className="grid gap-6">
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Focus searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** Tabs for the workspace as a whole and each team. Focus limits apply to each separately. */
function TeamTabs({
  teams,
  scope,
  mine,
}: {
  teams: { id: string; name: string }[];
  scope: TeamScope;
  mine: string[];
}) {
  if (teams.length === 0) return null;
  const current = scopeTeamId(scope);
  const tab = (href: string, label: string, active: boolean, yours = false) => (
    <Link
      key={href}
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-full border px-3 py-1 text-sm whitespace-nowrap",
        active ? "border-foreground bg-foreground text-background" : "bg-background hover:border-foreground/30",
      )}
    >
      {label}
      {yours && <span className={active ? "text-background/70" : "text-muted-foreground"}> · yours</span>}
    </Link>
  );
  return (
    <nav aria-label="Team" className="flex gap-2 overflow-x-auto pb-1">
      {tab("/dashboard?team=workspace", "Whole workspace", current === null)}
      {teams.map((t) => tab(`/dashboard?team=${t.id}`, t.name, current === t.id, mine.includes(t.id)))}
    </nav>
  );
}

/** The Grok check-in brief for the quarter's objectives in this tab. */
async function CheckinBriefSection({ scope, teamId, period }: { scope: Scope; teamId: string | null; period: string }) {
  const [objectives, stored] = await Promise.all([
    briefObjectives(scope, teamId, period),
    getCheckinBrief(scope, teamId, period),
  ]);
  return (
    <CheckinBriefPanel
      stored={stored}
      names={new Map(objectives.map((o) => [o.id, o.title]))}
      stale={stored !== null && stored.fingerprint !== checkinFingerprint(objectives, period)}
      grokEnabled={grokEnabled()}
      team={scopeKey(teamId)}
      period={period}
    />
  );
}

type ActiveObjective = Awaited<ReturnType<typeof listObjectives>>[number];

function ObjectiveRow({
  o,
  showOwner,
  forecasts,
}: {
  o: ActiveObjective;
  showOwner: boolean;
  forecasts: Map<string, Forecast>;
}) {
  const signal = worstSignal(
    o.keyResults.map((kr) => confidenceSignal([...kr.checkIns].reverse().map((c) => c.confidence))),
  );
  return (
    <Link
      href={`/objectives/${o.id}`}
      className="grid gap-3 rounded-xl border bg-background p-5 transition-colors hover:border-foreground/30"
    >
      <div className="flex items-start justify-between gap-4">
        <span className="font-medium">{o.title}</span>
        <span className="flex shrink-0 items-center gap-1.5">
          {o.kind === "stretch" && <KindBadge kind="stretch" />}
          <HorizonBadge horizon={o.horizon} />
          <Badge variant="secondary">{o.period}</Badge>
        </span>
      </div>
      {signal !== "ok" && signal !== "none" && (
        <span>
          <ConfidenceAlert signal={signal} />
        </span>
      )}
      <ProgressBar value={objectiveProgress(o.keyResults)} label={`Progress on ${o.title}`} />
      <WeakestChance keyResults={o.keyResults} forecasts={forecasts} />
      <span className="text-sm text-muted-foreground">
        {o.keyResults.length} key result{o.keyResults.length === 1 ? "" : "s"}
        {showOwner && ` · ${o.owner.name}`}
      </span>
    </Link>
  );
}

/** Filled and empty slots, one per allowed objective, so the limit is visible at a glance. */
function Slots({ used, limit }: { used: number; limit: number }) {
  return (
    <div className="flex gap-1" aria-hidden>
      {Array.from({ length: Math.max(limit, used) }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-2 w-6 rounded-full",
            i < used ? (i < limit ? "bg-foreground" : "bg-destructive") : "bg-muted-foreground/20",
          )}
        />
      ))}
    </div>
  );
}

async function Focus({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const [active, counts, week, kpiRows, teams, mine, members, openRisks, decisions, openAssumptions] = await Promise.all([
    listObjectives(user, "active"),
    countByStatus(user),
    weekProgress(user, isoWeek()),
    listKpis(user),
    teamOptions(user.workspaceId),
    myTeamIds(user),
    memberOptions(user.workspaceId),
    listRisks(user, "open"),
    listDecisions(user),
    listAssumptions(user, "open"),
  ]);
  const scope = parseTeamScope(
    typeof params.team === "string" ? params.team : undefined,
    teams.map((t) => t.id),
    mine.length > 0 ? { kind: "team", teamId: mine[0] } : { kind: "workspace" },
  );
  const teamId = scopeTeamId(scope);
  const scopeName = teams.find((t) => t.id === teamId)?.name ?? (teams.length > 0 ? "Whole workspace" : null);
  const showOwner = members.length > 1;
  const kpis = kpiRows.map((k) => ({ ...k, summary: summarise(k) })).sort(byStatus);
  const kpisNeedingAttention = kpis.filter(
    (k) => k.summary.status === "off_target" || k.summary.status === "watch",
  );
  const kpisDue = kpis.filter((k) => k.summary.due).length;
  const period = currentPeriod();
  const year = currentYear();
  const quarterly = active.filter((o) => o.level === "quarterly" && o.teamId === teamId);
  const thisYear = active.filter((o) => o.level === "annual" && o.period === year);
  const thisQuarter = quarterly.filter((o) => o.period === period);
  const otherQuarters = quarterly.filter((o) => o.period !== period);
  const annualIds = new Set(active.filter((o) => o.level === "annual").map((o) => o.id));
  const unlinked = quarterly.filter((o) => !o.parentId || !annualIds.has(o.parentId));
  const top = thisQuarter.find((o) => o.isTopPriority);
  const rest = thisQuarter.filter((o) => o !== top);
  const over = thisQuarter.length > OBJECTIVE_LIMIT;
  const forecasts = await forecastsForObjectives(user, quarterly.map((o) => o.id));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">
          This quarter{scopeName && <span className="text-muted-foreground"> · {scopeName}</span>}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/meeting?team=${teamId ?? "workspace"}`} className={buttonVariants({ variant: "outline" })}>
            Weekly meeting
          </Link>
          <Link
            href={`/objectives/new?team=${teamId ?? "workspace"}`}
            className={buttonVariants()}
          >
            Add candidate
          </Link>
        </div>
      </div>
      <TeamTabs teams={teams} scope={scope} mine={mine} />
      {top ? (
        <Link
          href={`/objectives/${top.id}`}
          className="grid gap-3 rounded-xl border-2 border-amber-400 bg-background p-6 transition-colors hover:border-amber-500"
        >
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
            <Star className="size-3.5" /> Top priority · {period}
          </span>
          <span className="text-xl font-semibold">{top.title}</span>
          <ProgressBar value={objectiveProgress(top.keyResults)} label={`Progress on ${top.title}`} />
          <WeakestChance keyResults={top.keyResults} forecasts={forecasts} />
        </Link>
      ) : (
        thisQuarter.length > 0 && (
          <div className="rounded-xl border-2 border-dashed border-amber-400 bg-background p-6">
            <p className="font-medium">No top priority yet for {period}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              If you could only hit one objective this quarter, which would it be? Open it and make it
              the top priority.
            </p>
          </div>
        )
      )}

      <section className="grid gap-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-medium">Goals for {year}</h2>
          <Link href="/strategy" className="text-sm underline">
            See the whole cascade
          </Link>
        </div>
        {thisYear.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No annual goals for {year} yet.{" "}
            <Link href="/objectives/new?level=annual" className="underline">
              Add one
            </Link>{" "}
            so each quarter has something to build towards.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {thisYear.map((g) => (
              <li key={g.id}>
                <Link
                  href={`/objectives/${g.id}`}
                  className="flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-sm hover:border-foreground/30"
                >
                  {g.isTopPriority && <Star className="size-3.5 text-amber-500" aria-label="Top priority" />}
                  {g.title}
                  {g.horizon && (
                    <span className="text-xs text-muted-foreground">
                      · <HorizonText horizon={g.horizon} />
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {unlinked.length > 0 && (
        <p role="status" className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
          <TriangleAlert className="size-4" />
          {unlinked.length === 1
            ? "1 active objective links to no annual goal."
            : `${unlinked.length} active objectives link to no annual goal.`}{" "}
          <Link href="/strategy" className="underline">
            Fix it on the Strategy page
          </Link>
        </p>
      )}

      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-medium">
            Active objectives{" "}
            <span className="text-muted-foreground">
              {thisQuarter.length} of {OBJECTIVE_LIMIT}
            </span>
          </h2>
          <Slots used={thisQuarter.length} limit={OBJECTIVE_LIMIT} />
        </div>
        {over && (
          <p role="status" className="text-sm text-destructive">
            You&rsquo;re over the limit of {OBJECTIVE_LIMIT}. Each extra objective has a recorded reason;
            consider moving one to Not doing.
          </p>
        )}
        {thisQuarter.length === 0 && (
          <div className="rounded-xl border border-dashed bg-background p-10 text-center">
            <p className="font-medium">Nothing active this quarter</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Add candidates, score them, and activate the best few. Fewer objectives, done well,
              beat many done halfway.
            </p>
            <Link
              href={counts.candidate > 0 ? "/candidates" : "/objectives/new"}
              className={buttonVariants({ className: "mt-4" })}
            >
              {counts.candidate > 0 ? "Review your candidates" : "Add your first candidate"}
            </Link>
          </div>
        )}
        <ul className="grid gap-3">
          {rest.map((o) => (
            <li key={o.id}>
              <ObjectiveRow o={o} showOwner={showOwner} forecasts={forecasts} />
            </li>
          ))}
        </ul>
      </section>

      {thisQuarter.length > 0 && (
        <Suspense fallback={null}>
          <CheckinBriefSection scope={user} teamId={teamId} period={period} />
        </Suspense>
      )}

      {otherQuarters.length > 0 && (
        <section className="grid gap-3">
          <h2 className="text-lg font-medium">Other quarters</h2>
          <ul className="grid gap-3">
            {otherQuarters.map((o) => (
              <li key={o.id}>
                <ObjectiveRow o={o} showOwner={showOwner} forecasts={forecasts} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <KpiPanel kpis={kpis} attention={kpisNeedingAttention} due={kpisDue} />

      <RiskPanel risks={openRisks} />

      <AssumptionPanel assumptions={openAssumptions} />

      <DecisionPanel decisions={decisions} />

      <section className="grid gap-3 sm:grid-cols-3">
        <Link
          href="/week"
          className="rounded-xl border bg-background p-5 transition-colors hover:border-foreground/30"
        >
          <span className="text-2xl font-semibold tabular-nums">
            {week.done}/{week.total}
          </span>
          <span className="block font-medium">This week</span>
          <span className="text-sm text-muted-foreground">
            {week.total === 0 ? "No plan yet. Pick up to five actions." : "Actions done this week"}
          </span>
        </Link>
        <Link
          href="/candidates"
          className="rounded-xl border bg-background p-5 transition-colors hover:border-foreground/30"
        >
          <span className="text-2xl font-semibold tabular-nums">{counts.candidate}</span>
          <span className="block font-medium">Candidates</span>
          <span className="text-sm text-muted-foreground">Scored ideas waiting for a slot</span>
        </Link>
        <Link
          href="/not-doing"
          className="rounded-xl border bg-background p-5 transition-colors hover:border-foreground/30"
        >
          <span className="text-2xl font-semibold tabular-nums">{counts.parked}</span>
          <span className="block font-medium">Not doing</span>
          <span className="text-sm text-muted-foreground">What you&rsquo;ve chosen not to do, and why</span>
        </Link>
      </section>
    </>
  );
}

type DashboardKpi = Awaited<ReturnType<typeof listKpis>>[number] & { summary: ReturnType<typeof summarise> };

/** KPI health at a glance: how many are on target, and the ones that are not. */
function KpiPanel({ kpis, attention, due }: { kpis: DashboardKpi[]; attention: DashboardKpi[]; due: number }) {
  const onTarget = kpis.filter((k) => k.summary.status === "on_target").length;
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-medium">
          KPIs{" "}
          {kpis.length > 0 && (
            <span className="text-muted-foreground">
              {onTarget} of {kpis.length} on target
            </span>
          )}
        </h2>
        <Link href="/kpis" className="text-sm underline">
          {kpis.length === 0 ? "Add your first KPI" : "All KPIs"}
        </Link>
      </div>
      {kpis.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No KPIs yet. Track the few numbers that say whether the business is healthy.
        </p>
      ) : attention.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing off target{due > 0 ? `; ${due === 1 ? "1 KPI is" : `${due} KPIs are`} due a reading.` : "."}
        </p>
      ) : (
        <ul className="grid gap-2">
          {attention.map((k) => (
            <li key={k.id}>
              <Link
                href={`/kpis/${k.id}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-background px-4 py-3 text-sm transition-colors hover:border-foreground/30"
              >
                <span className="font-medium">{k.name}</span>
                <KpiStatusBadge status={k.summary.status} />
                <span className="tabular-nums text-muted-foreground">
                  {k.summary.latest && formatKpiValue(k.summary.latest.value, k.unit)}
                  {k.target !== null && ` · target ${formatKpiValue(k.target, k.unit)}`}
                </span>
                {k.objectives.length === 0 && (
                  <span className="text-xs text-amber-700 dark:text-amber-400">No objective working on it</span>
                )}
              </Link>
            </li>
          ))}
          {due > 0 && (
            <li className="text-sm text-muted-foreground">
              {due === 1 ? "1 KPI is" : `${due} KPIs are`} due a reading.
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

/** Shown only when an open risk needs attention: a high one, or one due for review. */
function RiskPanel({ risks }: { risks: Awaited<ReturnType<typeof listRisks>> }) {
  const alerts = riskAlerts(risks, dateCode());
  const shown = sortRisks([...new Set([...alerts.high, ...alerts.reviewDue])]).slice(0, 5);
  if (shown.length === 0) return null;
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-medium">
          Risks{" "}
          <span className="text-muted-foreground">
            {alerts.high.length} high
            {alerts.reviewDue.length > 0 && ` · ${alerts.reviewDue.length} due for review`}
          </span>
        </h2>
        <Link href="/risks" className="text-sm underline">
          All risks
        </Link>
      </div>
      <ul className="grid gap-2">
        {shown.map((r) => (
          <li key={r.id}>
            <Link
              href={`/risks/${r.id}`}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-background px-4 py-3 text-sm transition-colors hover:border-foreground/30"
            >
              <RiskLevelBadge risk={r} />
              <span className="font-medium">{r.title}</span>
              <span className="text-muted-foreground">
                {r.objective ? r.objective.title : "Whole strategy"}
                {r.owner ? ` · ${r.owner.name}` : " · no owner"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Shown only when an assumption needs a look: a tripwire has gone off, or a review is due. */
function AssumptionPanel({ assumptions }: { assumptions: Awaited<ReturnType<typeof listAssumptions>> }) {
  const today = dateCode();
  const alerts = assumptionAlerts(assumptions, today, latestReading);
  const shown = sortAssumptions([...new Set([...alerts.tripped, ...alerts.reviewDue])], today, latestReading).slice(0, 5);
  if (shown.length === 0) return null;
  const tripped = new Set(alerts.tripped);
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-medium">
          Assumptions{" "}
          <span className="text-muted-foreground">
            {[
              alerts.tripped.length > 0 && `${alerts.tripped.length} tripped`,
              alerts.reviewDue.length > 0 && `${alerts.reviewDue.length} due for review`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </h2>
        <Link href="/assumptions" className="text-sm underline">
          All assumptions
        </Link>
      </div>
      <ul className="grid gap-2">
        {shown.map((a) => (
          <li key={a.id}>
            <Link
              href={`/assumptions/${a.id}`}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-background px-4 py-3 text-sm transition-colors hover:border-foreground/30"
            >
              {tripped.has(a) ? (
                <TripwireBadge state="tripped" />
              ) : (
                <span className="text-xs font-medium text-amber-700 dark:text-amber-400">Review due</span>
              )}
              <span className="font-medium">{a.statement}</span>
              {tripped.has(a) && a.kpi && (
                <span className="text-muted-foreground">
                  {describeTripwire(a, a.kpi)} · latest {formatKpiValue(latestReading(a)!, a.kpi.unit)}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Shown only when a decision is waiting: a proposal, or a look back that is due. */
function DecisionPanel({ decisions }: { decisions: Awaited<ReturnType<typeof listDecisions>> }) {
  const today = dateCode();
  const due = decisions.filter((d) => decisionReviewDue(d, today));
  const proposed = decisions.filter((d) => d.status === "proposed");
  const shown = [...due, ...proposed].slice(0, 5);
  if (shown.length === 0) return null;
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-medium">
          Decisions{" "}
          <span className="text-muted-foreground">
            {[
              proposed.length > 0 && `${proposed.length} to decide`,
              due.length > 0 && `${due.length} due for a look back`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </h2>
        <Link href="/decisions" className="text-sm underline">
          All decisions
        </Link>
      </div>
      <ul className="grid gap-2">
        {shown.map((d) => (
          <li key={d.id}>
            <Link
              href={`/decisions/${d.id}`}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-background px-4 py-3 text-sm transition-colors hover:border-foreground/30"
            >
              <span className="font-mono text-xs text-muted-foreground">{decisionCode(d.number)}</span>
              <span className="font-medium">{d.title}</span>
              <span className="text-muted-foreground">
                {d.status === "proposed" ? "Waiting for a decision" : "Due for a look back"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The key result least likely to succeed, with its chance, so a list shows where an objective is weakest. */
function WeakestChance({
  keyResults,
  forecasts,
}: {
  keyResults: { id: string; title: string }[];
  forecasts: Map<string, Forecast>;
}) {
  if (keyResults.length === 0) return null;
  const weakest = weakestForecast(keyResults.map((kr) => forecasts.get(kr.id)));
  if (!weakest) {
    return <span className="text-sm text-muted-foreground">Forecast: too few check-ins yet</span>;
  }
  const kr = keyResults[weakest.index];
  const unforecast = keyResults.filter((k) => forecasts.get(k.id)?.status !== "ok").length;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span className="text-muted-foreground">{keyResults.length > 1 ? "Least likely:" : "Forecast:"}</span>
      <ChanceBadge forecast={forecasts.get(kr.id)} />
      {keyResults.length > 1 && <span className="min-w-0 break-words">{kr.title}</span>}
      {unforecast > 0 && (
        <span className="text-muted-foreground">
          ({unforecast} more {unforecast === 1 ? "has" : "have"} too few check-ins to forecast)
        </span>
      )}
    </span>
  );
}
