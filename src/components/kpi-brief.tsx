import Link from "next/link";
import { CircleCheck, CircleMinus, CircleX, Sparkles, TriangleAlert } from "lucide-react";
import { writeBriefAction } from "@/app/kpis/actions";
import { BriefButton } from "@/components/brief-button";
import { type BriefTone, type KpiBrief, toneLabel, toneRank } from "@/lib/kpi-brief";
import { cn } from "@/lib/utils";

const toneStyle: Record<BriefTone, { icon: typeof CircleCheck; className: string }> = {
  concern: { icon: CircleX, className: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200" },
  watch: { icon: TriangleAlert, className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  good: { icon: CircleCheck, className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
  no_data: { icon: CircleMinus, className: "bg-muted text-muted-foreground" },
};

/** Grok's read on one KPI, with an icon and words, never colour alone. */
export function BriefToneBadge({ tone }: { tone: BriefTone }) {
  const { icon: Icon, className } = toneStyle[tone];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {toneLabel[tone]}
    </span>
  );
}

const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function writtenLine(writtenAt: Date, writtenBy: string | null) {
  return `Written by Grok on ${shortDate.format(writtenAt)}${writtenBy ? ` for ${writtenBy}` : ""}`;
}

const PRIVACY =
  "KPI names, targets, readings, notes and linked objective titles are sent to xAI to write it. Grok can get things wrong; check it against the readings.";

/** The workspace's KPI brief, or an invitation to write one. */
export function KpiBriefPanel({
  stored,
  names,
  stale,
  grokEnabled,
}: {
  stored: { brief: KpiBrief; writtenAt: Date; writtenBy: string | null } | null;
  /** KPI id to name, for the KPIs still in use. */
  names: Map<string, string>;
  stale: boolean;
  grokEnabled: boolean;
}) {
  if (!stored) {
    if (!grokEnabled) return null;
    return (
      <section
        aria-labelledby="kpi-brief"
        className="grid gap-2 rounded-xl border border-dashed bg-background p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
      >
        <div className="grid gap-1">
          <h2 id="kpi-brief" className="flex items-center gap-1.5 font-medium">
            <Sparkles className="size-4" aria-hidden /> KPI brief
          </h2>
          <p className="text-sm text-muted-foreground">
            Ask Grok for a short read on your KPI trends before your review: what needs attention, what is
            going well and what to ask about. {PRIVACY}
          </p>
        </div>
        <BriefButton label="Write a brief" action={writeBriefAction} />
      </section>
    );
  }

  const { brief } = stored;
  const items = brief.items
    .filter((i) => names.has(i.kpiId))
    .sort((a, b) => toneRank[a.tone] - toneRank[b.tone]);

  return (
    <section aria-labelledby="kpi-brief" className="grid gap-4 rounded-xl border bg-background p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-0.5">
          <h2 id="kpi-brief" className="flex items-center gap-1.5 font-medium">
            <Sparkles className="size-4" aria-hidden /> KPI brief
          </h2>
          <p className="text-xs text-muted-foreground">{writtenLine(stored.writtenAt, stored.writtenBy)}</p>
        </div>
        {grokEnabled && <BriefButton label="Write a new brief" action={writeBriefAction} variant="outline" />}
      </div>

      {stale && (
        <p role="status" className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          KPIs or readings have changed since this brief was written.
        </p>
      )}

      <p className="max-w-3xl">{brief.headline}</p>

      {items.length > 0 && (
        <ul className="grid gap-3">
          {items.map((item) => (
            <li key={item.kpiId} className="grid gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <BriefToneBadge tone={item.tone} />
                <Link href={`/kpis/${item.kpiId}`} className="text-sm font-medium underline-offset-4 hover:underline">
                  {names.get(item.kpiId)}
                </Link>
              </div>
              <p className="max-w-3xl text-sm text-muted-foreground">{item.note}</p>
            </li>
          ))}
        </ul>
      )}

      {brief.suggestions.length > 0 && (
        <div className="grid gap-1.5 border-t pt-3">
          <h3 className="text-sm font-medium">Worth discussing</h3>
          <ul className="grid list-disc gap-1 pl-5 text-sm">
            {brief.suggestions.map((s, i) => (
              <li key={i}>
                {s.text}
                {s.kpiId && names.has(s.kpiId) && (
                  <>
                    {" "}
                    <Link href={`/kpis/${s.kpiId}`} className="text-muted-foreground underline">
                      {names.get(s.kpiId)}
                    </Link>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs text-muted-foreground">{PRIVACY}</p>
    </section>
  );
}
