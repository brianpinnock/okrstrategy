import "server-only";
import { currentYear } from "@/lib/cascade";
import { isDefaultMix, targetMix } from "@/lib/horizon";
import { getStrategy, listObjectives } from "@/lib/okr";
import { currentPeriod, objectiveProgress } from "@/lib/progress";
import type { Scope } from "@/lib/scope";

/** This year's active annual goals and this quarter's active objectives, with their horizons and the target mix. */
export async function loadHorizonBalance(s: Scope) {
  const [{ strategy }, active] = await Promise.all([getStrategy(s), listObjectives(s, "active")]);
  const year = currentYear();
  const quarter = currentPeriod();
  const target = targetMix(strategy);
  const quarterly = active.filter((g) => g.level === "quarterly" && g.period === quarter);
  // An annual goal with no key results of its own is measured by this quarter's objectives under it.
  const progressOf = (g: (typeof active)[number]) => {
    if (g.keyResults.length > 0 || g.level !== "annual") return objectiveProgress(g.keyResults);
    const children = quarterly.filter((c) => c.parentId === g.id);
    if (children.length === 0) return 0;
    return children.reduce((n, c) => n + objectiveProgress(c.keyResults), 0) / children.length;
  };
  const row = (g: (typeof active)[number]) => ({
    id: g.id,
    title: g.title,
    horizon: g.horizon,
    progress: progressOf(g),
    team: g.team?.name ?? null,
  });
  return {
    year,
    quarter,
    target,
    isDefault: isDefaultMix(target),
    annual: active.filter((g) => g.level === "annual" && g.period === year).map(row),
    quarterly: quarterly.map(row),
  };
}
