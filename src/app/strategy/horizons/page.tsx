import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { HorizonBadge, HorizonLegend, MixBar, VerdictLine } from "@/components/horizon";
import { HorizonTargetForm } from "@/components/horizon-target-form";
import { type Mix, horizonInfo, horizonMix, horizons, MIX_TOLERANCE, mixVerdict } from "@/lib/horizon";
import { loadHorizonBalance } from "@/lib/horizon-data";
import { formatPercent } from "@/lib/progress";
import { requireCurrent } from "@/lib/session";

export const metadata: Metadata = { title: "Horizons" };

export default function HorizonsPage() {
  return (
    <div className="grid gap-8">
      <div className="grid gap-1">
        <Link href="/strategy" className="text-sm text-muted-foreground hover:underline">
          ← Strategy
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Horizons</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Is today&apos;s business crowding out the next one? Tag each goal Core, Emerging or Options, then compare
          the mix with what you intend.
        </p>
        <HorizonLegend />
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading horizons…</p>}>
        <Balance />
      </Suspense>
    </div>
  );
}

async function Balance() {
  const user = await requireCurrent();
  const data = await loadHorizonBalance(user);
  return (
    <>
      <GoalSet title={`Annual goals for ${data.year}`} goals={data.annual} target={data.target} annual />
      <GoalSet title={`Objectives for ${data.quarter}`} goals={data.quarterly} target={data.target} />
      <section className="grid gap-3 rounded-xl border bg-background p-5">
        <h2 className="text-lg font-medium">Target mix</h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          {data.isDefault ? "The default is 70/20/10" : "The common default is 70/20/10"}: most effort on today&apos;s
          business, some on the next, a little on bets. It is a rule of thumb, not a law. Set what fits your stage: a
          young company may put far more into Emerging. The strategy check warns when a horizon is more than{" "}
          {MIX_TOLERANCE} points off.
        </p>
        <HorizonTargetForm target={data.target} isDefault={data.isDefault} />
      </section>
      <p className="text-xs text-muted-foreground/80">
        After Baghai, Coley and White, The Alchemy of Growth (1999), read with Steve Blank&apos;s point that the
        horizons describe the kind of innovation as much as how far off it is.
      </p>
    </>
  );
}

type Goal = Awaited<ReturnType<typeof loadHorizonBalance>>["annual"][number];

function GoalSet({ title, goals, target, annual = false }: { title: string; goals: Goal[]; target: Mix; annual?: boolean }) {
  const result = horizonMix(goals);
  const verdict = mixVerdict(result, target);
  const untagged = goals.filter((g) => !g.horizon);
  return (
    <section className="grid gap-4 rounded-xl border bg-background p-5">
      <div className="grid gap-1">
        <h2 className="text-lg font-medium">{title}</h2>
        <VerdictLine verdict={verdict} />
      </div>
      {goals.length > 0 && (
        <>
          <div className="grid gap-3">
            <MixBar label="Target" mix={target} empty="" />
            <MixBar label="Goals, by count" mix={result.byCount} empty="No goal has a horizon yet" />
            <MixBar label="Progress made, by horizon" mix={result.byProgress} empty="No progress on tagged goals yet" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-0 text-sm tabular-nums">
              <caption className="sr-only">
                {title}: goals in each horizon, their share by count and by progress, and the target
              </caption>
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-1 pr-2 font-medium">Horizon</th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">Goals</th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">By count</th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">By progress</th>
                  <th scope="col" className="py-1 pl-2 text-right font-medium">Target</th>
                </tr>
              </thead>
              <tbody>
                {horizons.map((h) => (
                  <tr key={h} className="border-t">
                    <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                      <HorizonBadge horizon={h} />
                    </th>
                    <td className="px-2 py-1.5 text-right">{result.counts[h]}</td>
                    <td className="px-2 py-1.5 text-right">{result.byCount ? `${result.byCount[h]}%` : "–"}</td>
                    <td className="px-2 py-1.5 text-right">{result.byProgress ? `${result.byProgress[h]}%` : "–"}</td>
                    <td className="py-1.5 pl-2 text-right">{target[h]}%</td>
                  </tr>
                ))}
                <tr className="border-t text-muted-foreground">
                  <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                    Untagged
                  </th>
                  <td className="px-2 py-1.5 text-right">{result.untagged}</td>
                  <td colSpan={3} className="py-1.5 pl-2 text-right text-xs">
                    left out of the shares
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            By count treats every goal the same. By progress shows where the progress so far has landed: each goal
            counts as much as its progress.
            {annual && " An annual goal with no key results of its own takes the average of this quarter's objectives under it."}
          </p>
        </>
      )}
      <ul className="grid gap-1.5 text-sm">
        {goals.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <Link href={`/objectives/${g.id}`} className="min-w-0 underline-offset-2 hover:underline">
              {g.title}
              {g.team && <span className="text-muted-foreground"> · {g.team}</span>}
            </Link>
            <span className="flex items-center gap-2">
              <span className="text-xs tabular-nums text-muted-foreground">{formatPercent(g.progress)}</span>
              <HorizonBadge horizon={g.horizon} showUntagged />
            </span>
          </li>
        ))}
        {goals.length === 0 && <li className="text-muted-foreground">None active.</li>}
      </ul>
      {untagged.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Open a goal to tag it. {horizons.map((h) => `${horizonInfo[h].label}: ${horizonInfo[h].hint.toLowerCase()}`).join(". ")}.
        </p>
      )}
    </section>
  );
}
