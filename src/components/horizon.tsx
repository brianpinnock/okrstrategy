import { CircleCheck, CircleDashed, Scale, Shield, Sprout, Telescope, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { type Horizon, type Mix, type Verdict, horizonInfo, horizons } from "@/lib/horizon";

export const horizonIcon = { core: Shield, emerging: Sprout, options: Telescope } as const;

/** A small tag with an icon and the horizon's name. Nothing when untagged, unless asked. */
export function HorizonBadge({ horizon, showUntagged = false }: { horizon: Horizon | null; showUntagged?: boolean }) {
  if (!horizon) {
    return showUntagged ? (
      <Badge variant="outline" className="text-muted-foreground">
        <CircleDashed data-icon="inline-start" aria-hidden /> No horizon
      </Badge>
    ) : null;
  }
  const Icon = horizonIcon[horizon];
  return (
    <Badge variant="outline" title={horizonInfo[horizon].hint}>
      <Icon data-icon="inline-start" aria-hidden /> {horizonInfo[horizon].label}
    </Badge>
  );
}

/** Plain-text horizon with an icon, for dense lists such as the one-page strategy. */
export function HorizonText({ horizon }: { horizon: Horizon }) {
  const Icon = horizonIcon[horizon];
  return (
    <span className="inline-flex items-center gap-0.5">
      <Icon className="size-3" aria-hidden />
      {horizonInfo[horizon].label}
    </span>
  );
}

/**
 * Categorical slots 1 to 3 of the reference data-viz palette (blue, orange,
 * aqua). The three pass the colour-blind checks as a set in light and dark.
 * Text never uses these colours.
 */
const SWATCH: Record<Horizon, string> = {
  core: "bg-[#257de0] dark:bg-[#338ced]",
  emerging: "bg-[#f47230] dark:bg-[#e76624]",
  options: "bg-[#00b894] dark:bg-[#00a888]",
};

export function Swatch({ horizon }: { horizon: Horizon }) {
  return <span aria-hidden className={`inline-block size-2.5 shrink-0 rounded-[2px] ${SWATCH[horizon]}`} />;
}

export function HorizonLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
      {horizons.map((h) => (
        <li key={h} className="flex items-center gap-1.5">
          <Swatch horizon={h} />
          <span>
            <span className="font-medium text-foreground">{horizonInfo[h].label}</span> · {horizonInfo[h].hint.toLowerCase()}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * One 100% bar split by horizon, with each share written on or beside it.
 * Hidden from screen readers: the table next to it says the same.
 */
export function MixBar({ label, mix, empty }: { label: string; mix: Mix | null; empty: string }) {
  return (
    <div className="grid gap-1" aria-hidden>
      <span className="text-xs text-muted-foreground">{label}</span>
      {mix ? (
        <>
          <div className="flex h-3 w-full gap-[2px] overflow-hidden">
            {horizons
              .filter((h) => mix[h] > 0)
              .map((h) => (
                <span
                  key={h}
                  title={`${horizonInfo[h].label}: ${mix[h]}%`}
                  className={`h-full rounded-[3px] ${SWATCH[h]}`}
                  style={{ width: `${mix[h]}%` }}
                />
              ))}
          </div>
          <div className="flex flex-wrap gap-x-3 text-xs tabular-nums text-muted-foreground">
            {horizons.map((h) => (
              <span key={h} className="flex items-center gap-1">
                <Swatch horizon={h} />
                {horizonInfo[h].label} {mix[h]}%
              </span>
            ))}
          </div>
        </>
      ) : (
        <span className="text-xs text-muted-foreground">{empty}</span>
      )}
    </div>
  );
}

const verdictStyle: Record<Verdict["tone"], { Icon: typeof CircleCheck; className: string; word: string }> = {
  none: { Icon: CircleDashed, className: "text-muted-foreground", word: "Not enough to judge" },
  ok: { Icon: CircleCheck, className: "text-emerald-700 dark:text-emerald-400", word: "On or near target" },
  lean: { Icon: Scale, className: "text-muted-foreground", word: "Leaning" },
  off: { Icon: TriangleAlert, className: "text-amber-700 dark:text-amber-400", word: "Off target" },
};

export function VerdictLine({ verdict }: { verdict: Verdict }) {
  const style = verdictStyle[verdict.tone];
  return (
    <p className="flex items-start gap-2 text-sm font-medium">
      <style.Icon className={`mt-0.5 size-4 shrink-0 ${style.className}`} aria-hidden />
      <span>
        <span className="sr-only">{style.word}: </span>
        {verdict.text}
      </span>
    </p>
  );
}
