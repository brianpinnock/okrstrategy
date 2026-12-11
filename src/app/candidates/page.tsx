import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { candidateScore, rankCandidates } from "@/lib/focus";
import { listObjectives } from "@/lib/okr";
import { requireCurrent } from "@/lib/session";

export const metadata: Metadata = { title: "Candidates" };

export default function CandidatesPage() {
  return (
    <div className="grid gap-6">
      <div className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Candidates</h1>
          <p className="max-w-prose text-sm text-muted-foreground">
            Every objective starts here. Score each idea for impact, confidence and effort; the best
            score is impact × confidence ÷ effort. Activate only what fits within your limit.
          </p>
        </div>
        <Link href="/objectives/new" className={buttonVariants()}>
          Add candidate
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading candidates…</p>}>
        <CandidateList />
      </Suspense>
    </div>
  );
}

async function CandidateList() {
  const user = await requireCurrent();
  const candidates = rankCandidates(await listObjectives(user, "candidate"));

  if (candidates.length === 0) {
    return (
      <div className="rounded-xl border border-dashed bg-background p-10 text-center">
        <p className="font-medium">No candidates</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Write down the ideas competing for your attention, then score them.
        </p>
      </div>
    );
  }

  return (
    <ol className="grid gap-3">
      {candidates.map((c, i) => (
        <li key={c.id}>
          <Link
            href={`/objectives/${c.id}`}
            className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-4 rounded-xl border bg-background p-5 transition-colors hover:border-foreground/30"
          >
            <span className="text-lg font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
            <span className="grid gap-1">
              <span className="font-medium">{c.title}</span>
              <span className="text-sm text-muted-foreground">
                Impact {c.impact ?? "–"} · Confidence {c.confidence ?? "–"} · Effort {c.effort ?? "–"} ·{" "}
                {c.period}
              </span>
            </span>
            <Badge variant="outline" className="tabular-nums">
              {candidateScore(c) ?? "Unscored"}
            </Badge>
          </Link>
        </li>
      ))}
    </ol>
  );
}
