import "server-only";
import { currentYear } from "@/lib/cascade";
import { targetMix } from "@/lib/horizon";
import { dateCode } from "@/lib/kpi";
import { getStrategy, listObjectives } from "@/lib/okr";
import { currentPeriod } from "@/lib/progress";
import { listRisks, premortemObjectiveIds } from "@/lib/risk-data";
import type { Scope } from "@/lib/scope";
import type { CheckInput } from "@/lib/strategy-check";

/** Everything the strategy check looks at, for the current year and quarter. */
export async function loadCheckInput(s: Scope): Promise<CheckInput> {
  const [{ strategy, elements }, active, parked, risks] = await Promise.all([
    getStrategy(s),
    listObjectives(s, "active"),
    listObjectives(s, "parked"),
    listRisks(s, "all"),
  ]);
  return {
    year: currentYear(),
    quarter: currentPeriod(),
    today: dateCode(),
    strategy,
    elements,
    goals: active.map((g) => ({
      id: g.id,
      title: g.title,
      level: g.level,
      period: g.period,
      choiceId: g.choiceId,
      parentId: g.parentId,
      keyResultCount: g.keyResults.length,
      team: g.team,
      horizon: g.horizon,
    })),
    horizonTarget: targetMix(strategy),
    notDoing: parked.map((p) => ({ period: p.period })),
    risks,
    premortemObjectiveIds: await premortemObjectiveIds(
      s,
      active.map((g) => g.id),
    ),
  };
}
