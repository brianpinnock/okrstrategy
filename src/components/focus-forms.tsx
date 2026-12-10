"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/field";
import { ScoreFields } from "@/components/score-fields";
import {
  activateAction,
  createNotDoingAction,
  parkAction,
  updateScoresAction,
  type ActivateState,
  type FormState,
} from "@/app/objectives/actions";

function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

/**
 * Turns a candidate into an active objective. The server decides which
 * questions to ask; the page passes the ones it already knows about so they
 * show from the start.
 */
export function ActivateForm({
  objectiveId,
  defaultPeriod,
  periodLabel,
  initial,
}: {
  objectiveId: string;
  defaultPeriod: string;
  /** "Quarter" or "Year", to match the level. */
  periodLabel: string;
  initial: ActivateState;
}) {
  const [state, action, pending] = useActionState(activateAction, initial);
  // Radios stay uncontrolled so React's reset after each submit restores the last answer;
  // this only tracks the answer to show or hide the reason box.
  const [replaces, setReplaces] = useState(state.values?.replaces ?? "");
  // Fall back to what the page knows, so the questions stay visible after an unrelated error.
  const ask = state.askWhatItReplaces ?? initial.askWhatItReplaces;
  const askOverride = state.askOverride ?? initial.askOverride;

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="objectiveId" value={objectiveId} />
      <Field
        name="period"
        label={periodLabel}
        defaultValue={state.values?.period ?? defaultPeriod}
        errors={state.fieldErrors?.period}
        className="max-w-40"
        required
      />

      {ask && ask.length > 0 && (
        <fieldset className="grid gap-2 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
          <legend className="px-1 text-sm font-medium">What does this replace?</legend>
          <p className="text-sm text-muted-foreground">
            The {periodLabel.toLowerCase()} is under way. Adding something new usually means something else stops.
            Pick the objective this replaces and it moves to your Not doing list.
          </p>
          {ask.map((o) => (
            <label key={o.id} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="replaces"
                value={o.id}
                required
                defaultChecked={state.values?.replaces === o.id}
                onChange={() => setReplaces(o.id)}
              />
              {o.title}
            </label>
          ))}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="replaces"
              value="none"
              defaultChecked={state.values?.replaces === "none"}
              onChange={() => setReplaces("none")}
            />
            Nothing. Add it on top.
          </label>
          {replaces === "none" && (
            <div className="grid gap-1.5">
              <Label htmlFor="addedReason">Why is it worth adding on top?</Label>
              <Textarea
                id="addedReason"
                name="addedReason"
                defaultValue={state.values?.addedReason}
                required
              />
            </div>
          )}
        </fieldset>
      )}

      {askOverride && (
        <div className="grid gap-1.5 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
          <Label htmlFor="overrideReason">
            This makes {askOverride.count} active {periodLabel === "Year" ? "annual goals this year" : "objectives this quarter"}. The limit is{" "}
            {askOverride.limit}. Why go over it?
            {ask && ask.length > 0 && " (Not needed if it replaces something.)"}
          </Label>
          <Textarea
            id="overrideReason"
            name="overrideReason"
            defaultValue={state.values?.overrideReason}
          />
          <p className="text-xs text-muted-foreground">
            Your reason is kept with the objective, so you can look back on it at the end of the quarter.
          </p>
        </div>
      )}

      <FormError message={state.error} />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Activating…" : "Make it an active objective"}
        </Button>
      </div>
    </form>
  );
}

/** Moves a goal to the "Not doing" list, with a reason. */
export function ParkForm({ objectiveId, label }: { objectiveId: string; label: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(parkAction, {});
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="objectiveId" value={objectiveId} />
      <Field
        name="reason"
        label="Why are you not doing it?"
        multiline
        placeholder="e.g. Good idea, wrong quarter: the team is full until the new hire starts"
        defaultValue={state.values?.reason}
        errors={state.fieldErrors?.reason}
        required
      />
      <div>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Moving…" : label}
        </Button>
      </div>
    </form>
  );
}

/** Adds something straight to the "Not doing" list. */
export function NotDoingForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createNotDoingAction, {});
  return (
    <form key={state.savedAt} action={action} className="grid gap-3">
      <Field
        name="title"
        label="What you're not doing"
        placeholder="e.g. Launch in a second city"
        defaultValue={state.values?.title}
        errors={state.fieldErrors?.title}
        required
      />
      <Field
        name="reason"
        label="Why not"
        multiline
        defaultValue={state.values?.reason}
        errors={state.fieldErrors?.reason}
        required
      />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add to Not doing"}
        </Button>
      </div>
    </form>
  );
}

/** Re-scores a candidate. */
export function ScoresForm({
  objectiveId,
  scores,
}: {
  objectiveId: string;
  scores: { impact: number | null; confidence: number | null; effort: number | null };
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateScoresAction, {});
  return (
    <form key={state.savedAt} action={action} className="grid gap-3">
      <input type="hidden" name="objectiveId" value={objectiveId} />
      <ScoreFields errors={state.fieldErrors} values={state.values} defaults={scores} />
      <div>
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save scores"}
        </Button>
      </div>
    </form>
  );
}
