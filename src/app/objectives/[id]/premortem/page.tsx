import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PremortemForm } from "@/components/risk-forms";
import { grokEnabled } from "@/lib/grok";
import { getObjective } from "@/lib/okr";
import { requireCurrent } from "@/lib/session";

export const metadata: Metadata = { title: "Pre-mortem" };

export default function PremortemPage({ params }: PageProps<"/objectives/[id]/premortem">) {
  return (
    <div className="grid max-w-2xl gap-6">
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <NewPremortem params={params} />
      </Suspense>
    </div>
  );
}

async function NewPremortem({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireCurrent()]);
  const objective = await getObjective(user, id);
  if (!objective) notFound();

  return (
    <>
      <Link href={`/objectives/${objective.id}`} className="text-sm text-muted-foreground hover:underline">
        ← {objective.title}
      </Link>
      <div className="grid gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Pre-mortem</h1>
        <p className="text-lg">
          It is the end of {objective.period}. <span className="font-medium">&ldquo;{objective.title}&rdquo;</span> has failed, clearly and
          badly. What went wrong?
        </p>
        <p className="max-w-prose text-sm text-muted-foreground">
          Picturing the failure as certain makes it easier to name doubts that would otherwise go unsaid. Each reason
          becomes a risk on this objective, which you can then score, give an owner and plan for.
        </p>
      </div>
      {objective.keyResults.length > 0 && (
        <ul className="grid gap-0.5 rounded-lg border bg-muted/40 p-3 text-sm">
          <li className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Key results</li>
          {objective.keyResults.map((kr) => (
            <li key={kr.id}>{kr.title}</li>
          ))}
        </ul>
      )}
      <PremortemForm objectiveId={objective.id} period={objective.period} grokEnabled={grokEnabled()} />
      <p className="text-xs text-muted-foreground/80">
        After Gary Klein, &ldquo;Performing a Project Premortem&rdquo; (<i>Harvard Business Review</i>, 2007).
      </p>
    </>
  );
}
