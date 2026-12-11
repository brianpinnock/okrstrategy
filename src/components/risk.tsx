import { CircleAlert, CircleCheck, CircleDashed, CircleMinus, TriangleAlert } from "lucide-react";
import {
  type RiskLevel,
  type RiskStatus,
  heatMap,
  impactLabel,
  levelLabel,
  likelihoodLabel,
  riskLevel,
  riskScore,
  statusLabel,
} from "@/lib/risk";
import { cn } from "@/lib/utils";

const levelStyle: Record<RiskLevel, { icon: typeof CircleCheck; className: string }> = {
  high: { icon: CircleAlert, className: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200" },
  medium: { icon: TriangleAlert, className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  low: { icon: CircleMinus, className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
  unscored: { icon: CircleDashed, className: "bg-muted text-muted-foreground" },
};

/** The risk's level and score, with an icon and words, never colour alone. */
export function RiskLevelBadge({ risk }: { risk: { likelihood: number | null; impact: number | null } }) {
  const level = riskLevel(risk);
  const score = riskScore(risk);
  const { icon: Icon, className } = levelStyle[level];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
      title={
        score === null
          ? "Not scored yet"
          : `${likelihoodLabel[risk.likelihood!]} × ${impactLabel[risk.impact!]} = ${score} of 25`
      }
    >
      <Icon className="size-3" aria-hidden />
      {levelLabel[level]}
      {score !== null && <span className="tabular-nums opacity-80">· {score}</span>}
    </span>
  );
}

export function RiskStatusBadge({ status }: { status: RiskStatus }) {
  if (status === "open") return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
      {status === "closed" ? <CircleCheck className="size-3" aria-hidden /> : <CircleAlert className="size-3" aria-hidden />}
      {statusLabel[status]}
    </span>
  );
}

/** Colour of a heat-map cell by the score it stands for. */
function cellClass(score: number, count: number) {
  if (count === 0) return "bg-muted/40 text-muted-foreground/60";
  if (score >= 15) return "bg-red-200 text-red-950 dark:bg-red-900 dark:text-red-50";
  if (score >= 5) return "bg-amber-200 text-amber-950 dark:bg-amber-900 dark:text-amber-50";
  return "bg-emerald-200 text-emerald-950 dark:bg-emerald-900 dark:text-emerald-50";
}

/**
 * A 5 × 5 grid of open risks, likelihood up the side and impact along the
 * bottom. Each cell shows its count in words for screen readers, and the
 * level is also given by the list below it, so colour is never the only cue.
 */
export function RiskHeatMap({ risks }: { risks: { likelihood: number | null; impact: number | null }[] }) {
  const grid = heatMap(risks);
  const rows = [5, 4, 3, 2, 1];
  const cols = [1, 2, 3, 4, 5];
  return (
    <figure className="grid gap-2">
      <table className="w-full max-w-md table-fixed border-separate border-spacing-0.5 text-center text-sm">
        <caption className="sr-only">Open risks by likelihood and impact</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">Likelihood</th>
            {cols.map((i) => (
              <th key={i} scope="col">
                Impact: {impactLabel[i]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => (
            <tr key={l}>
              <th scope="row" className="w-24 pr-1 text-right text-xs font-normal text-muted-foreground sm:w-28">
                {likelihoodLabel[l]}
              </th>
              {cols.map((i) => {
                const n = grid[l - 1][i - 1];
                return (
                  <td key={i} className={cn("h-9 rounded-sm tabular-nums", cellClass(l * i, n))}>
                    <span aria-hidden>{n > 0 ? n : ""}</span>
                    <span className="sr-only">{n === 1 ? "1 risk" : `${n} risks`}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot aria-hidden>
          <tr>
            <td />
            {cols.map((i) => (
              <td key={i} className="pt-1 text-[11px] leading-tight text-muted-foreground">
                {impactLabel[i]}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <figcaption className="text-xs text-muted-foreground">
        Likelihood up the side, impact along the bottom. Score = likelihood × impact: 15 or more is high, 5 to 12
        medium, 4 or less low.
      </figcaption>
    </figure>
  );
}
