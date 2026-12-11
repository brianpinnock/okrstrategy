"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type FormState, saveHorizonTargetAction } from "@/app/objectives/actions";
import { type Mix, horizonInfo, horizons } from "@/lib/horizon";

/** Three whole percentages that must add up to 100, with a running total. */
export function HorizonTargetForm({ target, isDefault }: { target: Mix; isDefault: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveHorizonTargetAction, {});
  // Start the fields again whenever the saved target changes.
  const key = horizons.map((h) => target[h]).join("-");
  return (
    <form action={action} className="grid gap-3">
      <Fields key={key} target={target} typed={state.error ? state.values : undefined} />
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          Save target
        </Button>
        {!isDefault && (
          <Button type="submit" name="useDefault" value="1" variant="ghost" size="sm" disabled={pending} formNoValidate>
            Back to 70/20/10
          </Button>
        )}
        {state.savedAt && !pending && <span className="text-sm text-muted-foreground">Saved</span>}
      </div>
    </form>
  );
}

function Fields({ target, typed }: { target: Mix; typed?: Record<string, string> }) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(horizons.map((h) => [h, typed?.[h] ?? String(target[h])])),
  );
  const sum = horizons.reduce((n, h) => n + (Number(values[h]) || 0), 0);
  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:max-w-md">
        {horizons.map((h) => (
          <label key={h} className="grid gap-1 text-sm">
            <span className="font-medium">{horizonInfo[h].label}</span>
            <span className="flex items-center gap-1">
              <Input
                name={h}
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                required
                defaultValue={values[h]}
                onChange={(e) => setValues((v) => ({ ...v, [h]: e.target.value }))}
                className="w-full"
              />
              <span className="text-muted-foreground">%</span>
            </span>
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        Total {sum}%{sum !== 100 && " · must be 100%"}
      </p>
    </>
  );
}
