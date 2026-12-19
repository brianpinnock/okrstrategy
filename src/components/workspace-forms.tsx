"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/field";
import type { FormState } from "@/app/objectives/actions";
import {
  acceptInviteAction,
  createInviteAction,
  createWorkspaceAction,
  deleteAccountAction,
  removeMemberAction,
  renameWorkspaceAction,
  setRoleAction,
} from "@/app/workspace/actions";
import { type Role, roleLabel } from "@/lib/roles";

const select = "h-8 rounded-md border bg-background px-2 text-sm";

function Saved({ state, pending }: { state: FormState; pending: boolean }) {
  if (state.error) {
    return (
      <span role="alert" className="text-sm text-destructive">
        {state.error}
      </span>
    );
  }
  return state.savedAt && !pending ? <span className="text-sm text-muted-foreground">Saved</span> : null;
}

export function RenameForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(renameWorkspaceAction, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <Field name="name" label="Workspace name" defaultValue={name} errors={state.fieldErrors?.name} required />
      <Button type="submit" variant="outline" disabled={pending}>
        Rename
      </Button>
      <Saved state={state} pending={pending} />
    </form>
  );
}

export function NewWorkspaceForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createWorkspaceAction, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <Field
        name="name"
        label="New workspace"
        placeholder="e.g. Acme Ltd"
        errors={state.fieldErrors?.name}
        required
      />
      <Button type="submit" variant="outline" disabled={pending}>
        Create and switch
      </Button>
    </form>
  );
}

export function RoleForm({ memberId, role, options }: { memberId: string; role: Role; options: Role[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(setRoleAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="memberId" value={memberId} />
      <label htmlFor={`role-${memberId}`} className="sr-only">
        Role
      </label>
      <select id={`role-${memberId}`} name="role" defaultValue={role} className={select} key={role}>
        {options.map((r) => (
          <option key={r} value={r}>
            {roleLabel[r]}
          </option>
        ))}
      </select>
      <Button type="submit" variant="ghost" size="sm" disabled={pending}>
        Change
      </Button>
      <Saved state={state} pending={pending} />
    </form>
  );
}

export function RemoveMemberForm({ memberId, self }: { memberId: string; self: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(removeMemberAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="memberId" value={memberId} />
      <Button type="submit" variant="ghost" size="sm" className="text-destructive" disabled={pending}>
        {self ? "Leave workspace" : "Remove"}
      </Button>
      {state.error && (
        <span role="alert" className="text-sm text-destructive">
          {state.error}
        </span>
      )}
    </form>
  );
}

export function InviteForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createInviteAction, {});
  return (
    <form action={action} key={state.savedAt} className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_auto_auto] sm:items-end">
      <Field name="note" label="Who is it for? (optional)" placeholder="e.g. Thandi, sales lead" />
      <div className="grid gap-1.5">
        <Label htmlFor="invite-role">Role</Label>
        <select id="invite-role" name="role" defaultValue="member" className="h-9 rounded-md border bg-background px-2 text-sm">
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Creating…" : "Create invitation link"}
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-3">
          {state.error}
        </p>
      )}
    </form>
  );
}

/** The link with a copy button. Nothing is emailed: you send it however you like. */
export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <input
        readOnly
        value={url}
        aria-label="Invitation link"
        onFocus={(e) => e.currentTarget.select()}
        className="h-8 min-w-0 flex-1 rounded-md border bg-muted/40 px-2 font-mono text-xs"
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

export function AcceptInviteForm({ token, workspaceName }: { token: string; workspaceName: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(acceptInviteAction, {});
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="token" value={token} />
      <Button type="submit" disabled={pending}>
        {pending ? "Joining…" : `Join ${workspaceName}`}
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function DeleteAccountForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(deleteAccountAction, {});
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <div>
        <Button type="button" variant="destructive" onClick={() => setConfirming(true)}>
          Delete my account…
        </Button>
      </div>
    );
  }
  return (
    <form action={action} className="grid max-w-sm gap-3">
      <Field
        name="password"
        label="Your password, to confirm"
        type="password"
        autoComplete="current-password"
        errors={state.fieldErrors?.password}
        required
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="destructive" disabled={pending}>
          {pending ? "Deleting…" : "Delete my account for good"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setConfirming(false)} disabled={pending}>
          Cancel
        </Button>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}
