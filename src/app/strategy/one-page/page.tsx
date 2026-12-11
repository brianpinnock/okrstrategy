import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Download, Star, TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { HorizonText } from "@/components/horizon";
import { KpiStatusBadge } from "@/components/kpi";
import { PrintButton } from "@/components/print-button";
import { NOT_DOING_LIMIT, type OnePage, type OnePageObjective } from "@/lib/one-page";
import { loadOnePage } from "@/lib/one-page-data";
import { formatPercent } from "@/lib/progress";
import { requireCurrent } from "@/lib/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "One-page strategy" };

export default function OnePageStrategy() {
  return (
    // Wider than other pages, so three columns fit on screen; a full sheet when printed.
    <div className="one-page relative left-1/2 grid w-[min(80rem,calc(100vw-2rem))] -translate-x-1/2 gap-4 print:static print:w-full print:translate-x-0 print:gap-2">
      <Suspense fallback={<p className="text-muted-foreground">Loading strategy…</p>}>
        <Sheet />
      </Suspense>
    </div>
  );
}

const printedOn = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

async function Sheet() {
  const user = await requireCurrent();
  const page = await loadOnePage(user);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-0.5">
          <Link href="/strategy" className="text-sm text-muted-foreground hover:underline print:hidden">
            ← Strategy
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight print:text-[14pt]">
            {page.workspaceName} <span className="text-muted-foreground">· strategy on a page</span>
          </h1>
          <p className="text-sm text-muted-foreground print:text-[8pt]">
            {page.year} · {page.quarter} · as of {printedOn.format(new Date())}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <PrintButton />
          <a href="/strategy/one-page/csv" className={buttonVariants({ variant: "outline" })} download>
            <Download data-icon="inline-start" />
            Spreadsheet (CSV)
          </a>
        </div>
      </div>

      {page.empty ? (
        <div className="rounded-xl border border-dashed bg-background p-10 text-center">
          <p className="font-medium">Nothing to show yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            This page fills itself from your purpose, strategy, goals and KPIs.{" "}
            <Link href="/strategy/edit" className="underline">
              Start with your purpose
            </Link>
            .
          </p>
        </div>
      ) : (
        <Body page={page} />
      )}
    </>
  );
}

function Box({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "grid content-start gap-2 rounded-xl border bg-background p-4 print:gap-1 print:rounded-md print:p-2",
        className,
      )}
    >
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground print:text-[7pt]">{title}</h2>
      {children}
    </section>
  );
}

function Missing({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <p className="text-sm text-muted-foreground print:text-[8pt]">
      <span className="print:hidden">
        <Link href={href} className="underline">
          {children}
        </Link>
      </span>
      <span className="hidden print:inline">Not written yet</span>
    </p>
  );
}

/** A thin bar with the percentage beside it; the number carries the meaning. */
function MiniProgress({ value, label }: { value: number; label: string }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5" aria-label={`${label}: ${formatPercent(value)}`}>
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-muted print:w-10 print:border" aria-hidden>
        <span className="block h-full rounded-full bg-foreground" style={{ width: `${Math.round(value * 100)}%` }} />
      </span>
      <span className="w-8 text-right text-xs tabular-nums text-muted-foreground">{formatPercent(value)}</span>
    </span>
  );
}

function ObjectiveLine({ o }: { o: OnePageObjective }) {
  return (
    <li className="grid gap-0.5">
      <div className="flex items-start justify-between gap-2">
        <Link href={`/objectives/${o.id}`} className="min-w-0 text-sm font-medium hover:underline print:text-[8.5pt]">
          {o.isTopPriority && (
            <Star className="mr-1 inline size-3.5 -translate-y-px fill-current text-amber-600" aria-label="Top priority" />
          )}
          {o.title}
        </Link>
        <MiniProgress value={o.progress} label={`Progress on ${o.title}`} />
      </div>
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground print:text-[7pt]">
        <span>{o.owner}</span>
        {o.stretch && <span>Stretch</span>}
        {o.horizon && <HorizonText horizon={o.horizon} />}
        {o.flag && (
          <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400">
            <TriangleAlert className="size-3" aria-hidden />
            {o.flag === "low" ? "Low confidence" : "Confidence falling"}
          </span>
        )}
        {o.serves && <span className="truncate">→ {o.serves}</span>}
      </p>
    </li>
  );
}

function Body({ page }: { page: OnePage }) {
  const { why, strategy } = page;
  const objectiveCount = page.byTeam.reduce((n, g) => n + g.objectives.length, 0);

  return (
    <div className="grid gap-3 print:gap-1.5">
      {/* Why: the parts that change least. */}
      <div className="grid gap-3 md:grid-cols-3 print:grid-cols-3 print:gap-1.5">
        <Box title="Why we exist">
          {why.purpose ? (
            <p className="text-base font-medium print:text-[10pt]">{why.purpose}</p>
          ) : (
            <Missing href="/strategy/edit">Write your purpose</Missing>
          )}
        </Box>
        <Box title={why.longTermYear ? `Where we will be by ${why.longTermYear}` : "Where we are heading"}>
          {why.longTermGoal ? (
            <p className="text-base font-medium print:text-[10pt]">{why.longTermGoal}</p>
          ) : (
            <Missing href="/strategy/edit">Set a long-term goal</Missing>
          )}
          {strategy.aspiration && <p className="text-sm text-muted-foreground">{strategy.aspiration}</p>}
        </Box>
        <Box title="What we stand for">
          {why.values.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5">
              {why.values.map((v) => (
                <li key={v} className="rounded-md border px-2 py-0.5 text-sm print:text-[8pt]">
                  {v}
                </li>
              ))}
            </ul>
          ) : (
            <Missing href="/strategy/edit">Name your values</Missing>
          )}
        </Box>
      </div>

      {/* How: the strategy. */}
      <div className="grid gap-3 md:grid-cols-[2fr_3fr] print:grid-cols-[2fr_3fr] print:gap-1.5">
        <Box title="The challenge and our approach">
          {strategy.challenge || strategy.guidingPolicy ? (
            <dl className="grid gap-2 text-sm print:gap-1 print:text-[8pt]">
              {strategy.challenge && (
                <div>
                  <dt className="font-medium">What we face</dt>
                  <dd className="text-muted-foreground">{strategy.challenge}</dd>
                </div>
              )}
              {strategy.guidingPolicy && (
                <div>
                  <dt className="font-medium">How we will deal with it</dt>
                  <dd className="text-muted-foreground">{strategy.guidingPolicy}</dd>
                </div>
              )}
            </dl>
          ) : (
            <Missing href="/strategy/core">Write the diagnosis and guiding policy</Missing>
          )}
        </Box>
        <Box title="Our choices">
          {strategy.lists.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2 print:gap-1">
              {strategy.lists.map((list) => (
                <div key={list.kind} className="grid content-start gap-0.5">
                  <h3 className="text-sm font-medium print:text-[8pt]">{list.label}</h3>
                  <ul className="list-disc pl-4 text-sm text-muted-foreground print:text-[8pt]">
                    {list.items.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <Missing href="/strategy/core">Make your strategic choices</Missing>
          )}
          {(strategy.economicEngine || strategy.momentum.length > 0) && (
            <div className="grid gap-1 border-t pt-2 text-sm print:pt-1 print:text-[8pt]">
              {strategy.economicEngine && (
                <p>
                  <span className="font-medium">Economic engine:</span>{" "}
                  <span className="text-muted-foreground">{strategy.economicEngine}</span>
                </p>
              )}
              {strategy.momentum.length > 0 && (
                <p>
                  <span className="font-medium">Momentum loop:</span>{" "}
                  <span className="text-muted-foreground">
                    {strategy.momentum.join(" → ")} → back to the start
                  </span>
                </p>
              )}
            </div>
          )}
        </Box>
      </div>

      {/* What: this year, this quarter, and how we will know. */}
      <div className="grid gap-3 lg:grid-cols-3 print:grid-cols-3 print:gap-1.5">
        <Box title={`Goals for ${page.year}`}>
          {page.horizonMix && (
            <p className="text-xs text-muted-foreground print:text-[7pt]">
              <Link href="/strategy/horizons" className="hover:underline">
                Horizons, {page.year} and {page.quarter}
              </Link>
              : {page.horizonMix.line}. {page.horizonMix.verdict}.
            </p>
          )}
          {page.annualGoals.length > 0 ? (
            <ul className="grid gap-2 print:gap-1">
              {page.annualGoals.map((g) => (
                <li key={g.id} className="grid gap-0.5">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/objectives/${g.id}`} className="text-sm font-medium hover:underline print:text-[8.5pt]">
                      {g.title}
                    </Link>
                    <MiniProgress value={g.progress} label={`Progress on ${g.title}`} />
                  </div>
                  <p className="text-xs text-muted-foreground print:text-[7pt]">
                    {g.quarterly === 0
                      ? "No objective this quarter"
                      : g.quarterly === 1
                        ? "1 objective this quarter"
                        : `${g.quarterly} objectives this quarter`}
                    {g.horizon && (
                      <>
                        {" · "}
                        <HorizonText horizon={g.horizon} />
                      </>
                    )}
                    {g.choice && ` · serves: ${g.choice}`}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <Missing href="/objectives/new?level=annual">Set goals for {page.year}</Missing>
          )}
        </Box>

        <Box title={`${page.quarter}: ${objectiveCount === 1 ? "1 objective" : `${objectiveCount} objectives`}`}>
          {page.byTeam.length > 0 ? (
            <div className="grid gap-3 print:gap-1">
              {page.byTeam.map((group) => (
                <div key={group.team ?? "workspace"} className="grid gap-1.5 print:gap-0.5">
                  {(page.byTeam.length > 1 || group.team) && (
                    <h3 className="text-xs font-medium print:text-[7.5pt]">{group.team ?? "Whole workspace"}</h3>
                  )}
                  <ul className="grid gap-2 print:gap-1">
                    {group.objectives.map((o) => (
                      <ObjectiveLine key={o.id} o={o} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <Missing href="/candidates">Activate objectives for {page.quarter}</Missing>
          )}
        </Box>

        <Box title="How we will know">
          {page.kpis.length > 0 ? (
            <table className="w-full text-sm print:text-[8pt]">
              <caption className="sr-only">KPIs with their latest value, target and status</caption>
              <thead className="sr-only">
                <tr>
                  <th scope="col">KPI</th>
                  <th scope="col">Now</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {page.kpis.map((k) => (
                  <tr key={k.id} className="border-b last:border-0">
                    <td className="py-1 pr-2 align-top">
                      <Link href={`/kpis/${k.id}`} className="font-medium hover:underline">
                        {k.name}
                      </Link>
                      {k.isEngine && <span className="block text-xs text-muted-foreground">Economic engine</span>}
                    </td>
                    <td className="py-1 pr-2 text-right align-top whitespace-nowrap tabular-nums">
                      {k.value ?? "—"}
                      {k.target && <span className="block text-xs text-muted-foreground">target {k.target}</span>}
                    </td>
                    <td className="py-1 text-right align-top">
                      <KpiStatusBadge status={k.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Missing href="/kpis/new">Add the KPIs you watch</Missing>
          )}
        </Box>
      </div>

      {page.notDoing.length > 0 && (
        <Box title="What we are not doing">
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3 print:text-[8pt]">
            {page.notDoing.map((n) => (
              <li key={n.id}>
                <span className="font-medium">{n.title}</span>
                {n.reason && <span className="text-muted-foreground"> · {n.reason}</span>}
              </li>
            ))}
          </ul>
          {page.notDoing.length === NOT_DOING_LIMIT && (
            <Link href="/not-doing" className="text-xs text-muted-foreground underline print:hidden">
              See the full list
            </Link>
          )}
        </Box>
      )}
    </div>
  );
}
