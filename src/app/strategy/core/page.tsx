import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StrategyForm } from "@/components/strategy-form";
import { getStrategy } from "@/lib/okr";
import { requireCurrent } from "@/lib/session";
import { type ElementKind, elementKinds } from "@/lib/strategy";

export const metadata: Metadata = { title: "Edit strategy" };

export default function EditStrategyCorePage() {
  return (
    <div className="grid gap-6">
      <Link href="/strategy" className="text-sm text-muted-foreground hover:underline">
        ← Strategy
      </Link>
      <Card className="mx-auto w-full max-w-3xl">
        <CardHeader>
          <CardTitle>Strategy</CardTitle>
          <p className="text-sm text-muted-foreground">
            A good strategy names the challenge, picks an approach and says no to the rest. Leave
            anything blank that you haven&rsquo;t decided yet.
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
  const { strategy, elements } = await getStrategy(user);
  const lists = Object.fromEntries(
    (Object.keys(elementKinds) as ElementKind[]).map((kind) => [
      kind,
      elements.filter((e) => e.kind === kind).map((e) => ({ id: e.id, text: e.text })),
    ]),
  ) as Record<ElementKind, { id: string; text: string }[]>;
  return <StrategyForm strategy={strategy} lists={lists} />;
}
