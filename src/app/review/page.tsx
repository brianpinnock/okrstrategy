import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CloseForm } from "@/components/close-form";
import { KindBadge } from "@/components/confidence";
import { ProgressBar } from "@/components/progress-bar";
import { currentYear } from "@/lib/cascade";
import { periodReview, reviewPeriods } from "@/lib/okr";
import { currentPeriod, objectiveProgress } from "@/lib/progress";
import { bandLabel, gradeBand, periodSummary, suggestedGrade } from "@/lib/review";
import { requireCurrent } from "@/lib/session";
import { reopenObjectiveAction } from "../objectives/actions";

export const metadata: Metadata = { title: "Review" };

export default function ReviewPage({ searchParams }: PageProps<"/review">) {
  return (
    <div className="grid gap-6">
      <Suspense fallback={<p className="text-muted-foreground">Loading review…</p>}>
        <Review searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function Grade({ score }: { score: number }) {
  return (
    <span className="inline-flex items-baseline gap-1.5">
      <span className="text-lg font-semibold tabular-nums">{score.toFixed(1)}</span>
      <span className="text-xs text-muted-foreground">{bandLabel[gradeBand(score)]}</span>
    </span>
  );
}

async function Review({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const periods = await reviewPeriods(user);
  const fallback = periods.includes(currentPeriod()) ? currentPeriod() : (periods[0] ?? currentPeriod());
  const period =
    typeof params.period === "string" && /^\d{4}(-Q[1-4])?$/.test(params.period) ? params.period : fallback;
  const { active, closed, parked } = await periodReview(user, period);
  const summary = periodSummary(closed);
  const overrides = [...active, ...closed].flatMap((o) => o.overrides.map((ov) => ({ ...ov, title: o.title })));
  const addedOnTop = [...active, ...closed].filter((o) => o.addedReason);

  return (
    <>
      <div className="grid gap-3">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Review {period}</h1>
          <p className="max-w-prose text-sm text-muted-foreground">
            Grade each objective from 0 to 1, say what happened and what you&rsquo;d do differently, then close it.
            Must-hit objectives should reach 1.0; for stretch objectives, about 0.7 is success.
          </p>
        </div>
        {periods.length > 1 && (
          <nav aria-label="Periods" className="flex flex-wrap gap-1">
            {[...new Set([currentYear(), ...periods])].sort().reverse().map((p) => (
              <Link
                key={p}
                href={`/review?period=${p}`}
                className={buttonVariants({ variant: p === period ? "secondary" : "ghost", size: "sm" })}
              >
                {p}
              </Link>
            ))}
          </nav>
        )}
      </div>

      {summary.graded > 0 && (
        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-background p-5">
            <span className="text-2xl font-semibold tabular-nums">{summary.average?.toFixed(2)}</span>
            <span className="block text-sm text-muted-foreground">Average grade, {summary.graded} closed</span>
          </div>
          <div className="rounded-xl border bg-background p-5">
            <span className="text-2xl font-semibold tabular-nums">
              {summary.mustHitMet}/{summary.mustHitTotal}
            </span>
            <span className="block text-sm text-muted-foreground">Must-hit objectives fully met</span>
          </div>
          <div className="rounded-xl border bg-background p-5">
            <span className="text-2xl font-semibold tabular-nums">
              {summary.stretchAverage === null ? "–" : summary.stretchAverage.toFixed(2)}
            </span>
            <span className="block text-sm text-muted-foreground">Stretch average (aim for about 0.7)</span>
          </div>
        </section>
      )}

      {active.length > 0 && (
        <section className="grid gap-3">
          <h2 className="text-lg font-medium">To close</h2>
          {active.map((o) => {
            const progress = objectiveProgress(o.keyResults);
            return (
              <Card key={o.id} id={o.id}>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                    <Link href={`/objectives/${o.id}`} className="hover:underline">
                      {o.title}
                    </Link>
                    <KindBadge kind={o.kind} />
                  </CardTitle>
                  <ProgressBar value={progress} label={`Progress on ${o.title}`} />
                </CardHeader>
                <CardContent>
                  <CloseForm objectiveId={o.id} suggested={suggestedGrade(progress)} kind={o.kind} previous={o} />
                </CardContent>
              </Card>
            );
          })}
        </section>
      )}

      {closed.length > 0 && (
        <section className="grid gap-3">
          <h2 className="text-lg font-medium">Closed</h2>
          {closed.map((o) => (
            <article key={o.id} className="grid gap-2 rounded-xl border bg-background p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  <Link href={`/objectives/${o.id}`} className="hover:underline">
                    {o.title}
                  </Link>
                  <KindBadge kind={o.kind} />
                </span>
                {o.finalScore !== null && <Grade score={o.finalScore} />}
              </div>
              {o.reviewWhatHappened && <p className="text-sm">{o.reviewWhatHappened}</p>}
              {o.reviewWhy && <p className="text-sm text-muted-foreground">Why: {o.reviewWhy}</p>}
              {o.reviewNextTime && <p className="text-sm text-muted-foreground">Next time: {o.reviewNextTime}</p>}
              <form action={reopenObjectiveAction}>
                <input type="hidden" name="objectiveId" value={o.id} />
                <Button type="submit" variant="ghost" size="sm">
                  Reopen
                </Button>
              </form>
            </article>
          ))}
        </section>
      )}

      {(overrides.length > 0 || addedOnTop.length > 0 || parked.length > 0) && (
        <section className="grid gap-3 rounded-xl border bg-background p-5">
          <h2 className="font-medium">What you decided along the way</h2>
          <p className="text-sm text-muted-foreground">Were these the right calls?</p>
          <ul className="grid gap-2 text-sm">
            {overrides.map((ov) => (
              <li key={ov.id}>
                <Badge variant="outline">Over the limit</Badge> {ov.title}: {ov.reason}
              </li>
            ))}
            {addedOnTop.map((o) => (
              <li key={o.id}>
                <Badge variant="outline">Added on top</Badge> {o.title}: {o.addedReason}
              </li>
            ))}
            {parked.map((o) => (
              <li key={o.id}>
                <Badge variant="outline">Not doing</Badge> {o.title}: {o.parkedReason}
              </li>
            ))}
          </ul>
        </section>
      )}

      {active.length === 0 && closed.length === 0 && (
        <p className="text-sm text-muted-foreground">Nothing to review for {period}.</p>
      )}

      <p className="text-xs text-muted-foreground/80">
        Grading after Google&rsquo;s OKR guidance (re:Work); review questions after the after-action review.
      </p>
    </>
  );
}
