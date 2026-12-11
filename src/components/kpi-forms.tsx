"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/field";
import type { FormState } from "@/app/objectives/actions";
import { addReadingAction, saveKpiAction } from "@/app/kpis/actions";

export type KpiFormValues = {
  name: string;
  description: string;
  unit: string;
  direction: "up" | "down";
  target: string;
  threshold: string;
  frequency: "weekly" | "monthly" | "quarterly";
  elementId: string;
  isEngine: boolean;
  teamId: string;
  ownerId: string;
};

export type ElementOption = { id: string; group: string; text: string };

const select = "h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm";

export function KpiForm({
  kpiId,
  initial,
  elements,
  engine,
  teams,
  members,
  currentUserId,
}: {
  kpiId?: string;
  initial?: KpiFormValues;
  elements: ElementOption[];
  teams: { id: string; name: string }[];
  members: { id: string; name: string }[];
  currentUserId: string;
  /** The economic engine's denominator, if the strategy has one. */
  engine: string | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveKpiAction, {});
  const v = state.values;
  const value = (key: keyof KpiFormValues) => (v ? (v[key] ?? "") : String(initial?.[key] ?? ""));
  const direction = v?.direction ?? initial?.direction ?? "up";
  const isEngine = v ? v.isEngine === "on" : Boolean(initial?.isEngine);
  const errors = state.fieldErrors ?? {};
  const groups = [...new Set(elements.map((e) => e.group))];

  return (
    <form action={action} className="grid gap-4" key={state.savedAt}>
      {kpiId && <input type="hidden" name="kpiId" value={kpiId} />}
      <Field
        name="name"
        label="Name"
        placeholder="e.g. Monthly recurring revenue"
        defaultValue={value("name")}
        errors={errors.name}
        required
      />
      <Field
        name="description"
        label="How it is measured (optional)"
        multiline
        placeholder="Where the number comes from, so anyone can read it the same way"
        defaultValue={value("description")}
        errors={errors.description}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field name="unit" label="Unit (optional)" placeholder="%, R, clients" defaultValue={value("unit")} errors={errors.unit} />
        <div className="grid gap-1.5">
          <Label htmlFor="frequency">Read it</Label>
          <select id="frequency" name="frequency" defaultValue={value("frequency") || "monthly"} className={select}>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
          </select>
        </div>
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Better when</legend>
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-1.5">
              <input type="radio" name="direction" value="up" defaultChecked={direction === "up"} /> Higher
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" name="direction" value="down" defaultChecked={direction === "down"} /> Lower
            </label>
          </div>
        </fieldset>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="target"
          label="Target (optional)"
          inputMode="decimal"
          placeholder="The value to reach or hold"
          defaultValue={value("target")}
          errors={errors.target}
        />
        <Field
          name="threshold"
          label="Threshold (optional)"
          inputMode="decimal"
          placeholder="Worst value that is still acceptable"
          defaultValue={value("threshold")}
          errors={errors.threshold}
        />
      </div>
      <p className="-mt-2 text-sm text-muted-foreground">
        Between the threshold and the target the KPI shows &ldquo;Watch&rdquo;. Past the threshold, or
        short of the target when there is no threshold, it shows &ldquo;Off target&rdquo;.
      </p>
      <div className="grid gap-1.5">
        <Label htmlFor="elementId">Tracks which part of the strategy? (optional)</Label>
        <select id="elementId" name="elementId" defaultValue={value("elementId")} className={select}>
          <option value="">None</option>
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {elements
                .filter((e) => e.group === group)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.text}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
      {(teams.length > 0 || members.length > 1) && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="kpi-teamId">Team</Label>
            <select id="kpi-teamId" name="teamId" defaultValue={value("teamId")} className={select}>
              <option value="">Whole workspace</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="kpi-ownerId">Owner</Label>
            <select id="kpi-ownerId" name="ownerId" defaultValue={value("ownerId") || currentUserId} className={select}>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      {engine && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="isEngine" defaultChecked={isEngine} className="mt-0.5" />
          <span>
            This KPI measures the economic engine: <span className="font-medium">profit per {engine}</span>
          </span>
        </label>
      )}
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : kpiId ? "Save changes" : "Add KPI"}
        </Button>
        {state.savedAt && !pending && <span className="text-sm text-muted-foreground">Saved</span>}
      </div>
    </form>
  );
}

export function ReadingForm({ kpiId, today, unit }: { kpiId: string; today: string; unit: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addReadingAction, {});
  const errors = state.fieldErrors ?? {};
  return (
    <form
      key={state.savedAt}
      action={action}
      className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-start"
    >
      <input type="hidden" name="kpiId" value={kpiId} />
      <Field
        name="value"
        label={unit ? `Value (${unit})` : "Value"}
        inputMode="decimal"
        defaultValue={state.values?.value}
        errors={errors.value}
        required
      />
      <Field name="readOn" label="For date" type="date" defaultValue={state.values?.readOn ?? today} max={today} errors={errors.readOn} required />
      <Field name="note" label="Note (optional)" defaultValue={state.values?.note} errors={errors.note} />
      <Button type="submit" disabled={pending} className="sm:mt-6">
        {pending ? "Saving…" : "Record"}
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-4">
          {state.error}
        </p>
      )}
    </form>
  );
}
