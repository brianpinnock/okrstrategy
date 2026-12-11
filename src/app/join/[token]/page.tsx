import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AcceptInviteForm } from "@/components/workspace-forms";
import { getCurrentUser } from "@/lib/session";
import { findInvite, isMember } from "@/lib/workspace-data";
import { roleLabel } from "@/lib/roles";

export const metadata: Metadata = { title: "Join a workspace" };

export default function JoinPage({ params }: PageProps<"/join/[token]">) {
  return (
    <Card className="mx-auto w-full max-w-sm">
      <Suspense fallback={<CardContent className="text-muted-foreground">Checking the invitation…</CardContent>}>
        <Join params={params} />
      </Suspense>
    </Card>
  );
}

async function Join({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, user] = await Promise.all([params, getCurrentUser()]);
  await io(); // whether the invitation has expired depends on the time of the request
  const invite = await findInvite(token);
  if (!invite) {
    return (
      <>
        <CardHeader>
          <CardTitle>This invitation can&rsquo;t be used</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm text-muted-foreground">
          <p>It has expired, been revoked or already been used. Ask for a new link.</p>
          <Link href="/dashboard" className="underline">
            Go to your dashboard
          </Link>
        </CardContent>
      </>
    );
  }
  const next = `/join/${encodeURIComponent(token)}`;
  const already = user ? await isMember(invite.workspaceId, user.id) : false;
  return (
    <>
      <CardHeader>
        <CardTitle>Join {invite.workspace.name}</CardTitle>
        <p className="text-sm text-muted-foreground">
          You&rsquo;ve been invited as {invite.role === "admin" ? "an" : "a"} {roleLabel[invite.role].toLowerCase()}.
          You&rsquo;ll share its strategy, goals and KPIs; your weekly plan stays your own.
        </p>
      </CardHeader>
      <CardContent className="grid gap-3">
        {!user ? (
          <>
            <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className={buttonVariants()}>
              Sign in to join
            </Link>
            <Link
              href={`/sign-up?next=${encodeURIComponent(next)}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Create an account
            </Link>
          </>
        ) : already ? (
          <p className="text-sm">
            You&rsquo;re already a member.{" "}
            <Link href="/workspace" className="underline">
              Switch to it from your workspace page
            </Link>
            .
          </p>
        ) : (
          <AcceptInviteForm token={token} workspaceName={invite.workspace.name} />
        )}
      </CardContent>
    </>
  );
}
