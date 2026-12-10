import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ObjectiveForm } from "@/components/objective-form";
import { grokEnabled } from "@/lib/grok";
import { currentPeriod } from "@/lib/progress";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Add candidate" };

export default function NewObjectivePage() {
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
          <SignedInForm />
        </Suspense>
      </CardContent>
    </Card>
  );
}

async function SignedInForm() {
  await requireUser();
  return <ObjectiveForm defaultPeriod={currentPeriod()} grokEnabled={grokEnabled()} />;
}
