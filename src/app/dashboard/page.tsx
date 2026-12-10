import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ProgressBar } from "@/components/progress-bar";
import { listObjectives } from "@/lib/okr";
import { objectiveProgress } from "@/lib/progress";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <div className="grid gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Your objectives</h1>
        <Link href="/objectives/new" className={buttonVariants()}>
          New objective
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading objectives…</p>}>
        <ObjectiveList />
      </Suspense>
    </div>
  );
}

async function ObjectiveList() {
  const user = await requireUser();
  const objectives = await listObjectives(user.id);

  if (objectives.length === 0) {
    return (
      <div className="rounded-xl border border-dashed bg-background p-10 text-center">
        <p className="font-medium">No objectives yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Start with one objective for this quarter and two or three key results that prove it.
        </p>
        <Link href="/objectives/new" className={buttonVariants({ className: "mt-4" })}>
          Create your first objective
        </Link>
      </div>
    );
  }

  return (
    <ul className="grid gap-3">
      {objectives.map((o) => (
        <li key={o.id}>
          <Link
            href={`/objectives/${o.id}`}
            className="grid gap-3 rounded-xl border bg-background p-5 transition-colors hover:border-foreground/30"
          >
            <div className="flex items-start justify-between gap-4">
              <span className="font-medium">{o.title}</span>
              <Badge variant="secondary">{o.period}</Badge>
            </div>
            <ProgressBar value={objectiveProgress(o.keyResults)} label={`Progress on ${o.title}`} />
            <span className="text-sm text-muted-foreground">
              {o.keyResults.length} key result{o.keyResults.length === 1 ? "" : "s"}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
