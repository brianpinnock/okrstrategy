"use client";

import { Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/field";
import { saveIdentityAction, type FormState } from "@/app/objectives/actions";

type ValueRow = { name: string; behaviours: string };

export function IdentityForm({
  identity,
  values: initialValues,
}: {
  identity: {
    purpose: string | null;
    longTermGoal: string | null;
    longTermYear: number | null;
    vividDescription: string | null;
  } | null;
  values: ValueRow[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveIdentityAction, {});
  const [values, setValues] = useState<ValueRow[]>(initialValues);
  const v = state.values;

  function update(index: number, change: Partial<ValueRow>) {
    setValues((rows) => rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  }

  return (
    <form action={action} className="grid gap-5">
      <Field
        name="purpose"
        label="Purpose"
        multiline
        placeholder="Why you exist, beyond making money"
        defaultValue={v?.purpose ?? identity?.purpose ?? ""}
        errors={state.fieldErrors?.purpose}
      />

      <fieldset className="grid gap-3">
        <legend className="mb-1 text-sm font-medium">Core values</legend>
        <p className="text-xs text-muted-foreground">
          A few values you would keep even if they cost you, each with the behaviours that show it.
        </p>
        {values.map((row, i) => (
          <div key={i} className="grid grid-cols-[1fr_auto] gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
            <div className="grid gap-1">
              <Label htmlFor={`value-${i}-name`} className="text-xs">
                Value
              </Label>
              <Input
                id={`value-${i}-name`}
                value={row.name}
                onChange={(e) => update(i, { name: e.target.value })}
              />
            </div>
            <div className="col-span-2 grid gap-1 sm:col-span-1">
              <Label htmlFor={`value-${i}-behaviours`} className="text-xs">
                What it looks like in practice
              </Label>
              <Input
                id={`value-${i}-behaviours`}
                value={row.behaviours}
                onChange={(e) => update(i, { behaviours: e.target.value })}
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove value ${i + 1}`}
              onClick={() => setValues((rows) => rows.filter((_, j) => j !== i))}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={values.length >= 10}
            onClick={() => setValues((rows) => [...rows, { name: "", behaviours: "" }])}
          >
            Add a value
          </Button>
        </div>
        <input type="hidden" name="values" value={JSON.stringify(values)} />
      </fieldset>

      <Field
        name="longTermGoal"
        label="Long-term goal"
        multiline
        placeholder="A bold goal 10 to 25 years out"
        defaultValue={v?.longTermGoal ?? identity?.longTermGoal ?? ""}
        errors={state.fieldErrors?.longTermGoal}
      />
      <Field
        name="longTermYear"
        label="By which year?"
        type="number"
        placeholder="2040"
        className="max-w-40"
        defaultValue={v?.longTermYear ?? identity?.longTermYear ?? ""}
        errors={state.fieldErrors?.longTermYear}
      />
      <Field
        name="vividDescription"
        label="What it will look like when you get there"
        multiline
        defaultValue={v?.vividDescription ?? identity?.vividDescription ?? ""}
        errors={state.fieldErrors?.vividDescription}
      />

      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
