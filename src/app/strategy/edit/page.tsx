import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IdentityForm } from "@/components/identity-form";
import { getIdentity } from "@/lib/okr";
import { requireCurrent } from "@/lib/session";

export const metadata: Metadata = { title: "Purpose and long-term goal" };

export default function EditStrategyPage() {
  return (
    <div className="grid gap-6">
      <Link href="/strategy" className="text-sm text-muted-foreground hover:underline">
        ← Strategy
      </Link>
      <Card className="mx-auto w-full max-w-3xl">
        <CardHeader>
          <CardTitle>Purpose, values and long-term goal</CardTitle>
          <p className="text-sm text-muted-foreground">
            These change rarely. They sit at the top of the cascade, and every goal below should
            serve them.
          </p>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
            <Form />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}

async function Form() {
  const user = await requireCurrent();
  const { identity, values } = await getIdentity(user);
  return (
    <IdentityForm
      identity={identity}
      values={values.map((v) => ({ name: v.name, behaviours: v.behaviours ?? "" }))}
    />
  );
}
