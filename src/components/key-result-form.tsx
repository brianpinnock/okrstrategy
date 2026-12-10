"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/field";
import { addKeyResultAction, type FormState } from "@/app/objectives/actions";

export function KeyResultForm({
  objectiveId,
  atLimit,
  limit,
}: {
  objectiveId: string;
  /** True when the objective already has as many key results as the limit allows. */
  atLimit: boolean;
  limit: number;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(addKeyResultAction, {});
  return (
    // Re-keying on each save clears the form.
    <form key={state.savedAt} action={action} className="grid gap-4">
      <input type="hidden" name="objectiveId" value={objectiveId} />
      <Field
        name="title"
        label="Key result"
        defaultValue={state.values?.title}
        placeholder="e.g. Sign 10 new managed security clients"
        errors={state.fieldErrors?.title}
        required
      />
      <div className="grid grid-cols-3 gap-3">
        <Field
          name="startValue"
          label="Start"
          type="number"
          step="any"
          defaultValue={state.values?.startValue ?? "0"}
          errors={state.fieldErrors?.startValue}
          required
        />
        <Field
          name="targetValue"
          label="Target"
          type="number"
          step="any"
          errors={state.fieldErrors?.targetValue}
          required
        />
        <Field
          name="unit"
          label="Unit"
          placeholder="clients"
          defaultValue={state.values?.unit}
          errors={state.fieldErrors?.unit} />
      </div>
      {atLimit && (
        <Field
          name="overrideReason"
          label={`This objective already has ${limit} key results. Why add another?`}
          multiline
          defaultValue={state.values?.overrideReason}
          errors={state.fieldErrors?.overrideReason}
          required
        />
      )}
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add key result"}
        </Button>
      </div>
    </form>
  );
}
