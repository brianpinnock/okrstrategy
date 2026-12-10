import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckInForm } from "@/components/check-in-form";
import { KeyResultForm } from "@/components/key-result-form";
import { ProgressBar } from "@/components/progress-bar";
import { getObjective } from "@/lib/okr";
import { keyResultProgress, objectiveProgress } from "@/lib/progress";
import { requireUser } from "@/lib/session";
import { deleteObjectiveAction } from "../actions";

export const metadata: Metadata = { title: "Objective" };

export default function ObjectivePage({ params }: PageProps<"/objectives/[id]">) {
  return (
    <div className="grid gap-6">
      <Link href="/dashboard" className="text-sm text-muted-foreground hover:underline">
        ← All objectives
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">Loading objective…</p>}>
        <ObjectiveDetail params={params} />
      </Suspense>
    </div>
  );
}

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

function withUnit(value: number, unit: string | null) {
  return unit ? `${number.format(value)} ${unit}` : number.format(value);
}

async function ObjectiveDetail({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const objective = await getObjective(user.id, id);
  if (!objective) notFound();

  return (
    <>
      <section className="grid gap-3">
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight">{objective.title}</h1>
          <Badge variant="secondary">{objective.period}</Badge>
        </div>
        {objective.description && (
          <p className="text-muted-foreground">{objective.description}</p>
        )}
        <ProgressBar value={objectiveProgress(objective.keyResults)} label="Objective progress" />
      </section>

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
              <CheckInForm keyResultId={kr.id} currentValue={kr.currentValue} />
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

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add a key result</CardTitle>
        </CardHeader>
        <CardContent>
          <KeyResultForm objectiveId={objective.id} />
        </CardContent>
      </Card>

      <form action={deleteObjectiveAction} className="border-t pt-6">
        <input type="hidden" name="objectiveId" value={objective.id} />
        <Button type="submit" variant="destructive" size="sm">
          Delete objective
        </Button>
      </form>
    </>
  );
}
