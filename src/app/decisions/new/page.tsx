import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DecisionForm } from "@/components/decision-forms";
import { decisionCode } from "@/lib/decision";
import { getDecision } from "@/lib/decision-data";
import { dateCode } from "@/lib/kpi";
import { riskObjectiveOptions } from "@/lib/risk-data";
import { requireCurrent } from "@/lib/session";
import { memberOptions } from "@/lib/workspace-data";

export const metadata: Metadata = { title: "Record a decision" };

export default function NewDecisionPage({ searchParams }: PageProps<"/decisions/new">) {
  return (
    <div className="grid max-w-3xl gap-6">
      <Link href="/decisions" className="text-sm text-muted-foreground hover:underline">
        ← Decisions
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <NewDecision searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewDecision({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const [objectives, members] = await Promise.all([riskObjectiveOptions(user), memberOptions(user.workspaceId)]);
  const old =
    typeof params.supersedes === "string" ? await getDecision(user, params.supersedes) : null;
  const replacing = old && old.status === "decided" ? old : null;
  const objectiveParam = typeof params.objective === "string" ? params.objective : replacing?.objectiveId ?? "";
  const objectiveId = objectives.some((o) => o.id === objectiveParam) ? objectiveParam : "";

  return (
    <>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {replacing ? `Replace ${decisionCode(replacing.number)}` : "Record a decision"}
        </h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          {replacing ? (
            <>
              This new decision will replace &ldquo;{replacing.title}&rdquo; once it is decided. The old record stays
              as it was, marked as replaced.
            </>
          ) : (
            "Save it as a proposal first. You can edit a proposal, ask Grok to challenge it, then mark it as decided."
          )}
        </p>
      </div>
      <DecisionForm
        supersedesId={replacing?.id}
        objectives={objectives}
        members={members}
        today={dateCode()}
        initial={{
          objectiveId,
          deciderId: user.userId,
          reversibility: replacing?.reversibility ?? "two_way",
          context: replacing
            ? `Replaces ${decisionCode(replacing.number)}, "${replacing.title}". What has changed since:\n`
            : "",
        }}
      />
    </>
  );
}
