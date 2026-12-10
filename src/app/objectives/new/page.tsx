import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ObjectiveForm } from "@/components/objective-form";
import { currentYear } from "@/lib/cascade";
import { grokEnabled } from "@/lib/grok";
import { annualGoalOptions, strategyChoiceOptions } from "@/lib/okr";
import { elementKinds } from "@/lib/strategy";
import { currentPeriod } from "@/lib/progress";
import { requireUser } from "@/lib/session";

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
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const [annualGoals, choices] = await Promise.all([
    annualGoalOptions(user.id),
    strategyChoiceOptions(user.id),
  ]);
  const parent = typeof params.parent === "string" ? params.parent : undefined;
  return (
    <ObjectiveForm
      defaultPeriod={currentPeriod()}
      defaultYear={currentYear()}
      defaultLevel={params.level === "annual" ? "annual" : "quarterly"}
      defaultParentId={annualGoals.some((g) => g.id === parent) ? parent : undefined}
      annualGoals={annualGoals}
      choices={choices.map((c) => ({ id: c.id, label: `${elementKinds[c.kind].singular} · ${c.text}` }))}
      grokEnabled={grokEnabled()}
    />
  );
}
