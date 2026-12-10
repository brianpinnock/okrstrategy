"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/field";
import type { FormState } from "@/app/objectives/actions";
import { addActionAction, carryOverAction, saveWeekReviewAction } from "@/app/week/actions";

export type KeyResultOption = { id: string; label: string };

export function AddActionForm({ week, keyResults }: { week: string; keyResults: KeyResultOption[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addActionAction, {});
  return (
    <form
      key={state.savedAt}
      action={action}
      className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_auto] sm:items-end"
    >
      <input type="hidden" name="week" value={week} />
      <Field
        name="text"
        label="Action"
        placeholder="e.g. Call the three biggest prospects"
        defaultValue={state.values?.text}
        errors={state.fieldErrors?.text}
        required
      />
      <div className="grid min-w-0 gap-1.5">
        <Label htmlFor="keyResultId">Moves which key result?</Label>
        <select
          id="keyResultId"
          name="keyResultId"
          defaultValue={state.values?.keyResultId ?? ""}
          className="h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm"
        >
          <option value="">None</option>
          {keyResults.map((kr) => (
            <option key={kr.id} value={kr.id}>
              {kr.label}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Adding…" : "Add"}
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-3">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function CarryOverButton({ actionId }: { actionId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(carryOverAction, {});
  return (
    <form action={action} className="contents">
      <input type="hidden" name="actionId" value={actionId} />
      <Button type="submit" variant="ghost" size="sm" disabled={pending}>
        Move to next week
      </Button>
      {state.error && (
        <span role="alert" className="text-xs text-destructive">
          {state.error}
        </span>
      )}
    </form>
  );
}

export function WeekReviewForm({
  week,
  review,
}: {
  week: string;
  review: { wins: string | null; learned: string | null } | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveWeekReviewAction, {});
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="week" value={week} />
      <Field
        name="wins"
        label="Other wins this week"
        multiline
        placeholder="Anything worth celebrating that wasn't on the plan"
        defaultValue={review?.wins ?? ""}
      />
      <Field
        name="learned"
        label="What got in the way, and what will you change next week?"
        multiline
        defaultValue={review?.learned ?? ""}
      />
      <div className="flex items-center gap-3">
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Saving…" : "Save review"}
        </Button>
        {state.savedAt && !pending && <span className="text-sm text-muted-foreground">Saved</span>}
      </div>
    </form>
  );
}
