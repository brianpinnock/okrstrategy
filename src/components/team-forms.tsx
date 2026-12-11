"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/field";
import type { FormState } from "@/app/objectives/actions";
import { addTeamMemberAction, createTeamAction, updateTeamAction } from "@/app/people/actions";

export function NewTeamForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createTeamAction, {});
  return (
    <form
      action={action}
      key={state.savedAt}
      className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-start"
    >
      <Field
        name="name"
        label="Team name"
        placeholder="e.g. Sales"
        defaultValue={state.values?.name}
        errors={state.fieldErrors?.name}
        required
      />
      <Field name="purpose" label="What it's for (optional)" placeholder="e.g. Win and grow mid-size clients" />
      <Button type="submit" disabled={pending} className="sm:mt-6">
        Add team
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-3">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function EditTeamForm({ teamId, name, purpose }: { teamId: string; name: string; purpose: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateTeamAction, {});
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-end">
      <input type="hidden" name="teamId" value={teamId} />
      <Field name="name" label="Team name" defaultValue={name} required />
      <Field name="purpose" label="What it's for" defaultValue={purpose ?? ""} />
      <Button type="submit" variant="outline" disabled={pending}>
        Save
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-3">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function AddTeamMemberForm({ teamId, people }: { teamId: string; people: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addTeamMemberAction, {});
  if (people.length === 0) return null;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="teamId" value={teamId} />
      <label htmlFor={`add-${teamId}`} className="sr-only">
        Person to add
      </label>
      <select id={`add-${teamId}`} name="userId" className="h-8 max-w-full rounded-md border bg-background px-2">
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        Add to team
      </Button>
      {state.error && (
        <span role="alert" className="text-destructive">
          {state.error}
        </span>
      )}
    </form>
  );
}
