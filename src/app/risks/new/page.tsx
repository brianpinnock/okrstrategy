import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RiskForm } from "@/components/risk-forms";
import { dateCode } from "@/lib/kpi";
import { riskObjectiveOptions } from "@/lib/risk-data";
import { requireCurrent } from "@/lib/session";
import { memberOptions } from "@/lib/workspace-data";

export const metadata: Metadata = { title: "Add a risk" };

export default function NewRiskPage({ searchParams }: PageProps<"/risks/new">) {
  return (
    <div className="grid max-w-2xl gap-6">
      <Link href="/risks" className="text-sm text-muted-foreground hover:underline">
        ← Risks
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Add a risk</h1>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <NewRisk searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewRisk({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const [objectives, members] = await Promise.all([riskObjectiveOptions(user), memberOptions(user.workspaceId)]);
  const objectiveId = typeof params.objective === "string" && objectives.some((o) => o.id === params.objective) ? params.objective : "";
  return (
    <RiskForm
      objectives={objectives}
      members={members}
      today={dateCode()}
      initial={{ objectiveId, ownerId: user.userId }}
    />
  );
}
