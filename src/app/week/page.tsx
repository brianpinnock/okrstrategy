import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CircleCheck, Circle, Trash2, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AddActionForm, CarryOverButton, WeekReviewForm } from "@/components/week-forms";
import { activeKeyResults, getWeek } from "@/lib/actions-data";
import { requireUser } from "@/lib/session";
import { ACTION_LIMIT, isWeekCode, isoWeek, needsCheckIn, shiftWeek, weekLabel } from "@/lib/week";
import { deleteActionAction, toggleActionAction } from "./actions";

export const metadata: Metadata = { title: "This week" };

export default function WeekPage({ searchParams }: PageProps<"/week">) {
  return (
    <div className="grid gap-6">
      <Suspense fallback={<p className="text-muted-foreground">Loading the week…</p>}>
        <Week searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Week({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const today = isoWeek();
  const week = typeof params.week === "string" && isWeekCode(params.week) ? params.week : today;
  const isCurrent = week === today;
  const [{ actions, review }, keyResults] = await Promise.all([
    getWeek(user.id, week),
    activeKeyResults(user.id),
  ]);
  const open = actions.filter((a) => !a.done);
  const done = actions.filter((a) => a.done);
  const dueCheckIns = isCurrent ? keyResults.filter((kr) => needsCheckIn(kr.lastCheckIn?.createdAt)) : [];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{isCurrent ? "This week" : `Week ${week.slice(6)}`}</h1>
          <p className="text-sm text-muted-foreground">{weekLabel(week)}</p>
        </div>
        <nav className="flex items-center gap-1" aria-label="Weeks">
          <Link href={`/week?week=${shiftWeek(week, -1)}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            ← Previous
          </Link>
          {!isCurrent && (
            <Link href="/week" className={buttonVariants({ variant: "outline", size: "sm" })}>
              This week
            </Link>
          )}
          <Link href={`/week?week=${shiftWeek(week, 1)}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            Next →
          </Link>
        </nav>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-3 text-base">
            <span>Plan</span>
            <span className="text-sm font-normal text-muted-foreground">
              {open.length} of {ACTION_LIMIT} open
            </span>
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            The few things that will move your key results this week. Five commitments is a plan; more
            is a to-do list.
          </p>
        </CardHeader>
        <CardContent className="grid gap-4">
          {open.length === 0 && <p className="text-sm text-muted-foreground">Nothing planned yet.</p>}
          <ul className="grid gap-2">
            {open.map((a) => (
              <li key={a.id} className="grid gap-1 rounded-lg border p-3">
                <div className="flex items-start gap-2">
                  <form action={toggleActionAction}>
                    <input type="hidden" name="actionId" value={a.id} />
                    <Button type="submit" variant="ghost" size="icon" aria-label={`Mark "${a.text}" done`}>
                      <Circle />
                    </Button>
                  </form>
                  <div className="grid flex-1 gap-1 pt-1.5">
                    <span>{a.text}</span>
                    {a.keyResult ? (
                      <Link href={`/objectives/${a.keyResult.objective.id}`} className="text-xs text-muted-foreground hover:underline">
                        Moves: {a.keyResult.title} · {a.keyResult.objective.title}
                      </Link>
                    ) : (
                      <span className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                        <TriangleAlert className="size-3" /> Not linked to a key result
                      </span>
                    )}
                  </div>
                  {a.carriedOver > 0 && (
                    <Badge variant="outline" className="shrink-0">
                      Moved on {a.carriedOver}×
                    </Badge>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1 pl-10">
                  <CarryOverButton actionId={a.id} />
                  <form action={deleteActionAction}>
                    <input type="hidden" name="actionId" value={a.id} />
                    <Button type="submit" variant="ghost" size="sm" aria-label={`Delete "${a.text}"`}>
                      <Trash2 data-icon="inline-start" /> Delete
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
          {open.length < ACTION_LIMIT ? (
            <AddActionForm
              week={week}
              keyResults={keyResults.map((kr) => ({ id: kr.id, label: `${kr.title} · ${kr.objectiveTitle}` }))}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              The plan is full. Finish one, move one on, or drop one to add another.
            </p>
          )}
        </CardContent>
      </Card>

      {dueCheckIns.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Check-ins due</CardTitle>
            <p className="text-sm text-muted-foreground">
              These key results haven&rsquo;t had a check-in since Monday. Update the number and your confidence.
            </p>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-1 text-sm">
              {dueCheckIns.map((kr) => (
                <li key={kr.id} className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/objectives/${kr.objectiveId}`} className="underline">
                    {kr.title}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {kr.objectiveTitle}
                    {kr.lastCheckIn ? ` · last confidence ${kr.lastCheckIn.confidence}/10` : " · never checked in"}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Wins</CardTitle>
          <p className="text-sm text-muted-foreground">Look back at the end of the week: what got done, and what you learned.</p>
        </CardHeader>
        <CardContent className="grid gap-4">
          {done.length > 0 ? (
            <ul className="grid gap-1">
              {done.map((a) => (
                <li key={a.id} className="flex items-center gap-2">
                  <form action={toggleActionAction}>
                    <input type="hidden" name="actionId" value={a.id} />
                    <Button type="submit" variant="ghost" size="icon" aria-label={`Mark "${a.text}" not done`}>
                      <CircleCheck className="text-emerald-600" />
                    </Button>
                  </form>
                  <span className="text-sm">{a.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing ticked off yet.</p>
          )}
          <WeekReviewForm key={week} week={week} review={review} />
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground/80">
        After Christina Wodtke&rsquo;s Monday commitments and Friday wins, Radical Focus (2015)
      </p>
    </>
  );
}
