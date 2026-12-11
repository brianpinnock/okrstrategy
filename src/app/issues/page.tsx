import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { IssueStatusBadge } from "@/components/issue";
import { IssueForm } from "@/components/meeting-forms";
import { TeamTabs } from "@/components/team-tabs";
import { linkOptions, listIssues } from "@/lib/issue-data";
import { meetingPeople } from "@/lib/meeting-data";
import { requireCurrent } from "@/lib/session";
import { myTeamIds, teamOptions } from "@/lib/team-data";
import { parseTeamScope, scopeTeamId } from "@/lib/teams";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Issues" };

const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function IssuesPage({ searchParams }: PageProps<"/issues">) {
  return (
    <div className="grid gap-6">
      <Suspense fallback={<p className="text-muted-foreground">Loading issues…</p>}>
        <Issues searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Issues({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const [teams, mine] = await Promise.all([teamOptions(user.workspaceId), myTeamIds(user)]);
  const scope = parseTeamScope(
    typeof params.team === "string" ? params.team : undefined,
    teams.map((t) => t.id),
    mine.length > 0 ? { kind: "team", teamId: mine[0] } : { kind: "workspace" },
  );
  const teamId = scopeTeamId(scope);
  const team = teamId ?? "workspace";
  const solvedTab = params.show === "solved";
  const [open, solved, people, links] = await Promise.all([
    listIssues(user, teamId, "open"),
    listIssues(user, teamId, "solved"),
    meetingPeople(user, null),
    linkOptions(user),
  ]);
  const rows = solvedTab ? solved : open;

  const tab = (key: "open" | "solved", label: string, n: number) => {
    const active = (key === "solved") === solvedTab;
    return (
      <Link
        href={`/issues?team=${team}${key === "solved" ? "&show=solved" : ""}`}
        aria-current={active ? "page" : undefined}
        className={cn(active ? "font-medium" : "underline")}
      >
        {label} ({n})
      </Link>
    );
  };

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Issues</h1>
          <p className="max-w-prose text-sm text-muted-foreground">
            Problems, obstacles and open questions the team needs to settle. Rank them, take them in order at the
            weekly meeting, and write down what you decided when one is solved.
          </p>
        </div>
        <Link href={`/meeting?team=${team}`} className={buttonVariants({ variant: "outline" })}>
          Weekly meeting
        </Link>
      </div>
      <TeamTabs basePath="/issues" teams={teams} current={teamId} mine={mine} extra={solvedTab ? "&show=solved" : ""} />

      <nav aria-label="Which issues" className="flex flex-wrap gap-4 text-sm">
        {tab("open", "Open", open.length)}
        {tab("solved", "Solved", solved.length)}
      </nav>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{solvedTab ? "Nothing solved yet." : "No open issues."}</p>
      ) : (
        <ol className="grid gap-2">
          {rows.map((i, n) => (
            <li key={i.id}>
              <Link
                href={`/issues/${i.id}`}
                className="grid gap-1 rounded-xl border bg-background px-4 py-3 text-sm transition-colors hover:border-foreground/30"
              >
                <span className="flex items-start gap-2">
                  {!solvedTab && <span className="w-5 shrink-0 tabular-nums text-muted-foreground">{n + 1}.</span>}
                  <span className="min-w-0 break-words font-medium">{i.title}</span>
                </span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                  <IssueStatusBadge status={i.status} />
                  <span>{i.owner ? `Owner: ${i.owner.name}` : "No owner"}</span>
                  {i.solvedAt && <span>Solved {shortDate.format(i.solvedAt)}</span>}
                  {i.keyResult || i.objective || i.kpi || i.risk ? (
                    <span className="min-w-0 break-words">
                      {i.keyResult
                        ? `Key result: ${i.keyResult.title}`
                        : i.objective
                          ? `Objective: ${i.objective.title}`
                          : i.kpi
                            ? `KPI: ${i.kpi.name}`
                            : `Risk: ${i.risk!.title}`}
                    </span>
                  ) : null}
                </span>
                {i.resolution && <span className="break-words">Decided: {i.resolution}</span>}
              </Link>
            </li>
          ))}
        </ol>
      )}

      {!solvedTab && (
        <section aria-labelledby="new-issue" className="grid gap-3 rounded-xl border bg-background p-5">
          <h2 id="new-issue" className="font-medium">
            Raise an issue
          </h2>
          <IssueForm
            team={team}
            teams={teams.map((t) => ({ id: t.id, label: t.name }))}
            people={people.map((p) => ({ id: p.id, label: p.name }))}
            links={links}
          />
        </section>
      )}
      <p className="text-xs text-muted-foreground/80">
        Issues are raised, talked through and closed with a written decision, a routine common to many weekly team
        meetings.
      </p>
    </>
  );
}
