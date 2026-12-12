import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { ChangeBadge, shortDate } from "@/components/history";
import { buildSnapshot, getVersion, listVersions } from "@/lib/history-data";
import { requireCurrent } from "@/lib/session";
import { type Snapshot, diffSnapshots, groupChanges } from "@/lib/strategy-history";

export const metadata: Metadata = { title: "Compare versions" };

const select = "h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm";

export default function ComparePage({ searchParams }: PageProps<"/strategy/history/compare">) {
  return (
    <div className="grid max-w-3xl gap-6">
      <Link href="/strategy/history" className="text-sm text-muted-foreground hover:underline">
        ← Strategy history
      </Link>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Compare versions</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Pick an earlier and a later version, or today&rsquo;s strategy, to see what was added, removed or changed.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Comparing…</p>}>
        <Compare searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Side = { label: string; snapshot: Snapshot | null; error: string | null };

async function Compare({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireCurrent(), searchParams]);
  const versions = await listVersions(user);
  if (versions.length === 0) {
    return <p className="text-sm text-muted-foreground">Save a version first, then come back to compare it with today.</p>;
  }
  const param = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : undefined);
  const known = (id: string | undefined) => (id === "now" || versions.some((v) => v.id === id) ? id : undefined);
  const from = known(param("from")) ?? versions[0].id;
  const to = known(param("to")) ?? "now";

  const load = async (id: string): Promise<Side> => {
    if (id === "now") return { label: "Today", snapshot: await buildSnapshot(user), error: null };
    const v = await getVersion(user, id);
    if (!v) return { label: "Unknown version", snapshot: null, error: "That version was not found." };
    return { label: `${v.label} (${shortDate.format(v.createdAt)})`, snapshot: v.snapshot, error: v.error };
  };
  // Today covers this year and this quarter, like a version saved now.
  const [before, after] = await Promise.all([load(from), load(to)]);

  const options = (
    <>
      <option value="now">Today</option>
      {versions.map((v) => (
        <option key={v.id} value={v.id}>
          {v.label} ({shortDate.format(v.createdAt)})
        </option>
      ))}
    </>
  );

  return (
    <>
      <form className="grid gap-3 rounded-xl border bg-background p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="grid gap-1.5 text-sm font-medium">
          Earlier
          <select name="from" defaultValue={from} className={select}>
            {options}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Later
          <select name="to" defaultValue={to} className={select}>
            {options}
          </select>
        </label>
        <Button type="submit" variant="outline">
          Compare
        </Button>
      </form>

      {before.error || after.error ? (
        <p role="alert" className="text-sm text-destructive">
          {before.error ?? after.error}
        </p>
      ) : from === to ? (
        <p className="text-sm text-muted-foreground">Pick two different versions to compare.</p>
      ) : (
        <Changes before={before} after={after} />
      )}
    </>
  );
}

function Changes({ before, after }: { before: Side; after: Side }) {
  const changes = diffSnapshots(before.snapshot!, after.snapshot!);
  const groups = groupChanges(changes);
  const count = (t: string) => changes.filter((c) => c.type === t).length;
  return (
    <section className="grid gap-4" aria-live="polite">
      <p className="text-sm">
        From <span className="font-medium">{before.label}</span> to <span className="font-medium">{after.label}</span>:{" "}
        {changes.length === 0
          ? "nothing changed."
          : `${count("added")} added, ${count("removed")} removed, ${count("changed")} changed.`}
      </p>
      {groups.map((g) => (
        <div key={g.section} className="grid gap-2 rounded-xl border bg-background p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.section}</h2>
          <ul className="grid gap-2">
            {g.changes.map((c, i) => (
              <li key={i} className="flex flex-col items-start gap-1 text-sm sm:flex-row sm:gap-2">
                <ChangeBadge type={c.type} />
                <span className="min-w-0 break-words">{c.text}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
