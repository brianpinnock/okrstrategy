"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/field";
import { closeObjectiveAction, type FormState } from "@/app/objectives/actions";

/** Grades and closes an objective with a short after-action review. */
export function CloseForm({
  objectiveId,
  suggested,
  kind,
  previous,
}: {
  objectiveId: string;
  suggested: number;
  kind: "committed" | "stretch";
  /** An earlier grade and review, if it was closed and reopened. */
  previous?: {
    finalScore: number | null;
    reviewWhatHappened: string | null;
    reviewWhy: string | null;
    reviewNextTime: string | null;
  };
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(closeObjectiveAction, {});
  const v = state.values;
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="objectiveId" value={objectiveId} />
      <div className="grid gap-1">
        <Field
          name="finalScore"
          label="Grade, 0 to 1"
          type="number"
          min={0}
          max={1}
          step={0.1}
          className="max-w-32"
          defaultValue={v?.finalScore ?? String(previous?.finalScore ?? suggested)}
          errors={state.fieldErrors?.finalScore}
          required
        />
        <span className="text-xs text-muted-foreground">
          Suggested from measured progress: {suggested.toFixed(1)}.{" "}
          {kind === "committed" ? "Must-hit: anything below 1.0 is a miss to explain." : "Stretch: about 0.7 is success."}
        </span>
      </div>
      <Field
        name="reviewWhatHappened"
        label="What happened, compared with what you intended?"
        multiline
        defaultValue={v?.reviewWhatHappened ?? previous?.reviewWhatHappened ?? ""}
        errors={state.fieldErrors?.reviewWhatHappened}
        required
      />
      <Field name="reviewWhy" label="Why?" multiline defaultValue={v?.reviewWhy ?? previous?.reviewWhy ?? ""} />
      <Field
        name="reviewNextTime"
        label="What will you do differently next time?"
        multiline
        defaultValue={v?.reviewNextTime ?? previous?.reviewNextTime ?? ""}
      />
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Closing…" : "Grade and close"}
        </Button>
      </div>
    </form>
  );
}
