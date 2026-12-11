import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { DecisionStatusBadge, ReversibilityBadge } from "@/components/decision";
import { type Quadrant, decisionCode, quadrantLabel, reviewDue, reviewGrid } from "@/lib/decision";
import { listDecisions } from "@/lib/decision-data";
import { dateCode, parseDateCode } from "@/lib/kpi";
import { requireCurrent } from "@/lib/session";

export const metadata: Metadata = { title: "Decisions" };

const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function DecisionsPage({ searchParams }: PageProps<"/decisions">) {
  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Decisions</h1>
          <p className="max-w-prose text-sm text-muted-foreground">
            A numbered record of the decisions that matter: the context, the options, what was chosen and what you
            expect. Records are locked once decided; to change course, replace one with a new decision. Look back
            on each one later and judge the call apart from how it turned out.
          </p>
        </div>
        <Link href="/decisions/new" className={buttonVariants()}>
          Record a decision
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading decisions…</p>}>
        <DecisionList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Filter = "all" | "proposed" | "review";

async function DecisionList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const filter: Filter = params.show === "proposed" || params.show === "review" ? params.show : "all";
  const all = await listDecisions(user);
  const today = dateCode();
  const proposed = all.filter((d) => d.status === "proposed");
  const due = all.filter((d) => reviewDue(d, today));
  const rows = filter === "proposed" ? proposed : filter === "review" ? due : all;
  const grid = reviewGrid(all);
  const reviewed = Object.values(grid).reduce((a, b) => a + b, 0);

  const tab = (key: Filter, label: string, n: number) => (
    <Link
      href={key === "all" ? "/decisions" : `/decisions?show=${key}`}
      aria-current={filter === key ? "page" : undefined}
      className={filter === key ? "font-medium" : "underline"}
    >
      {label} ({n})
    </Link>
  );

  return (
    <>
      {reviewed > 0 && (
        <section className="grid gap-2">
          <h2 className="font-medium">
            Looking back <span className="font-normal text-muted-foreground">{reviewed} reviewed</span>
          </h2>
          <div className="grid max-w-xl grid-cols-2 gap-2 text-sm">
            {(["earned", "unlucky", "lucky", "learn"] as Quadrant[]).map((q) => (
              <div key={q} className="grid gap-0.5 rounded-lg border bg-background p-3">
                <span className="text-lg font-semibold tabular-nums">{grid[q]}</span>
                <span className="font-medium">{quadrantLabel[q].label}</span>
                <span className="text-xs text-muted-foreground">{quadrantLabel[q].hint}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <nav aria-label="Which decisions" className="flex flex-wrap gap-4 text-sm">
        {tab("all", "All", all.length)}
        {tab("proposed", "Proposed", proposed.length)}
        {tab("review", "Due for a look back", due.length)}
      </nav>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {filter === "all"
            ? "No decisions recorded yet. Start with one that would be costly to get wrong."
            : filter === "proposed"
              ? "Nothing waiting to be decided."
              : "No decisions are due for a look back."}
        </p>
      ) : (
        <ul className="grid gap-2">
          {rows.map((d) => (
            <li key={d.id}>
              <Link
                href={`/decisions/${d.id}`}
                className="grid gap-1 rounded-xl border bg-background px-4 py-3 text-sm transition-colors hover:border-foreground/30"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">{decisionCode(d.number)}</span>
                  <span className="font-medium">{d.title}</span>
                </span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                  <DecisionStatusBadge status={d.status} />
                  <ReversibilityBadge value={d.reversibility} />
                  {d.decidedAt && <span>{shortDate.format(d.decidedAt)}</span>}
                  {d.decider && <span>{d.decider.name}</span>}
                  {d.objective && <span>{d.objective.title}</span>}
                  {reviewDue(d, today) && (
                    <span className="text-amber-700 dark:text-amber-400">
                      Due for a look back since {shortDate.format(parseDateCode(d.reviewOn!))}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground/80">
        The record format follows Michael Nygard&rsquo;s decision records (2011); easy and hard-to-reverse decisions
        follow Amazon&rsquo;s 2016 shareholder letter; judging the call apart from the result follows the decision
        journal (see Annie Duke, <i>Thinking in Bets</i>, 2018).
      </p>
    </>
  );
}
