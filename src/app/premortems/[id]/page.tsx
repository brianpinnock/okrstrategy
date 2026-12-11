import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { RiskLevelBadge } from "@/components/risk";
import { ScoreRisksForm } from "@/components/risk-forms";
import { getPremortem } from "@/lib/risk-data";
import { sortRisks } from "@/lib/risk";
import { requireCurrent } from "@/lib/session";
import { memberOptions } from "@/lib/workspace-data";

export const metadata: Metadata = { title: "Pre-mortem" };

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function PremortemResultPage({ params }: PageProps<"/premortems/[id]">) {
  return (
    <div className="grid max-w-2xl gap-6">
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Premortem params={params} />
      </Suspense>
    </div>
  );
}

async function Premortem({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireCurrent()]);
  const pm = await getPremortem(user, id);
  if (!pm) notFound();
  const members = await memberOptions(user.workspaceId);
  const ranked = sortRisks(pm.risks);
  const scored = pm.risks.filter((r) => r.likelihood && r.impact).length;

  return (
    <>
      <Link href={`/objectives/${pm.objective.id}`} className="text-sm text-muted-foreground hover:underline">
        ← {pm.objective.title}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Pre-mortem: {pm.objective.title}</h1>
        <p className="text-sm text-muted-foreground">
          {longDate.format(pm.createdAt)}
          {pm.createdBy && ` · run by ${pm.createdBy.name}`}
          {pm.participants && ` · with ${pm.participants}`}
        </p>
      </div>

      {pm.risks.length === 0 ? (
        <p className="text-sm text-muted-foreground">The risks from this pre-mortem have all been deleted.</p>
      ) : (
        <section className="grid gap-3">
          <h2 className="font-medium">
            Score the reasons{" "}
            <span className="font-normal text-muted-foreground">
              {scored} of {pm.risks.length} scored
            </span>
          </h2>
          <ScoreRisksForm premortemId={pm.id} risks={pm.risks} members={members} changes={pm.changes} />
        </section>
      )}

      {scored > 0 && (
        <section className="grid gap-2">
          <h2 className="font-medium">Ranked</h2>
          <ol className="grid gap-1.5 text-sm">
            {ranked.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2">
                <RiskLevelBadge risk={r} />
                <Link href={`/risks/${r.id}`} className="underline">
                  {r.title}
                </Link>
                {r.owner && <span className="text-muted-foreground">· {r.owner.name}</span>}
              </li>
            ))}
          </ol>
          <p className="text-sm text-muted-foreground">
            Open a risk to add a plan and a date to look at it again.
          </p>
        </section>
      )}

      <div className="flex flex-wrap gap-2 border-t pt-6">
        <Link href={`/objectives/${pm.objective.id}`} className={buttonVariants({ variant: "outline" })}>
          Back to the objective
        </Link>
        <Link href="/risks" className={buttonVariants({ variant: "outline" })}>
          All risks
        </Link>
      </div>
    </>
  );
}
