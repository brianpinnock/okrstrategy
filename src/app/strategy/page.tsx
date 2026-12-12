import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Star, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ProgressBar } from "@/components/progress-bar";
import { SaveVersionForm } from "@/components/history-forms";
import { openAssumptionCounts } from "@/lib/assumption-data";
import { buildCascade, currentYear } from "@/lib/cascade";
import { HorizonBadge, VerdictLine } from "@/components/horizon";
import { type Horizon, type Mix, horizonMix, mixLine, mixVerdict, targetMix } from "@/lib/horizon";
import { getIdentity, getStrategy, listCascadeGoals } from "@/lib/okr";
import { type ElementKind, elementKinds, strategyGaps } from "@/lib/strategy";
import { currentPeriod, objectiveProgress } from "@/lib/progress";
import { requireCurrent } from "@/lib/session";

export const metadata: Metadata = { title: "Strategy" };

export default function StrategyPage() {
  return (
    <div className="grid gap-8">
      <div className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Strategy</h1>
          <p className="max-w-prose text-sm text-muted-foreground">
            From why you exist to what you do this quarter. Every objective should trace up to an
            annual goal, and every annual goal towards the long-term goal.
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Link href="/strategy/one-page" className={buttonVariants()}>
            One-page view
          </Link>
          <Link href="/strategy/check" className={buttonVariants({ variant: "outline" })}>
            Check the strategy
          </Link>
          <Link href="/strategy/edit" className={buttonVariants({ variant: "outline" })}>
            Edit purpose and goal
          </Link>
          <Link href="/strategy/core" className={buttonVariants({ variant: "outline" })}>
            Edit strategy
          </Link>
          <Link href="/strategy/history" className={buttonVariants({ variant: "outline" })}>
            History
          </Link>
        </div>
      </div>
      <details className="group rounded-xl border bg-background px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">
          Save a version
          <span className="font-normal text-muted-foreground"> — keep a dated copy of the strategy as it stands today</span>
        </summary>
        <div className="mt-3 max-w-xl">
          <SaveVersionForm />
        </div>
      </details>
      <Suspense fallback={<p className="text-muted-foreground">Loading strategy…</p>}>
        <Cascade />
      </Suspense>
    </div>
  );
}

/** A labelled step in the cascade, joined to the next by a line. */
function Tier({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="relative grid gap-3 border-l-2 border-foreground/15 pb-2 pl-6">
      <span className="absolute -left-[7px] top-1 size-3 rounded-full border-2 border-foreground/40 bg-background" />
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</h2>
      {children}
    </section>
  );
}

function Block({ label, text }: { label: string; text: string | null | undefined }) {
  if (!text) return null;
  return (
    <div className="grid gap-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      <p className="whitespace-pre-line">{text}</p>
    </div>
  );
}

function ElementList({
  label,
  items,
  count,
  assumptions,
}: {
  label: string;
  items: { id: string; text: string }[];
  count: (id: string) => number;
  /** Open assumptions behind each choice, shown as a link to them. */
  assumptions?: Map<string, number>;
}) {
  if (items.length === 0) return null;
  return (
    <div className="grid gap-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      <ul className="grid gap-1 text-sm">
        {items.map((item) => {
          const n = count(item.id);
          return (
            <li key={item.id} className="flex items-start justify-between gap-3">
              <span className="min-w-0">{item.text}</span>
              <span className="flex shrink-0 flex-col items-end text-xs">
                <span className={n === 0 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>
                  {n === 0 ? "no goals" : `${n} goal${n === 1 ? "" : "s"}`}
                </span>
                {assumptions && <AssumptionLink elementId={item.id} count={assumptions.get(item.id) ?? 0} />}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The open assumptions behind one choice, or a prompt to write the first. */
function AssumptionLink({ elementId, count }: { elementId: string; count: number }) {
  return count > 0 ? (
    <Link href={`/assumptions?element=${elementId}`} className="text-muted-foreground underline">
      {count} assumption{count === 1 ? "" : "s"}
    </Link>
  ) : (
    <Link href={`/assumptions/new?element=${elementId}`} className="text-muted-foreground underline">
      add assumption
    </Link>
  );
}

/** One line on how this year's goals and this quarter's objectives split across the horizons. */
function HorizonSummary({
  goals,
  target,
}: {
  goals: { level: string; period: string; horizon: Horizon | null; keyResults: { startValue: number; targetValue: number; currentValue: number }[] }[];
  target: Mix;
}) {
  const year = currentYear();
  const quarter = currentPeriod();
  const current = goals
    .filter((g) => (g.level === "annual" && g.period === year) || (g.level === "quarterly" && g.period === quarter))
    .map((g) => ({ horizon: g.horizon, progress: objectiveProgress(g.keyResults) }));
  if (current.length === 0) return null;
  const result = horizonMix(current);
  return (
    <div className="grid gap-1 rounded-lg border bg-background p-3">
      <VerdictLine verdict={mixVerdict(result, target)} />
      <p className="text-sm text-muted-foreground">
        {year} goals and {quarter} objectives: {mixLine(result)} ·{" "}
        <Link href="/strategy/horizons" className="underline">
          See the horizons
        </Link>
      </p>
    </div>
  );
}

function Credit({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-muted-foreground/80">{children}</p>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

async function Cascade() {
  const user = await requireCurrent();
  const [{ identity, values }, goals, { strategy, elements }, assumptionCounts] = await Promise.all([
    getIdentity(user),
    listCascadeGoals(user),
    getStrategy(user),
    openAssumptionCounts(user),
  ]);
  const { cascade, unlinked } = buildCascade(goals);
  const { unservedChoices, goalsWithoutChoice } = strategyGaps(elements, goals);
  const elementText = new Map(elements.map((e) => [e.id, e.text]));
  const goalsServing = (choiceId: string) =>
    goals.filter((g) => g.level === "annual" && g.choiceId === choiceId).length;
  const byKind = (kind: ElementKind) => elements.filter((e) => e.kind === kind);
  const hasStrategy =
    elements.length > 0 ||
    Boolean(strategy?.diagnosis || strategy?.guidingPolicy || strategy?.aspiration || strategy?.economicEngine);

  return (
    <div className="grid gap-2">
      <Tier label="Purpose">
        {identity?.purpose ? (
          <p className="text-lg font-medium">{identity.purpose}</p>
        ) : (
          <Empty>
            Why do you exist, beyond making money? <Link href="/strategy/edit" className="underline">Write your purpose</Link>.
          </Empty>
        )}
        {values.length > 0 && (
          <ul className="grid gap-2 sm:grid-cols-2">
            {values.map((v) => (
              <li key={v.id} className="rounded-lg border bg-background p-3">
                <span className="font-medium">{v.name}</span>
                {v.behaviours && <p className="text-sm text-muted-foreground">{v.behaviours}</p>}
              </li>
            ))}
          </ul>
        )}
      </Tier>

      <Tier label={identity?.longTermYear ? `Long-term goal · ${identity.longTermYear}` : "Long-term goal"}>
        {identity?.longTermGoal ? (
          <>
            <p className="text-lg font-medium">{identity.longTermGoal}</p>
            {identity.vividDescription && (
              <p className="max-w-prose text-sm text-muted-foreground">{identity.vividDescription}</p>
            )}
          </>
        ) : (
          <Empty>
            Where will you be in 10 to 25 years? <Link href="/strategy/edit" className="underline">Set a long-term goal</Link>.
          </Empty>
        )}
      </Tier>

      <Tier label="Strategy">
        {!hasStrategy ? (
          <Empty>
            What is the challenge, and how will you tackle it?{" "}
            <Link href="/strategy/core" className="underline">
              Write your strategy
            </Link>
            .
          </Empty>
        ) : (
          <div className="grid gap-4">
            <div className="grid gap-3 rounded-xl border bg-background p-5">
              <Block label="Diagnosis" text={strategy?.diagnosis} />
              <Block label="The crux" text={strategy?.crux} />
              <Block label="Guiding policy" text={strategy?.guidingPolicy} />
              <ElementList label="Coherent actions" items={byKind("coherent_action")} count={goalsServing} />
              <Credit>After Richard Rumelt, Good Strategy/Bad Strategy (2011) and The Crux (2022)</Credit>
            </div>

            <div className="grid gap-3 rounded-xl border bg-background p-5">
              <Block label="Winning aspiration" text={strategy?.aspiration} />
              <div className="grid gap-3 sm:grid-cols-2">
                {(["where_to_play", "how_to_win", "capability", "management_system"] as const).map((kind) => (
                  <ElementList
                    key={kind}
                    label={elementKinds[kind].label}
                    items={byKind(kind)}
                    count={goalsServing}
                    assumptions={kind === "where_to_play" || kind === "how_to_win" ? assumptionCounts.byElement : undefined}
                  />
                ))}
              </div>
              <p className="text-sm">
                <Link href="/assumptions" className="underline">
                  {assumptionCounts.total === 0
                    ? "What would have to be true?"
                    : `${assumptionCounts.total} open assumption${assumptionCounts.total === 1 ? "" : "s"}`}
                </Link>{" "}
                <span className="text-muted-foreground">
                  {assumptionCounts.total === 0
                    ? "List the assumptions behind these choices, and test the shakiest first."
                    : "behind this strategy"}
                </span>
              </p>
              <Credit>After A.G. Lafley and Roger Martin, Playing to Win (2013)</Credit>
            </div>

            {(strategy?.economicEngine || byKind("momentum_step").length > 0) && (
              <div className="grid gap-3 rounded-xl border bg-background p-5">
                {strategy?.economicEngine && (
                  <div className="grid gap-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Economic engine
                    </span>
                    <p className="text-lg font-medium">Profit per {strategy.economicEngine}</p>
                    {strategy.economicEngineWhy && (
                      <p className="text-sm text-muted-foreground">{strategy.economicEngineWhy}</p>
                    )}
                  </div>
                )}
                {byKind("momentum_step").length > 0 && (
                  <div className="grid gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Momentum loop
                    </span>
                    <ol className="flex flex-wrap items-center gap-2 text-sm">
                      {byKind("momentum_step").map((step, i, all) => (
                        <li key={step.id} className="flex items-center gap-2">
                          <span className="rounded-full border px-3 py-1">{step.text}</span>
                          <span aria-hidden className="text-muted-foreground">
                            {i === all.length - 1 ? "↺" : "→"}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                <Credit>After Jim Collins, Good to Great (2001)</Credit>
              </div>
            )}

            {unservedChoices.length > 0 && (
              <p className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                {unservedChoices.length === 1
                  ? "1 choice has no active annual goal serving it. A choice with nothing behind it is a wish."
                  : `${unservedChoices.length} choices have no active annual goal serving them. A choice with nothing behind it is a wish.`}
              </p>
            )}
          </div>
        )}
      </Tier>

      <Tier label="Annual goals and quarterly objectives">
        <HorizonSummary goals={goals} target={targetMix(strategy)} />
        {cascade.length === 0 && (
          <Empty>No active annual goals yet. Add one, score it and activate it.</Empty>
        )}
        {cascade.map((year) => (
          <div key={year.year} className="grid gap-3">
            <h3 className="font-medium">{year.year}</h3>
            {year.goals.map(({ goal, children }) => (
              <article key={goal.id} className="grid gap-3 rounded-xl border bg-background p-5">
                <Link href={`/objectives/${goal.id}`} className="grid gap-2 hover:underline">
                  <span className="flex items-center gap-2 font-medium">
                    {goal.isTopPriority && (
                      <Star className="size-4 text-amber-500" aria-label="Top priority" />
                    )}
                    {goal.title}
                  </span>
                </Link>
                {goal.horizon && (
                  <span>
                    <HorizonBadge horizon={goal.horizon} />
                  </span>
                )}
                {goal.choiceId && elementText.has(goal.choiceId) ? (
                  <p className="text-sm text-muted-foreground">Serves: {elementText.get(goal.choiceId)}</p>
                ) : (
                  goalsWithoutChoice.some((g) => g.id === goal.id) && (
                    <p className="flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-400">
                      <TriangleAlert className="size-3.5" /> Serves no strategic choice
                    </p>
                  )
                )}
                <ProgressBar value={objectiveProgress(goal.keyResults)} label={`Progress on ${goal.title}`} />
                <ul className="grid gap-2 border-l-2 border-foreground/10 pl-4">
                  {children.map((c) => (
                    <li key={c.id}>
                      <Link
                        href={`/objectives/${c.id}`}
                        className="grid gap-1.5 rounded-lg p-2 transition-colors hover:bg-muted"
                      >
                        <span className="flex items-center justify-between gap-3 text-sm">
                          <span className="flex items-center gap-2">
                            {c.isTopPriority && (
                              <Star className="size-3.5 text-amber-500" aria-label="Top priority" />
                            )}
                            {c.title}
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            <HorizonBadge horizon={c.horizon} />
                            <Badge variant="secondary">{c.period}</Badge>
                          </span>
                        </span>
                        <ProgressBar value={objectiveProgress(c.keyResults)} label={`Progress on ${c.title}`} />
                      </Link>
                    </li>
                  ))}
                  {children.length === 0 && (
                    <li className="text-sm text-muted-foreground">No active quarterly objectives support this yet.</li>
                  )}
                </ul>
                <Link
                  href={`/objectives/new?parent=${goal.id}`}
                  className={buttonVariants({ variant: "ghost", size: "sm", className: "justify-self-start" })}
                >
                  Add a quarterly objective for this goal
                </Link>
              </article>
            ))}
          </div>
        ))}
        <Link
          href="/objectives/new?level=annual"
          className={buttonVariants({ variant: "outline", size: "sm", className: "justify-self-start" })}
        >
          Add an annual goal
        </Link>
      </Tier>

      {unlinked.length > 0 && (
        <section
          role="status"
          className="grid gap-2 rounded-xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-800 dark:bg-amber-950/40"
        >
          <h2 className="flex items-center gap-2 font-medium">
            <TriangleAlert className="size-4 text-amber-600" />
            {unlinked.length === 1
              ? "1 active objective links to nothing above it"
              : `${unlinked.length} active objectives link to nothing above them`}
          </h2>
          <p className="text-sm text-muted-foreground">
            Link each one to an annual goal, or ask whether it belongs on the Not doing list.
          </p>
          <ul className="grid gap-1 text-sm">
            {unlinked.map((o) => (
              <li key={o.id}>
                <Link href={`/objectives/${o.id}`} className="underline">
                  {o.title}
                </Link>{" "}
                <span className="text-muted-foreground">· {o.period}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
