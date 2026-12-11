import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IssueAbout, IssueStatusBadge } from "@/components/issue";
import { IssueForm, SolveIssueForm } from "@/components/meeting-forms";
import { deleteIssueAction, reopenIssueAction } from "../actions";
import { getIssue, linkOptions } from "@/lib/issue-data";
import { issueLink, linkKey } from "@/lib/meeting";
import { meetingPeople } from "@/lib/meeting-data";
import { requireCurrent } from "@/lib/session";
import { teamOptions } from "@/lib/team-data";

export const metadata: Metadata = { title: "Issue" };

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

export default function IssuePage({ params }: PageProps<"/issues/[id]">) {
  return (
    <div className="grid gap-6">
      <Suspense fallback={<p className="text-muted-foreground">Loading the issue…</p>}>
        <Issue params={params} />
      </Suspense>
    </div>
  );
}

async function Issue({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }] = await Promise.all([requireCurrent(), params]);
  const issue = await getIssue(user, id);
  if (!issue) notFound();
  const [teams, people, links] = await Promise.all([
    teamOptions(user.workspaceId),
    meetingPeople(user, null),
    linkOptions(user),
  ]);
  const team = issue.teamId ?? "workspace";
  const link = issueLink(issue);
  // Keep a link to something no longer in the list (a closed risk, a past objective) selectable.
  const linked = link ? linkKey(link) : "";
  const current =
    issue.keyResult?.title ?? issue.objective?.title ?? issue.kpi?.name ?? issue.risk?.title ?? null;
  const allLinks =
    linked && current && !links.some((l) => l.key === linked)
      ? [{ key: linked, label: current, group: "Current" }, ...links]
      : links;

  return (
    <>
      <div className="grid gap-2">
        <Link href={`/issues?team=${team}`} className="text-sm text-muted-foreground hover:underline">
          ← {issue.team?.name ?? "Whole workspace"} issues
        </Link>
        <h1 className="break-words text-2xl font-semibold tracking-tight">{issue.title}</h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <IssueStatusBadge status={issue.status} />
          {issue.raisedBy && <span>Raised by {issue.raisedBy.name}</span>}
          <span>{longDate.format(issue.createdAt)}</span>
          <IssueAbout issue={issue} />
        </div>
      </div>

      {issue.status === "solved" ? (
        <section className="grid gap-2 rounded-xl border bg-background p-5">
          <h2 className="font-medium">What we decided</h2>
          <p className="whitespace-pre-line break-words">{issue.resolution}</p>
          <p className="text-sm text-muted-foreground">
            Solved {issue.solvedAt && longDate.format(issue.solvedAt)}
            {issue.meeting && ` in the week ${issue.meeting.week.slice(6)} meeting`}
          </p>
          <form action={reopenIssueAction}>
            <input type="hidden" name="issueId" value={issue.id} />
            <Button type="submit" variant="outline" size="sm">
              Reopen
            </Button>
          </form>
        </section>
      ) : (
        <section className="grid gap-3 rounded-xl border bg-background p-5">
          <h2 className="font-medium">Solve it</h2>
          <SolveIssueForm issueId={issue.id} />
        </section>
      )}

      <section className="grid gap-3 rounded-xl border bg-background p-5">
        <h2 className="font-medium">Edit</h2>
        <IssueForm
          issue={{
            id: issue.id,
            title: issue.title,
            detail: issue.detail,
            ownerId: issue.ownerId,
            link: linked,
          }}
          team={team}
          teams={teams.map((t) => ({ id: t.id, label: t.name }))}
          people={people.map((p) => ({ id: p.id, label: p.name }))}
          links={allLinks}
        />
      </section>

      <form action={deleteIssueAction}>
        <input type="hidden" name="issueId" value={issue.id} />
        <Button type="submit" variant="ghost" size="sm" className="text-destructive">
          <Trash2 data-icon="inline-start" /> Delete issue
        </Button>
      </form>
    </>
  );
}
