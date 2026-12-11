import Link from "next/link";
import { cn } from "@/lib/utils";

/** Tabs for the whole workspace and each team, on any page that takes ?team=. */
export function TeamTabs({
  basePath,
  teams,
  current,
  mine,
  extra = "",
}: {
  basePath: string;
  teams: { id: string; name: string }[];
  /** The selected team id, or null for the whole workspace. */
  current: string | null;
  mine: string[];
  /** More query string to keep, such as "&show=solved". */
  extra?: string;
}) {
  if (teams.length === 0) return null;
  const tab = (key: string, label: string, active: boolean, yours = false) => (
    <Link
      key={key}
      href={`${basePath}?team=${key}${extra}`}
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-full border px-3 py-1 text-sm whitespace-nowrap",
        active ? "border-foreground bg-foreground text-background" : "bg-background hover:border-foreground/30",
      )}
    >
      {label}
      {yours && <span className={active ? "text-background/70" : "text-muted-foreground"}> · yours</span>}
    </Link>
  );
  return (
    <nav aria-label="Team" className="flex gap-2 overflow-x-auto pb-1">
      {tab("workspace", "Whole workspace", current === null)}
      {teams.map((t) => tab(t.id, t.name, current === t.id, mine.includes(t.id)))}
    </nav>
  );
}
