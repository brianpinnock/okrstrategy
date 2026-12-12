"use client";

import { useActionState } from "react";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/app/objectives/actions";
import { saveVersionAction } from "@/app/strategy/history/actions";

/** Names and saves a frozen copy of the strategy as it stands now. */
export function SaveVersionForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(saveVersionAction, {});
  return (
    <form action={action} className="grid gap-3">
      <Field
        name="label"
        label="Name (optional)"
        placeholder="For example: After the planning day"
        maxLength={120}
        defaultValue={state.values?.label}
        errors={state.fieldErrors?.label}
      />
      <Field
        name="note"
        label="Why save it now? (optional)"
        multiline
        maxLength={2000}
        defaultValue={state.values?.note}
        errors={state.fieldErrors?.note}
      />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save this version"}
        </Button>
      </div>
    </form>
  );
}
