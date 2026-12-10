"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/field";
import { createObjectiveAction, type FormState } from "@/app/objectives/actions";

export function ObjectiveForm({ defaultPeriod }: { defaultPeriod: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createObjectiveAction, {});
  return (
    <form action={action} className="grid gap-4">
      <Field
        name="title"
        label="Objective"
        defaultValue={state.values?.title}
        placeholder="e.g. Become the go-to security partner for mid-size firms"
        errors={state.fieldErrors?.title}
        required
      />
      <Field
        name="description"
        label="Why it matters (optional)"
        multiline
        defaultValue={state.values?.description}
        errors={state.fieldErrors?.description}
      />
      <Field
        name="period"
        label="Quarter"
        defaultValue={state.values?.period ?? defaultPeriod}
        placeholder="2027-Q1"
        errors={state.fieldErrors?.period}
        className="max-w-40"
        required
      />
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Create objective"}
        </Button>
      </div>
    </form>
  );
}
