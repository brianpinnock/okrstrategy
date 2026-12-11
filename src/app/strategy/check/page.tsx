import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import { StrategyReview } from "@/components/risk-forms";
import { grokEnabled } from "@/lib/grok";
import { requireCurrent } from "@/lib/session";
import { type StrategyCheck, checkGroups, checkStrategy, checkSummary, groupOrder } from "@/lib/strategy-check";
import { loadCheckInput } from "@/lib/strategy-check-data";

export const metadata: Metadata = { title: "Strategy check" };

export default function StrategyCheckPage() {
  return (
    <div className="grid gap-8">
      <div className="grid gap-1">
        <Link href="/strategy" className="text-sm text-muted-foreground hover:underline">
          ← Strategy
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Strategy check</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Quick checks for the usual signs of a weak strategy: no clear challenge, goals with no approach behind them,
          buzzwords, too many goals, nothing ruled out, and risks nobody has looked at.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Checking…</p>}>
        <Checks />
      </Suspense>
    </div>
  );
}

const icon = {
  ok: { Icon: CircleCheck, className: "text-emerald-700 dark:text-emerald-400", word: "Passed" },
  problem: { Icon: CircleX, className: "text-red-700 dark:text-red-400", word: "Problem" },
  warning: { Icon: TriangleAlert, className: "text-amber-700 dark:text-amber-400", word: "Worth a look" },
};

const rank = (c: StrategyCheck) => (c.ok ? 2 : c.severity === "problem" ? 0 : 1);

function CheckRow({ check }: { check: StrategyCheck }) {
  const style = check.ok ? icon.ok : icon[check.severity];
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5 gap-y-1 py-2.5">
      <style.Icon className={`mt-0.5 size-4 ${style.className}`} aria-hidden />
      <div className="grid gap-1">
        <p className={check.ok ? "text-sm text-muted-foreground" : "text-sm font-medium"}>
          <span className="sr-only">{style.word}: </span>
          {check.title}
        </p>
        {!check.ok && check.detail && <p className="text-sm text-muted-foreground">{check.detail}</p>}
        {!check.ok && check.items && check.items.length > 0 && (
          <ul className="grid gap-0.5 text-sm">
            {check.items.slice(0, 8).map((item, i) => (
              <li key={i} className="truncate">
                {item.href ? (
                  <Link href={item.href} className="underline">
                    {item.label}
                  </Link>
                ) : (
                  item.label
                )}
              </li>
            ))}
            {check.items.length > 8 && <li className="text-muted-foreground">and {check.items.length - 8} more</li>}
          </ul>
        )}
        {!check.ok && check.fix && (
          <Link href={check.fix.href} className="text-sm underline">
            {check.fix.label}
          </Link>
        )}
      </div>
    </li>
  );
}

async function Checks() {
  const user = await requireCurrent();
  const input = await loadCheckInput(user);
  const checks = checkStrategy(input);
  const summary = checkSummary(checks);

  return (
    <>
      <section aria-label="Summary" className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border bg-background p-5">
        <p className="text-lg font-medium">
          {summary.passed} of {summary.total} checks pass
        </p>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span className="inline-flex items-center gap-1">
            <CircleX className={`size-4 ${icon.problem.className}`} aria-hidden />
            {summary.problems} {summary.problems === 1 ? "problem" : "problems"}
          </span>
          <span className="inline-flex items-center gap-1">
            <TriangleAlert className={`size-4 ${icon.warning.className}`} aria-hidden />
            {summary.warnings} worth a look
          </span>
        </p>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        {groupOrder.map((group) => {
          const inGroup = checks
            .filter((c) => c.group === group)
            // Failures first, problems before warnings.
            .sort((a, b) => rank(a) - rank(b));
          if (inGroup.length === 0) return null;
          const failed = inGroup.filter((c) => !c.ok).length;
          return (
            <section key={group} className="grid content-start gap-1 rounded-xl border bg-background p-5">
              <h2 className="flex items-baseline justify-between gap-3 font-medium">
                {checkGroups[group].title}
                <span className="text-xs font-normal text-muted-foreground">
                  {failed === 0 ? "All clear" : `${failed} to look at`}
                </span>
              </h2>
              <p className="text-sm text-muted-foreground">{checkGroups[group].hint}</p>
              <ul className="divide-y">
                {inGroup.map((c) => (
                  <CheckRow key={c.id} check={c} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {grokEnabled() && (
        <section className="grid gap-2 rounded-xl border bg-background p-5">
          <h2 className="font-medium">A second opinion</h2>
          <p className="max-w-prose text-sm text-muted-foreground">
            The checks above look for what is missing. Grok reads what is written and asks whether it holds together:
            does the policy deal with the diagnosis, do the actions follow the policy, do the choices pull the same way?
          </p>
          <StrategyReview />
        </section>
      )}

      <p className="text-xs text-muted-foreground/80">
        The groups follow Richard Rumelt&rsquo;s signs of bad strategy (<i>Good Strategy/Bad Strategy</i>, 2011), Michael
        Porter&rsquo;s point that strategy means trade-offs (&ldquo;What Is Strategy?&rdquo;, 1996) and Gary Klein&rsquo;s
        pre-mortem (2007).
      </p>
    </>
  );
}
