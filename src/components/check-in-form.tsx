"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/field";
import { addCheckInAction, type FormState } from "@/app/objectives/actions";

export function CheckInForm({
  keyResultId,
  currentValue,
}: {
  keyResultId: string;
  currentValue: number;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(addCheckInAction, {});
  return (
    <form key={state.savedAt} action={action} className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end">
      <input type="hidden" name="keyResultId" value={keyResultId} />
      <Field
        name="value"
        label="New value"
        type="number"
        step="any"
        defaultValue={state.values?.value ?? String(currentValue)}
        errors={state.fieldErrors?.value}
        required
      />
      <Field
        name="confidence"
        label="Confidence (1–10)"
        type="number"
        min={1}
        max={10}
        defaultValue={state.values?.confidence ?? "7"}
        errors={state.fieldErrors?.confidence}
        required
      />
      <Field
        name="note"
        label="Note (optional)"
        defaultValue={state.values?.note}
        errors={state.fieldErrors?.note} />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Check in"}
      </Button>
      {state.error && <p className="text-sm text-destructive sm:col-span-4">{state.error}</p>}
    </form>
  );
}
