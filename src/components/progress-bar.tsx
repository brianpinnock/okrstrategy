import { Progress } from "@/components/ui/progress";
import { formatPercent } from "@/lib/progress";

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex items-center gap-3">
      <Progress value={Math.round(value * 100)} aria-label={label} className="flex-1" />
      <span className="w-10 text-right text-sm tabular-nums text-muted-foreground">
        {formatPercent(value)}
      </span>
    </div>
  );
}
