import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NotDoingForm } from "@/components/focus-forms";
import { listObjectives } from "@/lib/okr";
import { requireCurrent } from "@/lib/session";

export const metadata: Metadata = { title: "Not doing" };

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function NotDoingPage() {
  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Not doing</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Deciding what not to do is part of the strategy. Keep the reasons, so the same ideas
          don&rsquo;t sneak back in unexamined.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <NotDoingList />
      </Suspense>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add something you&rsquo;re not doing</CardTitle>
        </CardHeader>
        <CardContent>
          <NotDoingForm />
        </CardContent>
      </Card>
    </div>
  );
}

async function NotDoingList() {
  const user = await requireCurrent();
  const items = await listObjectives(user, "parked");

  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing on the list yet.</p>;
  }

  return (
    <ul className="grid gap-3">
      {items.map((o) => (
        <li key={o.id}>
          <Link
            href={`/objectives/${o.id}`}
            className="grid gap-1 rounded-xl border bg-background p-5 transition-colors hover:border-foreground/30"
          >
            <span className="font-medium">{o.title}</span>
            <span className="text-sm">{o.parkedReason}</span>
            {o.parkedAt && (
              <span className="text-xs text-muted-foreground">Since {date.format(o.parkedAt)}</span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
