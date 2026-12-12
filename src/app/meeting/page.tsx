import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowDown, ArrowUp, CalendarCheck, Circle, CircleCheck, ListPlus, Play, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BriefButton } from "@/components/brief-button";
import { CheckinToneBadge } from "@/components/checkin-brief";
import { IssueAbout } from "@/components/issue";
import { KpiStatusBadge } from "@/components/kpi";
import { CommitmentForm, IssueForm, MeetingNotesForm, SolveIssueForm } from "@/components/meeting-forms";
import { ProgressBar } from "@/components/progress-bar";
import { TeamTabs } from "@/components/team-tabs";
import { raiseIssueAction, rankIssueAction } from "@/app/issues/actions";
import { startMeetingAction, writeMeetingBriefAction } from "./actions";
import { activeKeyResults } from "@/lib/actions-data";
import { grokEnabled } from "@/lib/grok";
import { linkOptions } from "@/lib/issue-data";
import { formatKpiValue } from "@/lib/kpi";
import { commitmentSummary, completionRate, issueTitleFor, linkKey, parseStoredMeetingBrief } from "@/lib/meeting";
import { agenda, pastMeetings } from "@/lib/meeting-data";
import { currentPeriod, formatPercent } from "@/lib/progress";
import { requireCurrent } from "@/lib/session";
import { myTeamIds, teamOptions } from "@/lib/team-data";
import { parseTeamScope, scopeTeamId } from "@/lib/teams";
import { LOW_CHANCE, chancePercent } from "@/lib/forecast";
import { ACTION_LIMIT, isoWeek, shiftWeek, weekLabel } from "@/lib/week";

export const metadata: Metadata = { title: "Weekly meeting" };

const time = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function MeetingPage({ searchParams }: PageProps<"/meeting">) {
  return (
    <div className="grid gap-6">
      <Suspense fallback={<p className="text-muted-foreground">Building the agenda…</p>}>
        <Meeting searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function Step({ n, title, hint, children, aside }: { n: number; title: string; hint: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
          <span className="flex items-center gap-2">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-foreground text-xs text-background" aria-hidden>
              {n}
            </span>
            {title}
          </span>
          {aside && <span className="text-sm font-normal text-muted-foreground">{aside}</span>}
        </CardTitle>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-4">{children}</CardContent>
    </Card>
  );
}

async function Meeting({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const [teams, mine] = await Promise.all([teamOptions(user.workspaceId), myTeamIds(user)]);
  const scope = parseTeamScope(
    typeof params.team === "string" ? params.team : undefined,
    teams.map((t) => t.id),
    mine.length > 0 ? { kind: "team", teamId: mine[0] } : { kind: "workspace" },
  );
  const teamId = scopeTeamId(scope);
  const team = teamId ?? "workspace";
  const teamName = teams.find((t) => t.id === teamId)?.name ?? "Whole workspace";
  const week = isoWeek();
  const period = currentPeriod();

  const [a, history, keyResults, links] = await Promise.all([
    agenda(user, teamId, week, period),
    pastMeetings(user, teamId),
    activeKeyResults(user),
    linkOptions(user),
  ]);
  const commitments = commitmentSummary(a.people, a.lastWeek, a.thisWeek);
  const rate = completionRate(commitments);
  const brief = parseStoredMeetingBrief(a.meeting?.brief ?? null);
  const kpisToWatch = a.kpis.filter((k) => k.summary.status === "off_target" || k.summary.status === "watch");
  const heldAt = a.meeting?.heldAt ?? null;
  const past = history.filter((m) => m.week !== week);
  const peopleOptions = a.people.map((p) => ({ id: p.id, label: p.name }));
  const teamOpts = teams.map((t) => ({ id: t.id, label: t.name }));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid min-w-0 gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Weekly meeting{teams.length > 0 && <span className="text-muted-foreground"> · {teamName}</span>}
          </h1>
          <p className="text-sm text-muted-foreground">
            Week {week.slice(6)} · {weekLabel(week)}
          </p>
        </div>
        {heldAt ? (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-100 px-2 py-1 text-sm font-medium text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
            <CalendarCheck className="size-4" aria-hidden /> Held · {time.format(heldAt)}
          </span>
        ) : (
          <form action={startMeetingAction}>
            <input type="hidden" name="team" value={team} />
            <Button type="submit">
              <Play data-icon="inline-start" /> Start meeting
            </Button>
          </form>
        )}
      </div>
      <TeamTabs basePath="/meeting" teams={teams} current={teamId} mine={mine} />

      {(brief || grokEnabled()) && (
        <section aria-labelledby="meeting-brief" className="grid gap-3 rounded-xl border bg-background p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="grid gap-1">
              <h2 id="meeting-brief" className="flex items-center gap-1.5 font-medium">
                <Sparkles className="size-4" aria-hidden /> Agenda notes
              </h2>
              {!brief && (
                <p className="max-w-prose text-sm text-muted-foreground">
                  Ask Grok for a short read of the scoreboard and what needs attention, with questions to discuss.
                  Objective and KPI names, statuses, issue titles and last week&rsquo;s completion are sent to xAI. The
                  statuses come from the app; Grok can still get things wrong.
                </p>
              )}
              {brief && a.meeting?.briefAt && (
                <p className="text-xs text-muted-foreground">Drafted by Grok · {time.format(a.meeting.briefAt)}</p>
              )}
            </div>
            {grokEnabled() && (
              <BriefButton
                label={brief ? "Draft again" : "Draft the agenda notes with Grok"}
                action={writeMeetingBriefAction.bind(null, team)}
                variant={brief ? "outline" : "default"}
              />
            )}
          </div>
          {brief && (
            <>
              <p className="max-w-3xl">{brief.summary}</p>
              <div className="grid gap-1">
                <h3 className="text-sm font-medium">To discuss</h3>
                <ol className="ml-5 grid list-decimal gap-1 text-sm">
                  {brief.questions.map((q) => (
                    <li key={q}>{q}</li>
                  ))}
                </ol>
              </div>
            </>
          )}
        </section>
      )}

      <Step
        n={1}
        title="Last week's commitments"
        hint={`What each person said they would do in week ${shiftWeek(week, -1).slice(6)}, and whether it got done.`}
        aside={rate === null ? undefined : `${formatPercent(rate)} done`}
      >
        {a.people.length === 0 ? (
          <p className="text-sm text-muted-foreground">No one is in this team yet.</p>
        ) : (
          <ul className="grid gap-4">
            {commitments.map((c) => (
              <li key={c.person.id} className="grid gap-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium">{c.person.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {c.total === 0 ? "No commitments" : `${c.done} of ${c.total} done`}
                    {c.movedOn > 0 && ` · ${c.movedOn} moved on to this week`}
                  </span>
                </div>
                {c.actions.length > 0 && (
                  <ul className="grid gap-1 text-sm">
                    {c.actions.map((x) => (
                      <li key={x.id} className="flex items-start gap-2">
                        {x.done ? (
                          <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
                        ) : (
                          <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                        )}
                        <span className="min-w-0 break-words">
                          <span className="sr-only">{x.done ? "Done: " : "Not done: "}</span>
                          {x.text}
                          {!x.done && <span className="text-muted-foreground"> · not done</span>}
                        </span>
                        {x.carriedOver > 0 && (
                          <Badge variant="outline" className="ml-auto shrink-0">
                            Moved on {x.carriedOver}×
                          </Badge>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </Step>

      <Step n={2} title="Scoreboard" hint={`This quarter's objectives (${period}) and the KPIs that are off target or on watch.`}>
        {a.scoreboard.length === 0 ? (
          <p className="text-sm text-muted-foreground">No active objectives for {period}.</p>
        ) : (
          <ul className="grid gap-3">
            {a.scoreboard.map((o) => (
              <li key={o.id} className="grid gap-2 rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Link href={`/objectives/${o.id}`} className="min-w-0 break-words font-medium hover:underline">
                    {o.title}
                  </Link>
                  <CheckinToneBadge tone={o.status.tone} />
                </div>
                <ProgressBar value={o.progress} label={`Progress on ${o.title}`} />
                <p className="text-xs text-muted-foreground">
                  {o.owner.name} · {o.status.reasons.join("; ")}
                </p>
              </li>
            ))}
          </ul>
        )}
        {kpisToWatch.length > 0 ? (
          <ul className="grid gap-1.5 text-sm">
            {kpisToWatch.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <KpiStatusBadge status={k.summary.status} />
                <Link href={`/kpis/${k.id}`} className="min-w-0 break-words hover:underline">
                  {k.name}
                </Link>
                {k.summary.latest && (
                  <span className="text-muted-foreground">
                    {formatKpiValue(k.summary.latest.value, k.unit)}
                    {k.target !== null && ` · target ${formatKpiValue(k.target, k.unit)}`}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          a.kpis.length > 0 && <p className="text-sm text-muted-foreground">Every KPI is on target or has no target.</p>
        )}
      </Step>

      <Step
        n={3}
        title="Needs attention"
        hint={`Key results with no check-in since Monday, with low or falling confidence or with less than a ${chancePercent(LOW_CHANCE)} chance of success; high risks; and anything off track. Add what needs a decision to the issues.`}
      >
        {a.attention.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing needs attention this week.</p>
        ) : (
          <ul className="grid gap-2">
            {a.attention.map((item) => (
              <li key={linkKey(item.link)} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="grid min-w-0 gap-1">
                  <Link href={item.href} className="min-w-0 break-words font-medium hover:underline">
                    {item.title}
                  </Link>
                  {item.context && <span className="text-xs text-muted-foreground">{item.context}</span>}
                  <ul className="flex flex-wrap gap-1.5">
                    {item.reasons.map((r) => (
                      <li key={r.reason} className="rounded-md border px-1.5 py-0.5 text-xs">
                        {r.words}
                      </li>
                    ))}
                  </ul>
                </div>
                {item.onList ? (
                  <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                    <CircleCheck className="size-4" aria-hidden /> On the issues list
                  </span>
                ) : (
                  <form action={raiseIssueAction}>
                    <input type="hidden" name="team" value={team} />
                    <input type="hidden" name="title" value={issueTitleFor(item)} />
                    <input type="hidden" name="link" value={linkKey(item.link)} />
                    <Button type="submit" variant="outline" size="sm">
                      <ListPlus data-icon="inline-start" /> Add to issues
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </Step>

      <Step
        n={4}
        title="Issues"
        hint="Work down the list from the top: talk it through, decide, write the decision down. Whatever is left waits for next week."
        aside={
          <Link href={`/issues?team=${team}`} className="underline">
            All issues
          </Link>
        }
      >
        {a.openIssues.length === 0 ? (
          <p className="text-sm text-muted-foreground">No open issues.</p>
        ) : (
          <ol className="grid gap-2">
            {a.openIssues.map((i, n) => (
              <li key={i.id} className="grid gap-2 rounded-lg border p-3">
                <div className="flex items-start gap-2">
                  <span className="w-5 shrink-0 pt-0.5 text-sm tabular-nums text-muted-foreground">{n + 1}.</span>
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <Link href={`/issues/${i.id}`} className="min-w-0 break-words font-medium hover:underline">
                      {i.title}
                    </Link>
                    <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                      <span>{i.owner ? `Owner: ${i.owner.name}` : "No owner"}</span>
                      <IssueAbout issue={i} />
                    </span>
                  </div>
                  <div className="flex shrink-0 gap-0.5">
                    <form action={rankIssueAction}>
                      <input type="hidden" name="issueId" value={i.id} />
                      <input type="hidden" name="direction" value="up" />
                      <Button type="submit" variant="ghost" size="icon" disabled={n === 0} aria-label={`Move "${i.title}" up`}>
                        <ArrowUp />
                      </Button>
                    </form>
                    <form action={rankIssueAction}>
                      <input type="hidden" name="issueId" value={i.id} />
                      <input type="hidden" name="direction" value="down" />
                      <Button
                        type="submit"
                        variant="ghost"
                        size="icon"
                        disabled={n === a.openIssues.length - 1}
                        aria-label={`Move "${i.title}" down`}
                      >
                        <ArrowDown />
                      </Button>
                    </form>
                  </div>
                </div>
                <details className="pl-7">
                  <summary className="cursor-pointer text-sm underline-offset-4 hover:underline">Solve</summary>
                  <div className="pt-2">
                    <SolveIssueForm issueId={i.id} />
                  </div>
                </details>
              </li>
            ))}
          </ol>
        )}
        <details>
          <summary className="cursor-pointer text-sm font-medium underline-offset-4 hover:underline">Raise an issue</summary>
          <div className="pt-3">
            <IssueForm team={team} teams={teamOpts} people={peopleOptions} links={links} />
          </div>
        </details>
      </Step>

      <Step
        n={5}
        title="New commitments"
        hint={`One to three things each person will do this week to move the scoreboard. At most ${ACTION_LIMIT} open each.`}
      >
        {a.people.length > 0 && (
          <ul className="grid gap-3">
            {a.people.map((p) => {
              const own = a.thisWeek.filter((x) => x.ownerId === p.id);
              return (
                <li key={p.id} className="grid gap-1">
                  <span className="text-sm font-medium">{p.name}</span>
                  {own.length === 0 ? (
                    <span className="text-sm text-muted-foreground">Nothing yet</span>
                  ) : (
                    <ul className="grid gap-0.5 text-sm">
                      {own.map((x) => (
                        <li key={x.id} className="flex items-start gap-2">
                          {x.done ? (
                            <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
                          ) : (
                            <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                          )}
                          <span className="min-w-0 break-words">
                            <span className="sr-only">{x.done ? "Done: " : "Open: "}</span>
                            {x.text}
                            {x.keyResult && <span className="text-muted-foreground"> · {x.keyResult.title}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {a.people.length > 0 ? (
          <CommitmentForm
            people={peopleOptions}
            keyResults={keyResults.map((kr) => ({ id: kr.id, label: `${kr.title} · ${kr.objectiveTitle}` }))}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Add people to this team on the{" "}
            <Link href="/people" className="underline">
              People
            </Link>{" "}
            page first.
          </p>
        )}
      </Step>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Meeting notes</CardTitle>
          <p className="text-sm text-muted-foreground">
            {heldAt ? "Saved with this week's meeting." : "Start the meeting to record it in the history. Notes save either way."}
          </p>
        </CardHeader>
        <CardContent>
          <MeetingNotesForm key={team} team={team} attendees={a.meeting?.attendees ?? null} notes={a.meeting?.notes ?? null} />
        </CardContent>
      </Card>

      <section aria-labelledby="past-meetings" className="grid gap-3">
        <h2 id="past-meetings" className="text-lg font-medium">
          Past meetings
        </h2>
        {past.length === 0 ? (
          <p className="text-sm text-muted-foreground">No earlier meetings recorded for {teamName}.</p>
        ) : (
          <ul className="grid gap-2">
            {past.map((m) => (
              <li key={m.id}>
                <details className="rounded-lg border bg-background p-3">
                  <summary className="cursor-pointer">
                    <span className="font-medium">Week {m.week.slice(6)}</span>
                    <span className="text-sm text-muted-foreground">
                      {" "}
                      · {weekLabel(m.week)} · {m.solved.length} issue{m.solved.length === 1 ? "" : "s"} solved
                    </span>
                  </summary>
                  <div className="grid gap-2 pt-3 text-sm">
                    {m.attendees && <p className="text-muted-foreground">Came: {m.attendees}</p>}
                    {m.notes && <p className="whitespace-pre-line break-words">{m.notes}</p>}
                    {m.solved.length > 0 && (
                      <ul className="grid gap-1">
                        {m.solved.map((i) => (
                          <li key={i.id} className="break-words">
                            <CircleCheck className="mr-1 inline size-4 text-emerald-600" aria-hidden />
                            <Link href={`/issues/${i.id}`} className="font-medium hover:underline">
                              {i.title}
                            </Link>
                            {i.resolution && <span className="text-muted-foreground"> · {i.resolution}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {!m.attendees && !m.notes && m.solved.length === 0 && (
                      <p className="text-muted-foreground">No notes were written.</p>
                    )}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-muted-foreground/80">
        The order follows the weekly accountability session in McChesney, Covey and Huling&rsquo;s execution model and
        Patrick Lencioni&rsquo;s tactical meeting (<i>Death by Meeting</i>, 2004); issues are raised, talked through and closed with a written decision.{" "}
        <Link href="/week" className={buttonVariants({ variant: "link", size: "sm" })}>
          Your own week
        </Link>
      </p>
    </>
  );
}
