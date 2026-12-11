import Link from "next/link";
import { CircleCheck, CircleMinus, CircleX, Sparkles, TriangleAlert } from "lucide-react";
import { writeCheckinBriefAction } from "@/app/objectives/actions";
import { BriefButton } from "@/components/brief-button";
import { writtenLine } from "@/components/kpi-brief";
import { type CheckinBrief, type CheckinTone, checkinToneLabel, checkinToneRank } from "@/lib/checkin-brief";
import { cn } from "@/lib/utils";

const toneStyle: Record<CheckinTone, { icon: typeof CircleCheck; className: string }> = {
  off_track: { icon: CircleX, className: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200" },
  at_risk: { icon: TriangleAlert, className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  on_track: { icon: CircleCheck, className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
  no_data: { icon: CircleMinus, className: "bg-muted text-muted-foreground" },
};

/** Grok's read on one objective, with an icon and words, never colour alone. */
export function CheckinToneBadge({ tone }: { tone: CheckinTone }) {
  const { icon: Icon, className } = toneStyle[tone];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {checkinToneLabel[tone]}
    </span>
  );
}

const PRIVACY =
  "Objective and key result titles, values, confidence scores, check-in notes and owners' names are sent to xAI to write it. Grok can get things wrong; check it against the check-ins.";

/** The quarter's check-in brief for one team (or the whole workspace), or an invitation to write one. */
export function CheckinBriefPanel({
  stored,
  names,
  stale,
  grokEnabled,
  team,
  period,
}: {
  stored: { brief: CheckinBrief; writtenAt: Date; writtenBy: string | null } | null;
  /** Objective id to title, for the objectives in this view. */
  names: Map<string, string>;
  stale: boolean;
  grokEnabled: boolean;
  /** A team id, or "workspace". */
  team: string;
  period: string;
}) {
  const action = writeCheckinBriefAction.bind(null, team);

  if (!stored) {
    if (!grokEnabled) return null;
    return (
      <section
        aria-labelledby="checkin-brief"
        className="grid gap-2 rounded-xl border border-dashed bg-background p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
      >
        <div className="grid gap-1">
          <h2 id="checkin-brief" className="flex items-center gap-1.5 font-medium">
            <Sparkles className="size-4" aria-hidden /> Check-in brief
          </h2>
          <p className="text-sm text-muted-foreground">
            Before your check-in meeting, ask Grok to read this quarter&rsquo;s check-ins: which objectives are
            on track, which are slipping and what to talk about. {PRIVACY}
          </p>
        </div>
        <BriefButton label="Write a brief" action={action} />
      </section>
    );
  }

  const { brief } = stored;
  const items = brief.items
    .filter((i) => names.has(i.objectiveId))
    .sort((a, b) => checkinToneRank[a.tone] - checkinToneRank[b.tone]);

  return (
    <section aria-labelledby="checkin-brief" className="grid gap-4 rounded-xl border bg-background p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-0.5">
          <h2 id="checkin-brief" className="flex items-center gap-1.5 font-medium">
            <Sparkles className="size-4" aria-hidden /> Check-in brief · {period}
          </h2>
          <p className="text-xs text-muted-foreground">{writtenLine(stored.writtenAt, stored.writtenBy)}</p>
        </div>
        {grokEnabled && <BriefButton label="Write a new brief" action={action} variant="outline" />}
      </div>

      {stale && (
        <p role="status" className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          Objectives or check-ins have changed since this brief was written.
        </p>
      )}

      <p className="max-w-3xl">{brief.headline}</p>

      {items.length > 0 && (
        <ul className="grid gap-3">
          {items.map((item) => (
            <li key={item.objectiveId} className="grid gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <CheckinToneBadge tone={item.tone} />
                <Link
                  href={`/objectives/${item.objectiveId}`}
                  className="text-sm font-medium underline-offset-4 hover:underline"
                >
                  {names.get(item.objectiveId)}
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
              <li key={i}>{s.text}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs text-muted-foreground">{PRIVACY}</p>
    </section>
  );
}
