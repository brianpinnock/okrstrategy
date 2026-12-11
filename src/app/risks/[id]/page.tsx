import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { RiskLevelBadge, RiskStatusBadge } from "@/components/risk";
import { RiskForm } from "@/components/risk-forms";
import { deleteRiskAction, setRiskStatusAction } from "@/app/risks/actions";
import { dateCode } from "@/lib/kpi";
import { getRisk, riskObjectiveOptions } from "@/lib/risk-data";
import { requireCurrent } from "@/lib/session";
import { memberOptions } from "@/lib/workspace-data";

export const metadata: Metadata = { title: "Risk" };

export default function RiskPage({ params }: PageProps<"/risks/[id]">) {
  return (
    <div className="grid max-w-2xl gap-6">
      <Link href="/risks" className="text-sm text-muted-foreground hover:underline">
        ← Risks
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">Loading risk…</p>}>
        <RiskDetail params={params} />
      </Suspense>
    </div>
  );
}

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

function StatusButton({ riskId, objectiveId, status, label }: { riskId: string; objectiveId: string | null; status: string; label: string }) {
  return (
    <form action={setRiskStatusAction}>
      <input type="hidden" name="riskId" value={riskId} />
      <input type="hidden" name="objectiveId" value={objectiveId ?? ""} />
      <input type="hidden" name="status" value={status} />
      <Button type="submit" variant="outline" size="sm">
        {label}
      </Button>
    </form>
  );
}

async function RiskDetail({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireCurrent()]);
  const risk = await getRisk(user, id);
  if (!risk) notFound();
  const [objectives, members] = await Promise.all([riskObjectiveOptions(user), memberOptions(user.workspaceId)]);
  // Keep a closed objective selectable if the risk is already on it.
  const options =
    risk.objective && !objectives.some((o) => o.id === risk.objective!.id) ? [risk.objective, ...objectives] : objectives;

  return (
    <>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <RiskLevelBadge risk={risk} />
          <RiskStatusBadge status={risk.status} />
          {risk.closedAt && <span className="text-xs text-muted-foreground">since {longDate.format(risk.closedAt)}</span>}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{risk.title}</h1>
        <p className="text-sm text-muted-foreground">
          {risk.objective ? (
            <>
              Threatens{" "}
              <Link href={`/objectives/${risk.objective.id}`} className="underline">
                {risk.objective.title}
              </Link>{" "}
              ({risk.objective.period})
            </>
          ) : (
            "Threatens the strategy as a whole"
          )}
          {risk.premortemId && (
            <>
              {" · "}
              <Link href={`/premortems/${risk.premortemId}`} className="underline">
                from a pre-mortem
              </Link>
            </>
          )}
        </p>
      </div>
      <RiskForm
        riskId={risk.id}
        objectives={options}
        members={members}
        today={dateCode()}
        initial={{
          title: risk.title,
          detail: risk.detail ?? "",
          objectiveId: risk.objectiveId ?? "",
          ownerId: risk.ownerId ?? "",
          likelihood: risk.likelihood ? String(risk.likelihood) : "",
          impact: risk.impact ? String(risk.impact) : "",
          response: risk.response ?? "",
          mitigation: risk.mitigation ?? "",
          reviewOn: risk.reviewOn ?? "",
        }}
      />
      <div className="flex flex-wrap items-center gap-2 border-t pt-6">
        {risk.status === "open" ? (
          <>
            <StatusButton riskId={risk.id} objectiveId={risk.objectiveId} status="closed" label="Close: no longer a risk" />
            <StatusButton riskId={risk.id} objectiveId={risk.objectiveId} status="happened" label="Mark as happened" />
          </>
        ) : (
          <StatusButton riskId={risk.id} objectiveId={risk.objectiveId} status="open" label="Reopen" />
        )}
        <form action={deleteRiskAction} className="ml-auto">
          <input type="hidden" name="riskId" value={risk.id} />
          <Button type="submit" variant="destructive" size="sm">
            Delete
          </Button>
        </form>
      </div>
    </>
  );
}
