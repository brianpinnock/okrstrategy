import { ArrowDownRight, ArrowRight, ArrowUpRight, CircleCheck, CircleMinus, CircleX, TriangleAlert } from "lucide-react";
import { type Direction, type KpiStatus, type Trend, formatKpiValue, parseDateCode, statusLabel } from "@/lib/kpi";
import { cn } from "@/lib/utils";

const statusStyle: Record<KpiStatus, { icon: typeof CircleCheck; className: string }> = {
  on_target: {
    icon: CircleCheck,
    className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  },
  watch: { icon: TriangleAlert, className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  off_target: { icon: CircleX, className: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200" },
  no_target: { icon: CircleMinus, className: "bg-muted text-muted-foreground" },
  no_data: { icon: CircleMinus, className: "bg-muted text-muted-foreground" },
};

/** Status with an icon and words, never colour alone. */
export function KpiStatusBadge({ status }: { status: KpiStatus }) {
  const { icon: Icon, className } = statusStyle[status];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {statusLabel[status]}
    </span>
  );
}

const trendText: Record<Exclude<Trend, "none">, string> = {
  improving: "Improving",
  worsening: "Worsening",
  flat: "No change",
};

/** Arrow points the way the value moved; the words say whether that is good. */
export function KpiTrend({ trend, direction }: { trend: Trend; direction: Direction }) {
  if (trend === "none") return null;
  const wentUp = (trend === "improving") === (direction === "up");
  const Icon = trend === "flat" ? ArrowRight : wentUp ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground whitespace-nowrap">
      <Icon className="size-3.5" aria-hidden />
      {trendText[trend]}
    </span>
  );
}

type Point = { readOn: string; value: number };
type ChartProps = {
  /** Oldest first. */
  points: Point[];
  target: number | null;
  threshold: number | null;
  unit: string | null;
  name: string;
};

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const dayYear = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

function domain(points: Point[], target: number | null, threshold: number | null) {
  const values = [...points.map((p) => p.value), ...(target === null ? [] : [target]), ...(threshold === null ? [] : [threshold])];
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= Math.abs(min) * 0.1 || 1;
    max += Math.abs(max) * 0.1 || 1;
  }
  const pad = (max - min) * 0.1;
  return [min - pad, max + pad] as const;
}

/**
 * A tiny trend of recent readings, with the target as a dashed line. One
 * series, so no legend; each point has a hover title, and the KPI page has
 * the readings as a table.
 */
export function KpiSparkline({ points, target, threshold, unit, name }: ChartProps) {
  if (points.length < 2) return null;
  const W = 96;
  const H = 28;
  const PAD = 4;
  const [lo, hi] = domain(points, target, threshold);
  const x = (i: number) => PAD + (i * (W - PAD * 2)) / (points.length - 1);
  const y = (v: number) => PAD + ((hi - v) * (H - PAD * 2)) / (hi - lo);
  const last = points[points.length - 1];
  return (
    <svg
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`${name}, last ${points.length} readings: ${points.map((p) => formatKpiValue(p.value, unit)).join(", ")}${target === null ? "" : `; target ${formatKpiValue(target, unit)}`}`}
      className="shrink-0 overflow-visible text-foreground/70"
    >
      {target !== null && (
        <line x1={PAD} x2={W - PAD} y1={y(target)} y2={y(target)} className="stroke-muted-foreground/60" strokeDasharray="3 3" />
      )}
      <polyline
        points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={x(points.length - 1)} cy={y(last.value)} r={4} fill="currentColor" className="stroke-background" strokeWidth={2} />
      {points.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.value)} r={8} fill="transparent">
          <title>{`${day.format(parseDateCode(p.readOn))}: ${formatKpiValue(p.value, unit)}`}</title>
        </circle>
      ))}
    </svg>
  );
}

/**
 * Readings over time on the KPI's own page: one line, with the target and
 * threshold as labelled dashed lines. Hover a point for its date and value;
 * the table below the chart lists every reading.
 */
export function KpiChart({ points, target, threshold, unit, name }: ChartProps) {
  if (points.length < 2) return null;
  const W = 640;
  const H = 200;
  const L = 8;
  const R = 96; // room for the reference-line labels
  const T = 12;
  const B = 24;
  const [lo, hi] = domain(points, target, threshold);
  const x = (i: number) => L + (i * (W - L - R)) / (points.length - 1);
  const y = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  const first = points[0];
  const last = points[points.length - 1];
  const refs = [
    ...(target === null ? [] : [{ label: "Target", value: target, strong: true }]),
    ...(threshold === null ? [] : [{ label: "Threshold", value: threshold, strong: false }]),
  ];
  // Keep the two labels from overlapping when the lines are close.
  const labelY = refs.map((r) => y(r.value));
  if (labelY.length === 2 && Math.abs(labelY[0] - labelY[1]) < 14) {
    const mid = (labelY[0] + labelY[1]) / 2;
    const up = labelY[0] < labelY[1] ? 0 : 1;
    labelY[up] = mid - 7;
    labelY[1 - up] = mid + 7;
  }

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`${name} over ${points.length} readings, from ${formatKpiValue(first.value, unit)} to ${formatKpiValue(last.value, unit)}${target === null ? "" : `, against a target of ${formatKpiValue(target, unit)}`}`}
      className="h-auto w-full overflow-visible text-foreground/80"
    >
      <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="stroke-border" />
      {refs.map((r, i) => (
        <g key={r.label}>
          <line
            x1={L}
            x2={W - R}
            y1={y(r.value)}
            y2={y(r.value)}
            className={r.strong ? "stroke-muted-foreground" : "stroke-muted-foreground/50"}
            strokeDasharray={r.strong ? "5 4" : "2 4"}
          />
          <text x={W - R + 6} y={labelY[i]} dominantBaseline="middle" className="fill-muted-foreground text-[11px]">
            {r.label} {formatKpiValue(r.value, unit)}
          </text>
        </g>
      ))}
      <polyline
        points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.value)} r={i === points.length - 1 ? 4 : 3} fill="currentColor" className="stroke-background" strokeWidth={2} />
          <circle cx={x(i)} cy={y(p.value)} r={10} fill="transparent">
            <title>{`${dayYear.format(parseDateCode(p.readOn))}: ${formatKpiValue(p.value, unit)}`}</title>
          </circle>
        </g>
      ))}
      <text x={x(points.length - 1)} y={y(last.value) - 10} textAnchor="middle" className="fill-foreground text-[12px] font-medium">
        {formatKpiValue(last.value, unit)}
      </text>
      <text x={L} y={H - 6} className="fill-muted-foreground text-[11px]">
        {day.format(parseDateCode(first.readOn))}
      </text>
      <text x={W - R} y={H - 6} textAnchor="end" className="fill-muted-foreground text-[11px]">
        {day.format(parseDateCode(last.readOn))}
      </text>
    </svg>
  );
}
