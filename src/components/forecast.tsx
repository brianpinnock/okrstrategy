import { CircleCheck, CircleDot, TriangleAlert } from "lucide-react";
import { type Forecast, chanceLabel, chancePercent, lastDayLabel, periodRange } from "@/lib/forecast";
import { cn } from "@/lib/utils";

type OkForecast = Extract<Forecast, { status: "ok" }>;

const W = 320;
const H = 150;
const PAD = { top: 12, right: 12, bottom: 22, left: 12 };
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const withUnit = (v: number, unit: string | null) => (unit ? (unit === "%" ? `${number.format(v)}%` : `${number.format(v)} ${unit}`) : number.format(v));

/** What the chance figure is about: the full target, or the 70% mark for a stretch goal. */
const chanceOf = (f: OkForecast) =>
  f.successFraction === 1 ? "of hitting" : `of reaching ${Math.round(f.successFraction * 100)}%`;

/**
 * A key result's chance of success, with an icon and words so it never relies
 * on colour alone.
 */
export function ChanceBadge({ forecast, className }: { forecast: Forecast | undefined; className?: string }) {
  if (!forecast) return null;
  if (forecast.status !== "ok") {
    return (
      <span className={cn("inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground", className)}>
        <CircleDot className="size-3" aria-hidden />
        {forecast.status === "not_enough_data" ? "Too few check-ins to forecast" : "No forecast"}
      </span>
    );
  }
  const label = chanceLabel(forecast.successChance);
  const Icon = label === "Likely" ? CircleCheck : label === "Unlikely" ? TriangleAlert : CircleDot;
  return (
    <span
      title={forecast.sentence}
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium",
        label === "Likely" && "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
        label === "Unlikely" && "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
        label === "Could go either way" && "bg-muted text-foreground",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {label}: {chancePercent(forecast.successChance)} chance {chanceOf(forecast)}
    </span>
  );
}

/**
 * Actual check-ins, the projected line and the likely range up to the end of
 * the period, with the target marked. The sentence beside it says the same in
 * words, and lines differ by style (solid, dashed, dotted), not only colour.
 */
export function ForecastChart({
  forecast,
  period,
  startValue,
  targetValue,
  unit,
  title,
}: {
  forecast: Forecast | undefined;
  period: string;
  startValue: number;
  targetValue: number;
  unit: string | null;
  title: string;
}) {
  if (!forecast) return null;
  if (forecast.status !== "ok") {
    return (
      <div className="grid gap-1 rounded-lg border border-dashed p-3 text-sm">
        <p className="font-medium">Forecast</p>
        <p className="text-muted-foreground">{forecast.sentence}</p>
      </div>
    );
  }
  const f = forecast;
  const range = periodRange(period);
  const first = f.actual[0].at.getTime();
  const x0 = Math.min(first, range?.start.getTime() ?? first);
  const x1 = f.end.getTime();
  const values = [startValue, targetValue, ...f.actual.map((p) => p.value), ...f.band.flatMap((b) => [b.low, b.high])];
  let y0 = Math.min(...values);
  let y1 = Math.max(...values);
  const pad = (y1 - y0 || Math.abs(y1) || 1) * 0.08;
  y0 -= pad;
  y1 += pad;
  const x = (t: number) => PAD.left + ((t - x0) / (x1 - x0 || 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + ((y1 - v) / (y1 - y0)) * (H - PAD.top - PAD.bottom);
  const pt = (t: Date, v: number) => `${x(t.getTime()).toFixed(1)},${y(v).toFixed(1)}`;

  const actual = f.actual.map((p) => pt(p.at, p.value)).join(" ");
  const projected = f.band.map((b) => pt(b.at, b.mid)).join(" ");
  const band = [...f.band.map((b) => pt(b.at, b.high)), ...[...f.band].reverse().map((b) => pt(b.at, b.low))].join(" ");
  const ty = y(targetValue);
  const targetLabelBelow = ty < PAD.top + 12;

  return (
    <figure className="grid min-w-0 gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)] sm:items-start">
      <div className="grid min-w-0 gap-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Forecast chart for ${title}. ${f.sentence}`}
          className="h-auto w-full min-w-0 max-w-full overflow-visible text-foreground"
        >
          {f.weeksLeft > 0 && (
            <polygon points={band} className="fill-sky-500/20 dark:fill-sky-400/25" />
          )}
          <line
            x1={PAD.left}
            x2={W - PAD.right}
            y1={ty}
            y2={ty}
            className="stroke-emerald-700 dark:stroke-emerald-400"
            strokeWidth={1.5}
            strokeDasharray="1 3"
            strokeLinecap="round"
          />
          <text
            x={PAD.left + 2}
            y={targetLabelBelow ? ty + 11 : ty - 4}
            className="fill-emerald-800 text-[10px] dark:fill-emerald-300"
          >
            Target {withUnit(targetValue, unit)}
          </text>
          {f.weeksLeft > 0 && (
            <polyline
              points={projected}
              fill="none"
              className="stroke-sky-700 dark:stroke-sky-300"
              strokeWidth={2}
              strokeDasharray="5 4"
              strokeLinecap="round"
            />
          )}
          <polyline points={actual} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {f.actual.map((p, i) => (
            <circle key={i} cx={x(p.at.getTime())} cy={y(p.value)} r={2.5} fill="currentColor">
              <title>{`${day.format(p.at)}: ${withUnit(p.value, unit)}`}</title>
            </circle>
          ))}
          {f.weeksLeft > 0 && (
            <circle cx={x(x1)} cy={y(f.projected)} r={3} className="fill-background stroke-sky-700 dark:stroke-sky-300" strokeWidth={2}>
              <title>{`Projected ${withUnit(f.projected, unit)} by ${lastDayLabel(f.end)}`}</title>
            </circle>
          )}
          <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} className="stroke-border" />
          <text x={PAD.left} y={H - 6} className="fill-muted-foreground text-[10px]">
            {day.format(new Date(x0))}
          </text>
          <text x={W - PAD.right} y={H - 6} textAnchor="end" className="fill-muted-foreground text-[10px]">
            {lastDayLabel(f.end)}
          </text>
        </svg>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Key to the chart">
          <li className="inline-flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden className="text-foreground">
              <line x1="1" x2="17" y1="3" y2="3" stroke="currentColor" strokeWidth="2" />
            </svg>
            Check-ins
          </li>
          {f.weeksLeft > 0 && (
            <>
              <li className="inline-flex items-center gap-1.5">
                <svg width="18" height="6" aria-hidden>
                  <line x1="1" x2="17" y1="3" y2="3" className="stroke-sky-700 dark:stroke-sky-300" strokeWidth="2" strokeDasharray="5 3" />
                </svg>
                Projected
              </li>
              <li className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-4 rounded-sm bg-sky-500/20 dark:bg-sky-400/25" aria-hidden />
                Likely range (8 in 10)
              </li>
            </>
          )}
          <li className="inline-flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden>
              <line x1="1" x2="17" y1="3" y2="3" className="stroke-emerald-700 dark:stroke-emerald-400" strokeWidth="2" strokeDasharray="1 3" strokeLinecap="round" />
            </svg>
            Target
          </li>
        </ul>
      </div>
      <figcaption className="grid gap-2 text-sm">
        <ChanceBadge forecast={f} className="justify-self-start" />
        <p>{f.sentence}</p>
        {f.weeksLeft > 0 && (
          <p className="text-muted-foreground">
            Likely range by {lastDayLabel(f.end)}: {withUnit(f.low, unit)} to {withUnit(f.high, unit)}. Pace{" "}
            {withUnit(Math.abs(f.perWeek), unit)} a week {f.perWeek >= 0 ? "up" : "down"}, weighted towards recent
            check-ins.
          </p>
        )}
      </figcaption>
    </figure>
  );
}
