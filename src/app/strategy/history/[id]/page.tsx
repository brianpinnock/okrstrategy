import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { VersionKindBadge, dateTime } from "@/components/history";
import { SnapshotView } from "@/components/strategy-snapshot";
import { deleteVersionAction } from "@/app/strategy/history/actions";
import { closedPeriods, getVersion } from "@/lib/history-data";
import { canManage } from "@/lib/roles";
import { requireCurrent } from "@/lib/session";

export const metadata: Metadata = { title: "Strategy version" };

export default function VersionPage({ params }: PageProps<"/strategy/history/[id]">) {
  return (
    <div className="grid max-w-3xl gap-6">
      <Link href="/strategy/history" className="text-sm text-muted-foreground hover:underline">
        ← Strategy history
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">Loading version…</p>}>
        <Version params={params} />
      </Suspense>
    </div>
  );
}

async function Version({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireCurrent()]);
  const [v, closed] = await Promise.all([getVersion(user, id), closedPeriods(user)]);
  if (!v) notFound();
  const plans = v.snapshot ? v.snapshot.periods.filter((p) => closed.includes(p)) : [];
  return (
    <>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight">{v.label}</h1>
          <VersionKindBadge kind={v.kind} />
        </div>
        <p className="text-sm text-muted-foreground">
          Saved {dateTime.format(v.createdAt)}
          {v.createdBy && ` by ${v.createdBy}`}. Read-only: this is how the strategy stood then.
        </p>
        {v.note && <p className="break-words">{v.note}</p>}
        <div className="flex flex-wrap gap-2">
          <Link href={`/strategy/history/compare?from=${v.id}&to=now`} className={buttonVariants({ size: "sm" })}>
            Compare with today
          </Link>
          {plans.map((p) => (
            <Link
              key={p}
              href={`/strategy/history/plan?period=${p}&version=${v.id}`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Plan against actual for {p}
            </Link>
          ))}
        </div>
      </div>
      {v.snapshot ? (
        <SnapshotView snapshot={v.snapshot} />
      ) : (
        <p role="alert" className="text-sm text-destructive">
          {v.error}
        </p>
      )}
      {canManage(user.role) && (
        <form action={deleteVersionAction} className="border-t pt-4">
          <input type="hidden" name="id" value={v.id} />
          <Button type="submit" variant="ghost" size="sm">
            Delete this version
          </Button>
        </form>
      )}
    </>
  );
}
