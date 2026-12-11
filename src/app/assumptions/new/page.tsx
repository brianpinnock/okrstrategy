import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AssumptionForm, SuggestAssumptions } from "@/components/assumption-forms";
import { assumptionFormOptions } from "@/lib/assumption-data";
import { grokEnabled } from "@/lib/grok";
import { dateCode } from "@/lib/kpi";
import { requireCurrent } from "@/lib/session";

export const metadata: Metadata = { title: "Add an assumption" };

export default function NewAssumptionPage({ searchParams }: PageProps<"/assumptions/new">) {
  return (
    <div className="grid max-w-2xl gap-6">
      <Link href="/assumptions" className="text-sm text-muted-foreground hover:underline">
        ← Assumptions
      </Link>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Add an assumption</h1>
        <p className="text-sm text-muted-foreground">
          Pick one strategic choice and ask: what would have to be true for this to be a good choice? Write the ones you
          are least sure of first.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <NewAssumption searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewAssumption({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const options = await assumptionFormOptions(user);
  const element = typeof params.element === "string" ? params.element : "";
  const objective = typeof params.objective === "string" ? params.objective : "";
  const link = options.elements.some((g) => g.items.some((e) => e.id === element))
    ? `e:${element}`
    : options.objectives.some((o) => o.id === objective)
      ? `o:${objective}`
      : "";
  return (
    <>
      <AssumptionForm {...options} today={dateCode()} initial={{ link, ownerId: user.userId }} />
      {grokEnabled() && (
        <section className="grid gap-2 border-t pt-6">
          <h2 className="text-lg font-medium">Or start from Grok&rsquo;s list</h2>
          <p className="text-sm text-muted-foreground">
            Grok reads your strategy and suggests up to six things that would have to be true. Add the ones that fit,
            one at a time.
          </p>
          <SuggestAssumptions />
        </section>
      )}
    </>
  );
}
