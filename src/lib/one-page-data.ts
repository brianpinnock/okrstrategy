import "server-only";
import { currentYear } from "@/lib/cascade";
import { targetMix } from "@/lib/horizon";
import { listKpis } from "@/lib/kpi-data";
import { summarise } from "@/lib/kpi-view";
import { getIdentity, getStrategy, listObjectives } from "@/lib/okr";
import { type OnePage, buildOnePage } from "@/lib/one-page";
import { currentPeriod } from "@/lib/progress";
import type { Scope } from "@/lib/scope";

/** Everything on the one-page strategy for the current year and quarter. */
export async function loadOnePage(s: Scope & { workspaceName: string }): Promise<OnePage> {
  const [{ identity, values }, { strategy, elements }, active, parked, kpis] = await Promise.all([
    getIdentity(s),
    getStrategy(s),
    listObjectives(s, "active"),
    listObjectives(s, "parked"),
    listKpis(s),
  ]);
  return buildOnePage({
    workspaceName: s.workspaceName,
    year: currentYear(),
    quarter: currentPeriod(),
    identity,
    values,
    strategy,
    elements,
    goals: [...active, ...parked],
    kpis: kpis.map((k) => ({ ...k, summary: summarise(k) })),
    horizonTarget: targetMix(strategy),
  });
}
