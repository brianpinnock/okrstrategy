import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  CopyLink,
  DeleteAccountForm,
  InviteForm,
  NewWorkspaceForm,
  RemoveMemberForm,
  RenameForm,
  RoleForm,
} from "@/components/workspace-forms";
import { INVITE_DAYS, type Role, canAssign, canManage, roleHint, roleLabel } from "@/lib/roles";
import { requireCurrent } from "@/lib/session";
import { accountDeletionPlan, listMembers, openInvites } from "@/lib/workspace-data";
import { revokeInviteAction, switchWorkspaceAction } from "./actions";

export const metadata: Metadata = { title: "Workspace" };

export default function WorkspacePage() {
  return (
    <div className="grid gap-6">
      <Suspense fallback={<p className="text-muted-foreground">Loading workspace…</p>}>
        <Workspace />
      </Suspense>
    </div>
  );
}

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const roles: Role[] = ["owner", "admin", "member"];

/** The address people use to reach this app, for building invitation links. */
async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

async function Workspace() {
  const c = await requireCurrent();
  const manage = canManage(c.role);
  const [members, invites, base, deletion] = await Promise.all([
    listMembers(c.workspaceId),
    manage ? openInvites(c.workspaceId) : [],
    origin(),
    accountDeletionPlan(c.userId),
  ]);
  const others = c.workspaces.filter((w) => w.workspaceId !== c.workspaceId);

  return (
    <>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{c.workspaceName}</h1>
        <p className="text-sm text-muted-foreground">
          Everyone here shares the strategy, goals and KPIs. Weekly plans stay personal.
          Your role: {roleLabel[c.role].toLowerCase()}.
        </p>
      </div>

      {manage && (
        <Card>
          <CardContent>
            <RenameForm name={c.workspaceName} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            People <span className="font-normal text-muted-foreground">{members.length}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid divide-y">
            {members.map((m) => {
              const self = m.userId === c.userId;
              const options = roles.filter((r) => r === m.role || canAssign(c.role, m.role, r));
              const canRemove = !self && manage && (m.role !== "owner" || c.role === "owner");
              return (
                <li key={m.memberId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="grid min-w-0">
                    <span className="font-medium">
                      {m.name}
                      {self && <span className="font-normal text-muted-foreground"> (you)</span>}
                    </span>
                    <span className="truncate text-sm text-muted-foreground">
                      {m.email} · joined {day.format(m.joinedAt)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {options.length > 1 && !self ? (
                      <RoleForm memberId={m.memberId} role={m.role} options={options} />
                    ) : (
                      <Badge variant="secondary" title={roleHint[m.role]}>
                        {roleLabel[m.role]}
                      </Badge>
                    )}
                    {(self || canRemove) && <RemoveMemberForm memberId={m.memberId} self={self} />}
                  </div>
                </li>
              );
            })}
          </ul>
          <dl className="mt-4 grid gap-1 text-xs text-muted-foreground sm:grid-cols-3">
            {roles.map((r) => (
              <div key={r}>
                <dt className="inline font-medium text-foreground">{roleLabel[r]}: </dt>
                <dd className="inline">{roleHint[r]}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      {manage && (
        <Card>
          <CardHeader>
            <CardTitle>Invite people</CardTitle>
            <p className="text-sm text-muted-foreground">
              Create a link and send it however you like. Each link works once and expires after{" "}
              {INVITE_DAYS} days. The person signs in or creates an account, then joins.
            </p>
          </CardHeader>
          <CardContent className="grid gap-4">
            <InviteForm />
            {invites.length > 0 && (
              <ul className="grid gap-3">
                {invites.map((i) => (
                  <li key={i.id} className="grid gap-1.5 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span>
                        <span className="font-medium">{i.note ?? "Invitation"}</span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {roleLabel[i.role]} · expires {day.format(i.expiresAt)}
                        </span>
                      </span>
                      <form action={revokeInviteAction}>
                        <input type="hidden" name="inviteId" value={i.id} />
                        <Button type="submit" variant="ghost" size="sm">
                          Revoke
                        </Button>
                      </form>
                    </div>
                    <CopyLink url={`${base}/join/${i.token}`} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Your workspaces</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {others.length > 0 && (
            <ul className="grid gap-2">
              {others.map((w) => (
                <li key={w.workspaceId} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {w.name} <span className="text-sm text-muted-foreground">· {roleLabel[w.role]}</span>
                  </span>
                  <form action={switchWorkspaceAction}>
                    <input type="hidden" name="workspaceId" value={w.workspaceId} />
                    <Button type="submit" variant="outline" size="sm">
                      Switch to it
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <NewWorkspaceForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your account</CardTitle>
          <p className="text-sm text-muted-foreground">
            Signed in as {c.email}. Deleting your account can&apos;t be undone.
          </p>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          <ul className="grid list-disc gap-1.5 pl-5">
            {deletion.deleteWorkspaces.map((w) => (
              <li key={w.workspaceId}>
                <span className="font-medium">{w.name}</span> is deleted with everything in it, because
                no one else is in it.
              </li>
            ))}
            {deletion.handOver.map((w) => (
              <li key={w.workspaceId}>
                In <span className="font-medium">{w.name}</span>, the objectives, KPIs and strategy you own
                pass to {w.toName}. Your check-ins and KPI readings stay, without your name.
              </li>
            ))}
            <li>Your weekly plans, your name, email address and password are deleted.</li>
          </ul>
          {deletion.blocked.length > 0 ? (
            <p role="alert" className="text-destructive">
              You&apos;re the only owner of {deletion.blocked.map((w) => w.name).join(", ")}. Before you
              can delete your account, make someone else an owner there, or remove the other people.
            </p>
          ) : (
            <DeleteAccountForm />
          )}
        </CardContent>
      </Card>
    </>
  );
}
