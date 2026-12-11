import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Star, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AddTeamMemberForm, EditTeamForm, NewTeamForm } from "@/components/team-forms";
import { OBJECTIVE_LIMIT } from "@/lib/focus";
import { listObjectives } from "@/lib/okr";
import { currentPeriod } from "@/lib/progress";
import { canManage } from "@/lib/roles";
import { requireCurrent } from "@/lib/session";
import { listTeams, workload } from "@/lib/team-data";
import { PERSON_OBJECTIVE_GUIDE, loadWarnings } from "@/lib/teams";
import { ACTION_LIMIT, isoWeek } from "@/lib/week";
import { deleteTeamAction, removeTeamMemberAction, setLeadAction } from "./actions";

export const metadata: Metadata = { title: "People" };

export default function PeoplePage() {
  return (
    <div className="grid gap-6">
      <Suspense fallback={<p className="text-muted-foreground">Loading people…</p>}>
        <People />
      </Suspense>
    </div>
  );
}

async function People() {
  const c = await requireCurrent();
  const period = currentPeriod();
  const [load, teams, active] = await Promise.all([
    workload(c.workspaceId, period, isoWeek()),
    listTeams(c.workspaceId),
    listObjectives(c, "active"),
  ]);
  const manage = canManage(c.role);
  const leads = new Set(
    teams.flatMap((t) => t.members.filter((m) => m.isLead && m.user.id === c.userId).map(() => t.id)),
  );
  const inQuarter = (teamId: string | null) =>
    active.filter((o) => o.level === "quarterly" && o.period === period && o.teamId === teamId).length;

  return (
    <>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">People</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Who is carrying what this quarter, and the teams goals and KPIs belong to. Each team gets its
          own {OBJECTIVE_LIMIT} objective slots a quarter; so does the workspace as a whole.
        </p>
      </div>

      <section className="grid gap-3">
        <h2 className="text-lg font-medium">Workload in {period}</h2>
        <div className="overflow-x-auto rounded-xl border bg-background">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="px-4 py-2 font-medium">Person</th>
                <th scope="col" className="px-4 py-2 font-medium">Objectives owned</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">KPIs owned</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Open actions this week</th>
              </tr>
            </thead>
            <tbody>
              {load.map((p) => {
                const warnings = loadWarnings({
                  objectives: p.objectives.length,
                  kpis: p.kpis,
                  openActions: p.openActions,
                });
                return (
                  <tr key={p.id} className="border-b align-top last:border-0">
                    <td className="px-4 py-3">
                      <span className="font-medium">
                        {p.name}
                        {p.id === c.userId && <span className="font-normal text-muted-foreground"> (you)</span>}
                      </span>
                      {p.teams.length > 0 && (
                        <span className="block text-xs text-muted-foreground">{p.teams.join(", ")}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {p.objectives.length === 0 ? (
                        <span className="text-muted-foreground">None</span>
                      ) : (
                        <ul className="grid gap-1">
                          {p.objectives.map((o) => (
                            <li key={o.id} className="flex flex-wrap items-center gap-1.5">
                              {o.isTopPriority && <Star className="size-3.5 text-amber-500" aria-label="Top priority" />}
                              <Link href={`/objectives/${o.id}`} className="underline">
                                {o.title}
                              </Link>
                              <span className="text-xs text-muted-foreground">{o.team?.name ?? "Whole workspace"}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {warnings.map((w) => (
                        <span
                          key={w}
                          className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                        >
                          <TriangleAlert className="size-3" aria-hidden />
                          {w}
                        </span>
                      ))}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{p.kpis}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {p.openActions} <span className="text-muted-foreground">of {ACTION_LIMIT}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          Owning more than {PERSON_OBJECTIVE_GUIDE} active objectives in a quarter is flagged: one person
          driving many goals usually means none get full attention.
        </p>
      </section>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-medium">Teams</h2>
          <span className="text-sm text-muted-foreground">
            Whole workspace: {inQuarter(null)} of {OBJECTIVE_LIMIT} objectives in {period}
          </span>
        </div>
        {teams.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No teams yet. Without teams, every goal belongs to the whole workspace and shares one set of
            slots.
          </p>
        )}
        {teams.map((t) => {
          const editable = manage || leads.has(t.id);
          const memberIds = new Set(t.members.map((m) => m.user.id));
          const addable = load.filter((p) => !memberIds.has(p.id)).map((p) => ({ id: p.id, name: p.name }));
          const used = inQuarter(t.id);
          return (
            <Card key={t.id}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  {t.name}
                  <span className={used > OBJECTIVE_LIMIT ? "text-sm font-normal text-destructive" : "text-sm font-normal text-muted-foreground"}>
                    {used} of {OBJECTIVE_LIMIT} objectives in {period}
                  </span>
                </CardTitle>
                {t.purpose && <p className="text-sm text-muted-foreground">{t.purpose}</p>}
              </CardHeader>
              <CardContent className="grid gap-4">
                {t.members.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No one in this team yet.</p>
                ) : (
                  <ul className="grid gap-1.5">
                    {t.members.map((m) => (
                      <li key={m.id} className="flex flex-wrap items-center gap-2 text-sm">
                        <span>{m.user.name}</span>
                        {m.isLead && <Badge variant="secondary">Lead</Badge>}
                        {manage && (
                          <form action={setLeadAction}>
                            <input type="hidden" name="teamMemberId" value={m.id} />
                            <Button type="submit" variant="ghost" size="sm">
                              {m.isLead ? "Remove as lead" : "Make lead"}
                            </Button>
                          </form>
                        )}
                        {(editable || m.user.id === c.userId) && (
                          <form action={removeTeamMemberAction}>
                            <input type="hidden" name="teamMemberId" value={m.id} />
                            <Button type="submit" variant="ghost" size="sm" className="text-destructive">
                              {m.user.id === c.userId ? "Leave team" : "Remove"}
                            </Button>
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {editable && <AddTeamMemberForm teamId={t.id} people={addable} />}
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <Link href={`/dashboard?team=${t.id}`} className="underline">
                    Team dashboard
                  </Link>
                </div>
                {editable && (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-muted-foreground">Edit team</summary>
                    <div className="mt-3 grid gap-3">
                      <EditTeamForm teamId={t.id} name={t.name} purpose={t.purpose} />
                      {manage && (
                        <form action={deleteTeamAction}>
                          <input type="hidden" name="teamId" value={t.id} />
                          <Button type="submit" variant="ghost" size="sm" className="text-destructive">
                            Delete team (its goals and KPIs move to the whole workspace)
                          </Button>
                        </form>
                      )}
                    </div>
                  </details>
                )}
              </CardContent>
            </Card>
          );
        })}
        {manage && (
          <Card>
            <CardHeader>
              <CardTitle>Add a team</CardTitle>
            </CardHeader>
            <CardContent>
              <NewTeamForm />
            </CardContent>
          </Card>
        )}
      </section>
    </>
  );
}
