"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/field";
import type { FormState } from "@/app/objectives/actions";
import { saveIssueAction, solveIssueAction } from "@/app/issues/actions";
import { addCommitmentAction, saveMeetingNotesAction } from "@/app/meeting/actions";

export type Option = { id: string; label: string };
export type LinkOption = { key: string; label: string; group: string };

const selectClass = "h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm";

function Select({
  id: idProp,
  name,
  label,
  options,
  defaultValue,
  none,
  error,
}: {
  id?: string;
  name: string;
  label: string;
  options: Option[];
  defaultValue?: string;
  none?: string;
  error?: string;
}) {
  const id = idProp ?? `field-${name}`;
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} name={name} defaultValue={defaultValue ?? ""} className={selectClass} aria-invalid={error ? true : undefined}>
        {none !== undefined && <option value="">{none}</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Adds a commitment for this week to one person's plan. */
export function CommitmentForm({ people, keyResults }: { people: Option[]; keyResults: Option[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addCommitmentAction, {});
  return (
    <form
      key={state.savedAt}
      action={action}
      className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1.5fr)_auto] sm:items-end"
    >
      <Select id="commitment-owner" name="ownerId" label="Who" options={people} defaultValue={state.values?.ownerId ?? people[0]?.id} error={state.fieldErrors?.ownerId?.[0]} />
      <Field
        id="commitment-text"
        name="text"
        label="Commitment"
        placeholder="e.g. Call the three biggest prospects"
        defaultValue={state.values?.text}
        errors={state.fieldErrors?.text}
        required
      />
      <Select id="commitment-key-result" name="keyResultId" label="Moves which key result?" options={keyResults} none="None" defaultValue={state.values?.keyResultId} />
      <Button type="submit" disabled={pending}>
        {pending ? "Adding…" : "Add"}
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-4">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function MeetingNotesForm({
  team,
  attendees,
  notes,
}: {
  team: string;
  attendees: string | null;
  notes: string | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveMeetingNotesAction, {});
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="team" value={team} />
      <Field
        name="attendees"
        label="Who came"
        placeholder="e.g. Ama, Leo, Sam"
        defaultValue={attendees ?? ""}
        errors={state.fieldErrors?.attendees}
      />
      <Field
        name="notes"
        label="Notes"
        multiline
        placeholder="What was said, and anything to follow up"
        defaultValue={notes ?? ""}
        errors={state.fieldErrors?.notes}
      />
      <div className="flex items-center gap-3">
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Saving…" : "Save notes"}
        </Button>
        {state.savedAt && !pending && <span className="text-sm text-muted-foreground">Saved</span>}
        {state.error && (
          <span role="alert" className="text-sm text-destructive">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}

/** Closes an issue with a short note of what was decided. */
export function SolveIssueForm({ issueId }: { issueId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(solveIssueAction, {});
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="issueId" value={issueId} />
      <Field
        id={`resolution-${issueId}`}
        name="resolution"
        label="What did you decide?"
        multiline
        placeholder="The decision, who does what, and by when"
        defaultValue={state.values?.resolution}
        errors={state.fieldErrors?.resolution}
        required
      />
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Mark solved"}
        </Button>
        {state.error && (
          <span role="alert" className="text-sm text-destructive">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}

/** Raises a new issue, or edits one. */
export function IssueForm({
  issue,
  team,
  teams,
  people,
  links,
}: {
  issue?: {
    id: string;
    title: string;
    detail: string | null;
    ownerId: string | null;
    link: string;
  };
  /** "workspace" or a team id. */
  team: string;
  teams: Option[];
  people: Option[];
  links: LinkOption[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveIssueAction, {});
  const v = state.values;
  const groups = [...new Set(links.map((l) => l.group))];
  return (
    <form key={issue ? undefined : state.savedAt} action={action} className="grid min-w-0 gap-3">
      {issue && <input type="hidden" name="issueId" value={issue.id} />}
      <Field
        name="title"
        label="Issue"
        placeholder="e.g. Motor parts keep arriving late"
        defaultValue={v?.title ?? issue?.title}
        errors={state.fieldErrors?.title}
        required
      />
      <Field
        name="detail"
        label="Detail (optional)"
        multiline
        defaultValue={v?.detail ?? issue?.detail ?? ""}
        errors={state.fieldErrors?.detail}
      />
      <div className="grid min-w-0 gap-3 sm:grid-cols-3">
        <Select
          name="team"
          label="Whose list"
          options={[{ id: "workspace", label: "Whole workspace" }, ...teams]}
          defaultValue={v?.team ?? team}
        />
        <Select name="ownerId" label="Owner" options={people} none="No one yet" defaultValue={v?.ownerId ?? issue?.ownerId ?? ""} />
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor="field-link">About</Label>
          <select id="field-link" name="link" defaultValue={v?.link ?? issue?.link ?? ""} className={selectClass}>
            <option value="">Nothing in particular</option>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {links
                  .filter((l) => l.group === g)
                  .map((l) => (
                    <option key={l.key} value={l.key}>
                      {l.label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : issue ? "Save" : "Add issue"}
        </Button>
        {state.savedAt && !pending && <span className="text-sm text-muted-foreground">{issue ? "Saved" : "Added"}</span>}
        {state.error && (
          <span role="alert" className="text-sm text-destructive">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}
