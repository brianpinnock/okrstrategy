import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowRightLeft } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DecisionStatusBadge, ReversibilityBadge } from "@/components/decision";
import { ChallengeButton, DecideButton, DecisionForm, ReviewDateForm, ReviewForm } from "@/components/decision-forms";
import { deleteDecisionAction, withdrawAction } from "@/app/decisions/actions";
import { decisionCode, gradeLabel, parseOptions, quadrant, quadrantLabel, reviewDue } from "@/lib/decision";
import { getDecision } from "@/lib/decision-data";
import { grokEnabled } from "@/lib/grok";
import { dateCode, parseDateCode } from "@/lib/kpi";
import { riskObjectiveOptions } from "@/lib/risk-data";
import { requireCurrent } from "@/lib/session";
import { memberOptions } from "@/lib/workspace-data";

export const metadata: Metadata = { title: "Decision" };

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function DecisionPage({ params }: PageProps<"/decisions/[id]">) {
  return (
    <div className="grid max-w-3xl gap-6">
      <Link href="/decisions" className="text-sm text-muted-foreground hover:underline">
        ← Decisions
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">Loading decision…</p>}>
        <Decision params={params} />
      </Suspense>
    </div>
  );
}

function Part({ label, text }: { label: string; text: string | null }) {
  return (
    <section className="grid gap-1">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</h2>
      {text?.trim() ? <p className="whitespace-pre-line">{text}</p> : <p className="text-sm text-muted-foreground">Not written</p>}
    </section>
  );
}

async function Decision({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireCurrent()]);
  const d = await getDecision(user, id);
  if (!d) notFound();
  const today = dateCode();
  const proposed = d.status === "proposed";
  const options = parseOptions(d.options);
  const q = quadrant(d.reviewQuality, d.reviewOutcome);

  return (
    <>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-muted-foreground">{decisionCode(d.number)}</span>
          <DecisionStatusBadge status={d.status} />
          <ReversibilityBadge value={d.reversibility} />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{d.title}</h1>
        <p className="text-sm text-muted-foreground">
          {d.decidedAt
            ? `Decided ${longDate.format(d.decidedAt)}${d.decider ? ` by ${d.decider.name}` : ""}`
            : `Proposed ${longDate.format(d.createdAt)}${d.createdBy ? ` by ${d.createdBy.name}` : ""}${d.decider ? ` · ${d.decider.name} makes the call` : ""}`}
          {d.objective && (
            <>
              {" · "}
              <Link href={`/objectives/${d.objective.id}`} className="underline">
                {d.objective.title}
              </Link>
            </>
          )}
        </p>
        {d.supersedes && (
          <p className="flex items-center gap-1.5 text-sm">
            <ArrowRightLeft className="size-4 text-muted-foreground" aria-hidden />
            {proposed ? "Will replace " : "Replaces "}
            <Link href={`/decisions/${d.supersedes.id}`} className="underline">
              {decisionCode(d.supersedes.number)} {d.supersedes.title}
            </Link>
          </p>
        )}
        {d.replacedBy && (
          <p className="flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/40">
            <ArrowRightLeft className="size-4" aria-hidden />
            {d.status === "superseded" ? "Replaced by " : "A proposal would replace this: "}
            <Link href={`/decisions/${d.replacedBy.id}`} className="underline">
              {decisionCode(d.replacedBy.number)} {d.replacedBy.title}
            </Link>
          </p>
        )}
      </div>

      {proposed ? (
        <>
          <section className="grid gap-4 rounded-xl border bg-background p-5">
            <h2 className="font-medium">Ready to decide?</h2>
            <DecideButton decisionId={d.id} />
            {grokEnabled() && (
              <div className="grid gap-2 border-t pt-4">
                <p className="text-sm text-muted-foreground">
                  Before you decide, Grok can look for options you didn&rsquo;t weigh, assumptions you haven&rsquo;t
                  tested and ways it could go wrong.
                </p>
                <ChallengeButton decisionId={d.id} />
              </div>
            )}
          </section>
          <section className="grid gap-3">
            <h2 className="text-lg font-medium">Edit the proposal</h2>
            <DecisionForm
              decisionId={d.id}
              objectives={await riskObjectiveOptions(user)}
              members={await memberOptions(user.workspaceId)}
              today={today}
              initial={{
                title: d.title,
                context: d.context ?? "",
                options: d.options ?? "",
                choice: d.choice ?? "",
                consequences: d.consequences ?? "",
                expected: d.expected ?? "",
                confidence: d.confidence ? String(d.confidence) : "",
                reversibility: d.reversibility,
                dissent: d.dissent ?? "",
                deciderId: d.deciderId ?? "",
                objectiveId: d.objectiveId ?? "",
                reviewOn: d.reviewOn ?? "",
              }}
            />
          </section>
          <div className="flex flex-wrap gap-2 border-t pt-6">
            <form action={withdrawAction}>
              <input type="hidden" name="decisionId" value={d.id} />
              <Button type="submit" variant="outline" size="sm">
                Withdraw
              </Button>
            </form>
            <form action={deleteDecisionAction}>
              <input type="hidden" name="decisionId" value={d.id} />
              <Button type="submit" variant="destructive" size="sm">
                Delete
              </Button>
            </form>
          </div>
        </>
      ) : (
        <>
          <article className="grid gap-5 rounded-xl border bg-background p-5">
            <Part label="Context" text={d.context} />
            <section className="grid gap-1">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Options weighed</h2>
              {options.length > 0 ? (
                <ul className="list-disc pl-5">
                  {options.map((o, i) => (
                    <li key={i}>{o}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Not written</p>
              )}
            </section>
            <Part label="Decision and why" text={d.choice} />
            <Part label="Consequences" text={d.consequences} />
            <section className="grid gap-1">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Expected result</h2>
              <p className={d.expected ? "" : "text-sm text-muted-foreground"}>
                {d.expected ?? "Not written"}
                {d.confidence && <span className="text-muted-foreground"> · confidence {d.confidence}/10</span>}
              </p>
            </section>
            {d.dissent && <Part label="Disagreement on record" text={d.dissent} />}
          </article>

          {d.status === "withdrawn" ? (
            <div className="flex flex-wrap gap-2">
              <form action={withdrawAction}>
                <input type="hidden" name="decisionId" value={d.id} />
                <input type="hidden" name="reopen" value="1" />
                <Button type="submit" variant="outline" size="sm">
                  Reopen as a proposal
                </Button>
              </form>
              <form action={deleteDecisionAction}>
                <input type="hidden" name="decisionId" value={d.id} />
                <Button type="submit" variant="destructive" size="sm">
                  Delete
                </Button>
              </form>
            </div>
          ) : (
            <section id="review" className="grid gap-4 rounded-xl border bg-background p-5">
              <div className="grid gap-1">
                <h2 className="font-medium">Looking back</h2>
                {reviewDue(d, today) && (
                  <p className="text-sm text-amber-700 dark:text-amber-400">
                    Due since {longDate.format(parseDateCode(d.reviewOn!))}.
                  </p>
                )}
                <p className="text-sm text-muted-foreground">
                  Judge the call and the result separately. A sound decision can turn out badly through bad luck, and
                  a poor one can get lucky.
                </p>
              </div>
              {d.reviewedAt && d.reviewQuality && d.reviewOutcome && (
                <p className="text-sm">
                  Reviewed {longDate.format(d.reviewedAt)}: decision {gradeLabel[d.reviewQuality].toLowerCase()}, result{" "}
                  {gradeLabel[d.reviewOutcome].toLowerCase()}
                  {q && <span className="font-medium"> · {quadrantLabel[q].label}</span>}
                </p>
              )}
              {d.status === "decided" && (
                <>
                  <ReviewForm
                    decisionId={d.id}
                    initial={{ quality: d.reviewQuality, outcome: d.reviewOutcome, notes: d.reviewNotes }}
                  />
                  {!d.reviewedAt && <ReviewDateForm decisionId={d.id} reviewOn={d.reviewOn} />}
                </>
              )}
              {d.status === "superseded" && d.reviewNotes && <p className="whitespace-pre-line text-sm">{d.reviewNotes}</p>}
            </section>
          )}

          {d.status === "decided" && !d.replacedBy && (
            <div className="border-t pt-6">
              <Link href={`/decisions/new?supersedes=${d.id}`} className={buttonVariants({ variant: "outline" })}>
                Replace with a new decision
              </Link>
            </div>
          )}
        </>
      )}
    </>
  );
}
