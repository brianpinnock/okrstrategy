import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CheckinToneBadge } from "@/components/checkin-brief";
import { writtenLine } from "@/components/kpi-brief";
import { getCheckinBrief } from "@/lib/checkin-brief-data";
import { Star, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckInForm } from "@/components/check-in-form";
import { ActivateForm, ParkForm, ScoresForm } from "@/components/focus-forms";
import { KeyResultForm } from "@/components/key-result-form";
import { ProgressBar } from "@/components/progress-bar";
import { KEY_RESULT_LIMIT, OBJECTIVE_LIMIT, activationCheck, candidateScore } from "@/lib/focus";
import { activeInPeriod, annualGoalOptions, getObjective, strategyChoiceOptions } from "@/lib/okr";
import { type ElementKind, elementKinds } from "@/lib/strategy";
import { levelLabel } from "@/lib/cascade";
import { confidenceSignal, kindHint, worstSignal } from "@/lib/confidence";
import { bandLabel, gradeBand } from "@/lib/review";
import { checkDraft } from "@/lib/okr-checks";
import { ConfidenceAlert, ConfidenceSparkline, KindBadge } from "@/components/confidence";
import { keyResultProgress, objectiveProgress } from "@/lib/progress";
import { requireCurrent } from "@/lib/session";
import { kpiOptions } from "@/lib/kpi-data";
import { teamOptions } from "@/lib/team-data";
import { memberOptions } from "@/lib/workspace-data";
import { OwnershipForm } from "@/components/ownership-form";
import { RiskLevelBadge, RiskStatusBadge } from "@/components/risk";
import { premortemsForObjective, risksForObjective } from "@/lib/risk-data";
import { decisionsForObjective } from "@/lib/decision-data";
import { decisionCode } from "@/lib/decision";
import { ForecastChart } from "@/components/forecast";
import { forecastsForObjectives } from "@/lib/forecast-data";
import { DecisionStatusBadge } from "@/components/decision";
import { sortRisks } from "@/lib/risk";
import { setObjectiveKpiAction } from "@/app/kpis/actions";
import { HorizonBadge } from "@/components/horizon";
import { type Horizon, horizonInfo, horizons } from "@/lib/horizon";
import {
  deleteObjectiveAction,
  reconsiderAction,
  setChoiceAction,
  setHorizonAction,
  setKindAction,
  setParentAction,
  setTopPriorityAction,
  type ActivateState,
} from "../actions";

export const metadata: Metadata = { title: "Objective" };

export default function ObjectivePage({ params }: PageProps<"/objectives/[id]">) {
  return (
    <div className="grid gap-6">
      <Link href="/dashboard" className="text-sm text-muted-foreground hover:underline">
        ← Dashboard
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">Loading objective…</p>}>
        <ObjectiveDetail params={params} />
      </Suspense>
    </div>
  );
}

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

const statusLabel = {
  candidate: "Candidate",
  active: "Active",
  parked: "Not doing",
  closed: "Closed",
} as const;

function withUnit(value: number, unit: string | null) {
  return unit ? `${number.format(value)} ${unit}` : number.format(value);
}

async function ObjectiveDetail({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireCurrent()]);
  const objective = await getObjective(user, id);
  if (!objective) notFound();

  const isActive = objective.status === "active";
  const krSignals = new Map(
    objective.keyResults.map((kr) => [
      kr.id,
      confidenceSignal([...kr.checkIns].reverse().map((c) => c.confidence)),
    ]),
  );
  const objectiveSignal = worstSignal([...krSignals.values()]);
  const draftChecks = checkDraft({ title: objective.title, keyResults: objective.keyResults });
  const [annualGoals, choices, kpis] = await Promise.all([
    objective.level === "quarterly" ? annualGoalOptions(user) : [],
    objective.level === "annual" ? strategyChoiceOptions(user) : [],
    objective.status === "closed" ? [] : kpiOptions(user),
  ]);
  const [members, teams, risks, premortems, decisions, forecasts] = await Promise.all([
    memberOptions(user.workspaceId),
    teamOptions(user.workspaceId),
    risksForObjective(user, objective.id),
    premortemsForObjective(user, objective.id),
    decisionsForObjective(user, objective.id),
    forecastsForObjectives(user, [objective.id]),
  ]);
  const score = candidateScore(objective);
  const stored =
    isActive && objective.level === "quarterly"
      ? await getCheckinBrief(user, objective.teamId, objective.period)
      : null;
  const briefItem = stored?.brief.items.find((i) => i.objectiveId === objective.id) ?? null;
  const briefStale =
    stored !== null &&
    objective.keyResults.some(
      (kr) => kr.updatedAt > stored.writtenAt || kr.checkIns.some((c) => c.createdAt > stored.writtenAt),
    );

  // Ask the activation questions we already know about up front.
  let activation: ActivateState = {};
  if (objective.status === "candidate") {
    const running = await activeInPeriod(user, objective.period, objective.teamId);
    const check = activationCheck({
      period: objective.period,
      activeCount: running.length,
      replacing: false,
    });
    activation = {
      askWhatItReplaces: check.askWhatItReplaces ? running : undefined,
      askOverride: check.overLimit
        ? { count: check.countAfter, limit: OBJECTIVE_LIMIT }
        : undefined,
    };
  }

  return (
    <>
      <section className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isActive ? "default" : "outline"}>{statusLabel[objective.status]}</Badge>
          <Badge variant="outline">{levelLabel[objective.level]}</Badge>
          <KindBadge kind={objective.kind} />
          <HorizonBadge horizon={objective.horizon} />
          {isActive && <ConfidenceAlert signal={objectiveSignal} />}
          <Badge variant="secondary">{objective.period}</Badge>
          {objective.isTopPriority && (
            <Badge className="bg-amber-500 text-white">
              <Star data-icon="inline-start" /> Top priority
            </Badge>
          )}
          {score !== null && objective.status === "candidate" && (
            <Badge variant="outline">Score {score}</Badge>
          )}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{objective.title}</h1>
        {objective.status === "closed" ? (
          <p className="text-sm text-muted-foreground">
            Owned by {objective.owner.name} · {objective.team?.name ?? "Whole workspace"}
          </p>
        ) : (
          <OwnershipForm
            objectiveId={objective.id}
            ownerId={objective.ownerId}
            teamId={objective.teamId}
            members={members}
            teams={teams}
          />
        )}
        {objective.description && (
          <p className="text-muted-foreground">{objective.description}</p>
        )}
        {isActive && (
          <ProgressBar value={objectiveProgress(objective.keyResults)} label="Objective progress" />
        )}
        {objective.status === "parked" && objective.parkedReason && (
          <p className="rounded-lg border bg-background p-4 text-sm">
            <span className="font-medium">Not doing</span>
            {objective.parkedAt && ` since ${longDate.format(objective.parkedAt)}`}:{" "}
            {objective.parkedReason}
          </p>
        )}
        {objective.addedReason && (
          <p className="text-sm text-muted-foreground">
            Added mid-quarter on top of other work: {objective.addedReason}
          </p>
        )}
        {objective.overrides.map((o) => (
          <p key={o.id} className="text-sm text-muted-foreground">
            Went over the {o.kind === "objectives" ? "objective" : "key result"} limit ({o.count} of{" "}
            {o.limit}) on {longDate.format(o.createdAt)}: {o.reason}
          </p>
        ))}
      </section>

      {objective.level === "quarterly" && objective.status !== "closed" && (
        <CascadeLink
          objectiveId={objective.id}
          parent={objective.parent}
          options={annualGoals}
          warn={objective.status === "active"}
        />
      )}

      {objective.level === "annual" && objective.status !== "closed" && (
        <ChoiceLink
          objectiveId={objective.id}
          choice={objective.choice}
          options={choices}
          warn={objective.status === "active" && choices.length > 0}
        />
      )}

      <KpiLink objectiveId={objective.id} kpi={objective.kpi} options={kpis} closed={objective.status === "closed"} />

      {objective.status !== "closed" && <HorizonPicker objectiveId={objective.id} horizon={objective.horizon} />}

      {objective.level === "annual" && (
        <section className="grid gap-2">
          <h2 className="text-lg font-medium">Quarterly objectives supporting this goal</h2>
          {objective.children.length === 0 ? (
            <p className="text-sm text-muted-foreground">None yet.</p>
          ) : (
            <ul className="grid gap-1 text-sm">
              {objective.children.map((c) => (
                <li key={c.id} className="flex items-center gap-2">
                  <Link href={`/objectives/${c.id}`} className="underline">
                    {c.title}
                  </Link>
                  <Badge variant="secondary">{c.period}</Badge>
                  {c.status === "candidate" && <Badge variant="outline">Candidate</Badge>}
                </li>
              ))}
            </ul>
          )}
          <Link
            href={`/objectives/new?parent=${objective.id}`}
            className={buttonVariants({ variant: "outline", size: "sm", className: "justify-self-start" })}
          >
            Add a quarterly objective for this goal
          </Link>
        </section>
      )}

      {objective.status !== "closed" && objective.status !== "parked" && (
        <form action={setKindAction} className="flex flex-wrap items-center gap-2 text-sm">
          <input type="hidden" name="objectiveId" value={objective.id} />
          <input type="hidden" name="kind" value={objective.kind === "stretch" ? "committed" : "stretch"} />
          <span className="text-muted-foreground">{kindHint[objective.kind]}</span>
          <Button type="submit" variant="ghost" size="sm">
            Make it {objective.kind === "stretch" ? "must-hit" : "a stretch"}
          </Button>
        </form>
      )}

      {(objective.status === "candidate" || isActive) && draftChecks.length > 0 && (
        <section aria-label="Checks" className="grid gap-1 rounded-xl border bg-muted/40 p-4 text-sm">
          <h2 className="font-medium">Checks on this OKR</h2>
          <ul className="grid gap-1">
            {draftChecks.map((c, i) => (
              <li key={i}>
                <span className="font-medium">
                  {c.target === "objective" ? "Objective" : (objective.keyResults[c.target]?.title ?? "Key result")}:
                </span>{" "}
                {c.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      {objective.status === "closed" && (
        <section className="grid gap-2 rounded-xl border bg-background p-5">
          <h2 className="font-medium">
            Closed with a grade of {objective.finalScore?.toFixed(1) ?? "–"}
            {objective.finalScore !== null && (
              <span className="text-sm font-normal text-muted-foreground"> · {bandLabel[gradeBand(objective.finalScore)]}</span>
            )}
          </h2>
          {objective.reviewWhatHappened && <p className="text-sm">{objective.reviewWhatHappened}</p>}
          {objective.reviewWhy && <p className="text-sm text-muted-foreground">Why: {objective.reviewWhy}</p>}
          {objective.reviewNextTime && (
            <p className="text-sm text-muted-foreground">Next time: {objective.reviewNextTime}</p>
          )}
        </section>
      )}

      {isActive && (
        <Link
          href={`/review?period=${objective.period}#${objective.id}`}
          className={buttonVariants({ variant: "ghost", size: "sm", className: "justify-self-start" })}
        >
          Grade and close at the end of {objective.period}
        </Link>
      )}

      {isActive && !objective.isTopPriority && (
        <form action={setTopPriorityAction}>
          <input type="hidden" name="objectiveId" value={objective.id} />
          <Button type="submit" variant="outline" size="sm">
            <Star data-icon="inline-start" />
            Make this the top priority for {objective.team ? `${objective.team.name} in ` : ""}{objective.period}
          </Button>
        </form>
      )}

      {objective.status === "candidate" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Activate</CardTitle>
            </CardHeader>
            <CardContent>
              <ActivateForm
                objectiveId={objective.id}
                defaultPeriod={objective.period}
                periodLabel={objective.level === "annual" ? "Year" : "Quarter"}
                initial={activation}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Scores</CardTitle>
            </CardHeader>
            <CardContent>
              <ScoresForm objectiveId={objective.id} scores={objective} />
            </CardContent>
          </Card>
        </div>
      )}

      {objective.status === "parked" && (
        <form action={reconsiderAction}>
          <input type="hidden" name="objectiveId" value={objective.id} />
          <Button type="submit" variant="outline" size="sm">
            Reconsider it as a candidate
          </Button>
        </form>
      )}

      {briefItem && stored && (
        <section aria-label="Grok's read on this objective" className="grid gap-1.5 rounded-xl border bg-background p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">From the check-in brief</span>
            <CheckinToneBadge tone={briefItem.tone} />
          </div>
          <p className="max-w-3xl text-sm">{briefItem.note}</p>
          <p className="text-xs text-muted-foreground">
            {writtenLine(stored.writtenAt, stored.writtenBy)}
            {briefStale && " · check-ins have changed since"} ·{" "}
            <Link href={`/dashboard?team=${objective.teamId ?? "workspace"}`} className="underline">
              see the full brief
            </Link>
          </p>
        </section>
      )}

      <section className="grid gap-4">
        <h2 className="text-lg font-medium">Key results</h2>
        {objective.keyResults.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No key results yet. Add two or three measurable results below.
          </p>
        )}
        {objective.keyResults.map((kr) => (
          <Card key={kr.id}>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <CardTitle className="text-base">{kr.title}</CardTitle>
                <div className="flex items-center gap-2">
                  {isActive && <ConfidenceAlert signal={krSignals.get(kr.id)!} />}
                  <ConfidenceSparkline
                    points={[...kr.checkIns].reverse().map((c) => ({ confidence: c.confidence, at: c.createdAt }))}
                  />
                </div>
              </div>
              <p className="text-sm text-muted-foreground">
                {withUnit(kr.currentValue, kr.unit)} now · from {withUnit(kr.startValue, kr.unit)} to{" "}
                {withUnit(kr.targetValue, kr.unit)}
              </p>
            </CardHeader>
            <CardContent className="grid grid-cols-[minmax(0,1fr)] gap-4">
              <ProgressBar value={keyResultProgress(kr)} label={`Progress on ${kr.title}`} />
              {(isActive || kr.checkIns.length > 0) && (
                <ForecastChart
                  forecast={forecasts.get(kr.id)}
                  period={objective.period}
                  startValue={kr.startValue}
                  targetValue={kr.targetValue}
                  unit={kr.unit}
                  title={kr.title}
                />
              )}
              {isActive && <CheckInForm keyResultId={kr.id} currentValue={kr.currentValue} />}
              {kr.checkIns.length > 0 && (
                <ul className="grid gap-1 border-t pt-3 text-sm">
                  {kr.checkIns.map((c) => (
                    <li key={c.id} className="flex min-w-0 gap-3">
                      <span className="w-14 shrink-0 text-muted-foreground">
                        {date.format(c.createdAt)}
                      </span>
                      <span className="tabular-nums">{withUnit(c.value, kr.unit)}</span>
                      <span className="text-muted-foreground">confidence {c.confidence}/10</span>
                      {c.note && <span className="min-w-0 truncate">{c.note}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ))}
      </section>

      <RiskSection
        objectiveId={objective.id}
        canPlan={objective.status === "active" || objective.status === "candidate"}
        risks={risks}
        premortems={premortems}
      />

      <section id="decisions" className="grid gap-3 rounded-xl border bg-background p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-medium">Decisions</h2>
          <Link href={`/decisions/new?objective=${objective.id}`} className={buttonVariants({ size: "sm", variant: "outline" })}>
            Record a decision
          </Link>
        </div>
        {decisions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No decisions recorded for this objective. Record the ones that would be costly to get wrong.
          </p>
        ) : (
          <ul className="grid gap-1.5 text-sm">
            {decisions.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{decisionCode(d.number)}</span>
                <Link href={`/decisions/${d.id}`} className="underline">
                  {d.title}
                </Link>
                <DecisionStatusBadge status={d.status} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {objective.status !== "parked" && objective.status !== "closed" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add a key result</CardTitle>
          </CardHeader>
          <CardContent>
            <KeyResultForm
              objectiveId={objective.id}
              atLimit={objective.keyResults.length >= KEY_RESULT_LIMIT}
              limit={KEY_RESULT_LIMIT}
            />
          </CardContent>
        </Card>
      )}

      {(objective.status === "candidate" || isActive) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Move to Not doing</CardTitle>
          </CardHeader>
          <CardContent>
            <ParkForm objectiveId={objective.id} label="Move to Not doing" />
          </CardContent>
        </Card>
      )}

      <form action={deleteObjectiveAction} className="border-t pt-6">
        <input type="hidden" name="objectiveId" value={objective.id} />
        <Button type="submit" variant="destructive" size="sm">
          Delete permanently
        </Button>
      </form>
    </>
  );
}

/** The objective's risks, most serious first, and a way to run a pre-mortem. */
function RiskSection({
  objectiveId,
  canPlan,
  risks,
  premortems,
}: {
  objectiveId: string;
  canPlan: boolean;
  risks: Awaited<ReturnType<typeof risksForObjective>>;
  premortems: Awaited<ReturnType<typeof premortemsForObjective>>;
}) {
  const open = sortRisks(risks.filter((r) => r.status === "open"));
  const done = risks.length - open.length;
  if (!canPlan && risks.length === 0) return null;
  return (
    <section id="risks" className="grid gap-3 rounded-xl border bg-background p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-medium">
          Risks{" "}
          {open.length > 0 && <span className="font-normal text-muted-foreground">{open.length} open</span>}
        </h2>
        {canPlan && (
          <div className="flex flex-wrap gap-2">
            <Link href={`/objectives/${objectiveId}/premortem`} className={buttonVariants({ size: "sm" })}>
              Run a pre-mortem
            </Link>
            <Link href={`/risks/new?objective=${objectiveId}`} className={buttonVariants({ size: "sm", variant: "outline" })}>
              Add risk
            </Link>
          </div>
        )}
      </div>
      {risks.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No risks recorded. Imagine it is the end of the period and this objective has failed: why? A pre-mortem
          turns the answers into risks you can score and plan for.
        </p>
      ) : (
        <ul className="grid gap-1.5 text-sm">
          {open.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2">
              <RiskLevelBadge risk={r} />
              <Link href={`/risks/${r.id}`} className="underline">
                {r.title}
              </Link>
              <span className="text-muted-foreground">· {r.owner ? r.owner.name : "no owner"}</span>
            </li>
          ))}
          {done > 0 && (
            <li className="flex items-center gap-2 text-muted-foreground">
              <RiskStatusBadge status="closed" /> {done} closed or happened
            </li>
          )}
        </ul>
      )}
      {premortems.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {premortems.map((pm, i) => (
            <span key={pm.id}>
              {i > 0 && " · "}
              <Link href={`/premortems/${pm.id}`} className="underline">
                Pre-mortem {longDate.format(pm.createdAt)}
              </Link>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

/**
 * Shows which annual goal a quarterly objective supports, with a way to change it.
 * Warns when an active objective links to nothing above it.
 */
function CascadeLink({
  objectiveId,
  parent,
  options,
  warn,
}: {
  objectiveId: string;
  parent: { id: string; title: string; period: string; status: string } | null;
  options: { id: string; title: string; period: string; status: string }[];
  warn: boolean;
}) {
  const parked = parent?.status === "parked" || parent?.status === "closed";
  const orphan = !parent || parked;
  return (
    <section
      className={
        orphan && warn
          ? "grid gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40"
          : "grid gap-3 rounded-xl border bg-background p-4"
      }
    >
      {parent && !parked && (
        <p className="text-sm">
          <span className="text-muted-foreground">Supports </span>
          <Link href={`/objectives/${parent.id}`} className="font-medium underline">
            {parent.title}
          </Link>
          <span className="text-muted-foreground"> · {parent.period}</span>
        </p>
      )}
      {orphan && (
        <p className="flex items-center gap-2 text-sm font-medium">
          {warn && <TriangleAlert className="size-4 text-amber-600" />}
          {parked
            ? `The annual goal it supported ("${parent!.title}") is no longer active.`
            : "This links to nothing above it. Which annual goal does it support?"}
        </p>
      )}
      <form action={setParentAction} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="objectiveId" value={objectiveId} />
        <label htmlFor="parentId" className="sr-only">
          Annual goal
        </label>
        <select
          id="parentId"
          name="parentId"
          defaultValue={parked ? "" : (parent?.id ?? "")}
          className="h-8 w-full min-w-0 max-w-md rounded-md border bg-background px-2 text-sm"
        >
          <option value="">None</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.period} · {o.title}
              {o.status === "candidate" ? " (candidate)" : ""}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" size="sm">
          {parent && !parked ? "Change link" : "Link"}
        </Button>
        {options.length === 0 && (
          <Link href="/objectives/new?level=annual" className="text-sm underline">
            Add an annual goal first
          </Link>
        )}
      </form>
    </section>
  );
}

/** Shows which strategic choice an annual goal serves, with a way to change it. */
function ChoiceLink({
  objectiveId,
  choice,
  options,
  warn,
}: {
  objectiveId: string;
  choice: { id: string; kind: ElementKind; text: string } | null;
  options: { id: string; kind: ElementKind; text: string }[];
  warn: boolean;
}) {
  const orphan = !choice;
  return (
    <section
      className={
        orphan && warn
          ? "grid gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40"
          : "grid gap-3 rounded-xl border bg-background p-4"
      }
    >
      {choice ? (
        <p className="text-sm">
          <span className="text-muted-foreground">Serves {elementKinds[choice.kind].singular.toLowerCase()}: </span>
          <span className="font-medium">{choice.text}</span>
        </p>
      ) : (
        <p className="flex items-center gap-2 text-sm font-medium">
          {warn && <TriangleAlert className="size-4 text-amber-600" />}
          Which strategic choice does this goal serve?
        </p>
      )}
      <form action={setChoiceAction} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="objectiveId" value={objectiveId} />
        <label htmlFor="choiceId" className="sr-only">
          Strategic choice
        </label>
        <select
          id="choiceId"
          name="choiceId"
          defaultValue={choice?.id ?? ""}
          className="h-8 w-full min-w-0 max-w-md rounded-md border bg-background px-2 text-sm"
        >
          <option value="">None</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {elementKinds[o.kind].singular} · {o.text}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" size="sm">
          {choice ? "Change" : "Link"}
        </Button>
        {options.length === 0 && (
          <Link href="/strategy/core" className="text-sm underline">
            Write your strategic choices first
          </Link>
        )}
      </form>
    </section>
  );
}

/** Which horizon of growth the goal belongs to, with a way to change it. Optional. */
function HorizonPicker({ objectiveId, horizon }: { objectiveId: string; horizon: Horizon | null }) {
  return (
    // Keyed on the saved value, so the select shows it again after the form resets on save.
    <form key={horizon ?? "none"} action={setHorizonAction} className="flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="objectiveId" value={objectiveId} />
      <span className="text-muted-foreground">
        {horizon ? "Horizon:" : "Which horizon?"}{" "}
        <Link href="/strategy/horizons" className="underline">
          {horizon ? "see the mix" : "what this means"}
        </Link>
      </span>
      <label htmlFor="horizon" className="sr-only">
        Horizon
      </label>
      <select
        id="horizon"
        name="horizon"
        defaultValue={horizon ?? ""}
        className="h-8 w-full min-w-0 max-w-md rounded-md border bg-background px-2 text-sm"
      >
        <option value="">Not tagged</option>
        {horizons.map((h) => (
          <option key={h} value={h}>
            {horizonInfo[h].label} · {horizonInfo[h].hint.toLowerCase()}
          </option>
        ))}
      </select>
      <Button type="submit" variant="outline" size="sm">
        {horizon ? "Change" : "Tag"}
      </Button>
    </form>
  );
}

/** The KPI this goal is meant to move, with a way to change it. Optional: not every goal moves a KPI. */
function KpiLink({
  objectiveId,
  kpi,
  options,
  closed,
}: {
  objectiveId: string;
  kpi: { id: string; name: string } | null;
  options: { id: string; name: string }[];
  closed: boolean;
}) {
  if (closed) {
    return kpi ? (
      <p className="text-sm">
        <span className="text-muted-foreground">Moved KPI: </span>
        <Link href={`/kpis/${kpi.id}`} className="font-medium underline">
          {kpi.name}
        </Link>
      </p>
    ) : null;
  }
  if (!kpi && options.length === 0) return null;
  return (
    <form action={setObjectiveKpiAction} className="flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="objectiveId" value={objectiveId} />
      {kpi ? (
        <span>
          <span className="text-muted-foreground">Moves KPI: </span>
          <Link href={`/kpis/${kpi.id}`} className="font-medium underline">
            {kpi.name}
          </Link>
        </span>
      ) : (
        <span className="text-muted-foreground">Moves a KPI?</span>
      )}
      <label htmlFor="kpiId" className="sr-only">
        KPI
      </label>
      <select
        id="kpiId"
        name="kpiId"
        defaultValue={kpi?.id ?? ""}
        className="h-8 w-full min-w-0 max-w-md rounded-md border bg-background px-2 text-sm"
      >
        <option value="">None</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <Button type="submit" variant="outline" size="sm">
        {kpi ? "Change" : "Link"}
      </Button>
    </form>
  );
}
