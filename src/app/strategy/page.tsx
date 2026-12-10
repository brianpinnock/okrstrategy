import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Star, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ProgressBar } from "@/components/progress-bar";
import { buildCascade } from "@/lib/cascade";
import { getIdentity, listCascadeGoals } from "@/lib/okr";
import { objectiveProgress } from "@/lib/progress";
import { requireUser } from "@/lib/session";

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
        <Link href="/strategy/edit" className={buttonVariants({ variant: "outline" })}>
          Edit purpose and goal
        </Link>
      </div>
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

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

async function Cascade() {
  const user = await requireUser();
  const [{ identity, values }, goals] = await Promise.all([
    getIdentity(user.id),
    listCascadeGoals(user.id),
  ]);
  const { cascade, unlinked } = buildCascade(goals);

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

      <Tier label="Annual goals and quarterly objectives">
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
                          <Badge variant="secondary">{c.period}</Badge>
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
