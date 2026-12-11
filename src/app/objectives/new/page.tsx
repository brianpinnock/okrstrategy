import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ObjectiveForm } from "@/components/objective-form";
import { currentYear } from "@/lib/cascade";
import { grokEnabled } from "@/lib/grok";
import { annualGoalOptions, strategyChoiceOptions } from "@/lib/okr";
import { elementKinds } from "@/lib/strategy";
import { currentPeriod } from "@/lib/progress";
import { requireCurrent } from "@/lib/session";
import { myTeamIds, teamOptions } from "@/lib/team-data";
import { memberOptions } from "@/lib/workspace-data";

export const metadata: Metadata = { title: "Add candidate" };

export default function NewObjectivePage({ searchParams }: PageProps<"/objectives/new">) {
  return (
    <Card className="mx-auto w-full max-w-3xl">
      <CardHeader>
        <CardTitle>Add a candidate</CardTitle>
        <p className="text-sm text-muted-foreground">
          Every objective starts as a scored candidate. Activate it once it earns a slot.
        </p>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
          <SignedInForm searchParams={searchParams} />
        </Suspense>
      </CardContent>
    </Card>
  );
}

async function SignedInForm({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const [annualGoals, choices, teams, members, mine] = await Promise.all([
    annualGoalOptions(user),
    strategyChoiceOptions(user),
    teamOptions(user.workspaceId),
    memberOptions(user.workspaceId),
    myTeamIds(user),
  ]);
  const askedTeam = typeof params.team === "string" ? params.team : undefined;
  // "workspace" asks for no team; otherwise the team asked for, else the person's only team.
  const defaultTeamId =
    askedTeam === "workspace"
      ? ""
      : teams.some((t) => t.id === askedTeam)
        ? askedTeam
        : mine.length === 1
          ? mine[0]
          : undefined;
  const parent = typeof params.parent === "string" ? params.parent : undefined;
  return (
    <ObjectiveForm
      defaultPeriod={currentPeriod()}
      defaultYear={currentYear()}
      defaultLevel={params.level === "annual" ? "annual" : "quarterly"}
      defaultParentId={annualGoals.some((g) => g.id === parent) ? parent : undefined}
      annualGoals={annualGoals}
      choices={choices.map((c) => ({ id: c.id, label: `${elementKinds[c.kind].singular} · ${c.text}` }))}
      teams={teams}
      members={members}
      defaultTeamId={defaultTeamId}
      currentUserId={user.userId}
      grokEnabled={grokEnabled()}
    />
  );
}
