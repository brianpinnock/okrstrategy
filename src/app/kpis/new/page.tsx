import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiForm } from "@/components/kpi-forms";
import { elementOptions } from "@/lib/kpi-data";
import { getStrategy } from "@/lib/okr";
import { requireCurrent } from "@/lib/session";
import { teamOptions } from "@/lib/team-data";
import { memberOptions } from "@/lib/workspace-data";
import { elementKinds } from "@/lib/strategy";

export const metadata: Metadata = { title: "Add KPI" };

export default function NewKpiPage() {
  return (
    <Card className="mx-auto w-full max-w-3xl">
      <CardHeader>
        <CardTitle>Add a KPI</CardTitle>
        <p className="text-sm text-muted-foreground">
          A measure you will read on a regular rhythm, with a target that says what good looks like.
        </p>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
          <NewKpiForm />
        </Suspense>
      </CardContent>
    </Card>
  );
}

async function NewKpiForm() {
  const user = await requireCurrent();
  const [elements, { strategy }, teams, members] = await Promise.all([
    elementOptions(user),
    getStrategy(user),
    teamOptions(user.workspaceId),
    memberOptions(user.workspaceId),
  ]);
  return (
    <KpiForm
      elements={elements.map((e) => ({ id: e.id, group: elementKinds[e.kind].label, text: e.text }))}
      engine={strategy?.economicEngine ?? null}
      teams={teams}
      members={members}
      currentUserId={user.userId}
    />
  );
}
