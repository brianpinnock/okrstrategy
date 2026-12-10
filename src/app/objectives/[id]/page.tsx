import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckInForm } from "@/components/check-in-form";
import { ActivateForm, ParkForm, ScoresForm } from "@/components/focus-forms";
import { KeyResultForm } from "@/components/key-result-form";
import { ProgressBar } from "@/components/progress-bar";
import { KEY_RESULT_LIMIT, OBJECTIVE_LIMIT, activationCheck, candidateScore } from "@/lib/focus";
import { activeInPeriod, getObjective } from "@/lib/okr";
import { keyResultProgress, objectiveProgress } from "@/lib/progress";
import { requireUser } from "@/lib/session";
import {
  deleteObjectiveAction,
  reconsiderAction,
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
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const objective = await getObjective(user.id, id);
  if (!objective) notFound();

  const isActive = objective.status === "active";
  const score = candidateScore(objective);

  // Ask the activation questions we already know about up front.
  let activation: ActivateState = {};
  if (objective.status === "candidate") {
    const running = await activeInPeriod(user.id, objective.period);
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

      {isActive && !objective.isTopPriority && (
        <form action={setTopPriorityAction}>
          <input type="hidden" name="objectiveId" value={objective.id} />
          <Button type="submit" variant="outline" size="sm">
            <Star data-icon="inline-start" />
            Make this the top priority for {objective.period}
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
              <CardTitle className="text-base">{kr.title}</CardTitle>
              <p className="text-sm text-muted-foreground">
                {withUnit(kr.currentValue, kr.unit)} now · from {withUnit(kr.startValue, kr.unit)} to{" "}
                {withUnit(kr.targetValue, kr.unit)}
              </p>
            </CardHeader>
            <CardContent className="grid gap-4">
              <ProgressBar value={keyResultProgress(kr)} label={`Progress on ${kr.title}`} />
              {isActive && <CheckInForm keyResultId={kr.id} currentValue={kr.currentValue} />}
              {kr.checkIns.length > 0 && (
                <ul className="grid gap-1 border-t pt-3 text-sm">
                  {kr.checkIns.map((c) => (
                    <li key={c.id} className="flex gap-3">
                      <span className="w-14 shrink-0 text-muted-foreground">
                        {date.format(c.createdAt)}
                      </span>
                      <span className="tabular-nums">{withUnit(c.value, kr.unit)}</span>
                      <span className="text-muted-foreground">confidence {c.confidence}/10</span>
                      {c.note && <span className="truncate">{c.note}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ))}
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
