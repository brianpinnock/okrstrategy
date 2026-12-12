import { Star } from "lucide-react";
import { KindBadge } from "@/components/confidence";
import { ProgressBar } from "@/components/progress-bar";
import { horizonInfo } from "@/lib/horizon";
import { formatKpiValue } from "@/lib/kpi";
import { objectiveProgress } from "@/lib/progress";
import { bandLabel, gradeBand } from "@/lib/review";
import { elementKinds } from "@/lib/strategy";
import { type Snapshot, type SnapshotObjective, elementKindOrder, mixText } from "@/lib/strategy-history";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 rounded-xl border bg-background p-4 sm:p-5">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

function Text({ label, text }: { label: string; text: string | null }) {
  if (!text) return null;
  return (
    <div className="grid gap-0.5">
      <span className="text-sm font-medium">{label}</span>
      <p className="whitespace-pre-line break-words text-sm">{text}</p>
    </div>
  );
}

const statusText: Record<SnapshotObjective["status"], string> = {
  candidate: "Candidate",
  active: "Active",
  parked: "Not doing",
  closed: "Closed",
};

function Goal({ goal }: { goal: SnapshotObjective }) {
  const progress = objectiveProgress(goal.keyResults);
  return (
    <li className="grid gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        {goal.isTopPriority && (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Star className="size-3" aria-hidden />
            Top priority
          </span>
        )}
        <span className="min-w-0 break-words font-medium">{goal.title}</span>
        <KindBadge kind={goal.kind} />
      </div>
      <p className="text-xs text-muted-foreground">
        {[
          goal.period,
          goal.owner && `Owner: ${goal.owner}`,
          goal.team ?? "Whole workspace",
          goal.horizon ? `Horizon: ${horizonInfo[goal.horizon].label}` : null,
          goal.status === "closed" && goal.finalScore !== null
            ? `Closed with ${goal.finalScore.toFixed(1)} (${bandLabel[gradeBand(goal.finalScore)]})`
            : statusText[goal.status],
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {goal.keyResults.length > 0 && (
        <>
          <ProgressBar value={progress} label={`Progress on ${goal.title} when saved`} />
          <ul className="grid gap-1 text-sm">
            {goal.keyResults.map((k) => (
              <li key={k.id} className="flex flex-wrap justify-between gap-x-3">
                <span className="min-w-0 break-words">{k.title}</span>
                <span className="text-muted-foreground tabular-nums">
                  {formatKpiValue(k.currentValue, k.unit)} of {formatKpiValue(k.targetValue, k.unit)}
                  <span className="sr-only">, starting from {formatKpiValue(k.startValue, k.unit)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {goal.reviewWhatHappened && <p className="text-sm">What happened: {goal.reviewWhatHappened}</p>}
    </li>
  );
}

/** A saved version of the strategy, read-only. */
export function SnapshotView({ snapshot }: { snapshot: Snapshot }) {
  const { identity, strategy } = snapshot;
  const kinds = elementKindOrder;
  const annual = snapshot.objectives.filter((o) => o.level === "annual");
  const quarterly = snapshot.objectives.filter((o) => o.level === "quarterly");
  const hasCore = Object.values(strategy).some(Boolean) || snapshot.elements.length > 0;

  return (
    <div className="grid gap-4">
      <Section title="Why we exist">
        {identity.purpose || identity.longTermGoal || snapshot.values.length > 0 ? (
          <>
            <Text label="Purpose" text={identity.purpose} />
            <Text
              label={identity.longTermYear ? `Long-term goal, by ${identity.longTermYear}` : "Long-term goal"}
              text={identity.longTermGoal}
            />
            <Text label="What success looks like" text={identity.vividDescription} />
            {snapshot.values.length > 0 && (
              <div className="grid gap-1">
                <span className="text-sm font-medium">Values</span>
                <ul className="grid gap-1 text-sm">
                  {snapshot.values.map((v) => (
                    <li key={v.name} className="break-words">
                      <span className="font-medium">{v.name}</span>
                      {v.behaviours && <span className="text-muted-foreground"> — {v.behaviours}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Not written yet when this version was saved.</p>
        )}
      </Section>

      <Section title="Strategy">
        {hasCore ? (
          <>
            <Text label="Diagnosis" text={strategy.diagnosis} />
            <Text label="Crux" text={strategy.crux} />
            <Text label="Guiding policy" text={strategy.guidingPolicy} />
            <Text label="Winning aspiration" text={strategy.aspiration} />
            <Text label="Economic engine" text={strategy.economicEngine && `Profit per ${strategy.economicEngine.replace(/^profit per /i, "")}`} />
            <Text label="Why that engine" text={strategy.economicEngineWhy} />
            {kinds.map((kind) => {
              const items = snapshot.elements.filter((e) => e.kind === kind);
              if (items.length === 0) return null;
              return (
                <div key={kind} className="grid gap-1">
                  <span className="text-sm font-medium">{elementKinds[kind].label}</span>
                  <ul className="grid list-disc gap-0.5 pl-5 text-sm">
                    {items.map((e) => (
                      <li key={e.id} className="break-words">
                        {e.text}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            <Text label="Horizon target" text={mixText(snapshot.horizonTarget)} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Not written yet when this version was saved.</p>
        )}
      </Section>

      <Section title={`Goals${snapshot.periods.length ? ` for ${snapshot.periods.join(" and ")}` : ""}`}>
        {snapshot.objectives.length === 0 && <p className="text-sm text-muted-foreground">No goals in these periods.</p>}
        {annual.length > 0 && (
          <div className="grid gap-2">
            <h3 className="text-sm font-medium">Annual goals</h3>
            <ul className="grid gap-2">
              {annual.map((g) => (
                <Goal key={g.id} goal={g} />
              ))}
            </ul>
          </div>
        )}
        {quarterly.length > 0 && (
          <div className="grid gap-2">
            <h3 className="text-sm font-medium">Objectives</h3>
            <ul className="grid gap-2">
              {quarterly.map((g) => (
                <Goal key={g.id} goal={g} />
              ))}
            </ul>
          </div>
        )}
      </Section>

      {snapshot.notDoing.length > 0 && (
        <Section title="Not doing">
          <ul className="grid gap-1 text-sm">
            {snapshot.notDoing.map((n) => (
              <li key={n.id} className="break-words">
                <span className="font-medium">{n.title}</span>
                {n.reason && <span className="text-muted-foreground"> — {n.reason}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
