"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/field";
import { saveStrategyAction, type FormState } from "@/app/objectives/actions";
import { type ElementKind, type ElementRow, elementKinds } from "@/lib/strategy";

export type StrategyValues = {
  diagnosis: string | null;
  crux: string | null;
  guidingPolicy: string | null;
  aspiration: string | null;
  economicEngine: string | null;
  economicEngineWhy: string | null;
};

type Lists = Record<ElementKind, ElementRow[]>;

/** An editable, reorderable list of strategy elements that keeps each row's id. */
function ListEditor({
  kind,
  rows,
  onChange,
}: {
  kind: ElementKind;
  rows: ElementRow[];
  onChange: (rows: ElementRow[]) => void;
}) {
  const meta = elementKinds[kind];
  function move(from: number, to: number) {
    const next = [...rows];
    const [row] = next.splice(from, 1);
    next.splice(to, 0, row);
    onChange(next);
  }
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">{meta.label}</legend>
      <p className="text-xs text-muted-foreground">{meta.hint}</p>
      {rows.map((row, i) => (
        <div key={row.id ?? `new-${i}`} className="flex items-center gap-1">
          <Label htmlFor={`${kind}-${i}`} className="sr-only">
            {meta.singular} {i + 1}
          </Label>
          <Input
            id={`${kind}-${i}`}
            value={row.text}
            onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, text: e.target.value } : r)))}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Move ${meta.singular.toLowerCase()} ${i + 1} up`}
            disabled={i === 0}
            onClick={() => move(i, i - 1)}
          >
            <ArrowUp />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Move ${meta.singular.toLowerCase()} ${i + 1} down`}
            disabled={i === rows.length - 1}
            onClick={() => move(i, i + 1)}
          >
            <ArrowDown />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove ${meta.singular.toLowerCase()} ${i + 1}`}
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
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
          disabled={rows.length >= meta.max}
          onClick={() => onChange([...rows, { text: "" }])}
        >
          Add {meta.singular.toLowerCase()}
        </Button>
      </div>
    </fieldset>
  );
}

function Section({ title, credit, children }: { title: string; credit: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 border-t pt-5 first:border-t-0 first:pt-0">
      <div>
        <h2 className="font-medium">{title}</h2>
        <p className="text-xs text-muted-foreground">{credit}</p>
      </div>
      {children}
    </section>
  );
}

export function StrategyForm({
  strategy,
  lists: initialLists,
}: {
  strategy: StrategyValues | null;
  lists: Lists;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveStrategyAction, {});
  const [lists, setLists] = useState<Lists>(initialLists);
  const v = state.values;
  const text = (name: keyof StrategyValues) => v?.[name] ?? strategy?.[name] ?? "";
  const list = (kind: ElementKind) => (
    <ListEditor kind={kind} rows={lists[kind]} onChange={(rows) => setLists((l) => ({ ...l, [kind]: rows }))} />
  );

  return (
    <form action={action} className="grid gap-6">
      <Section
        title="The challenge and your approach"
        credit="After Richard Rumelt, Good Strategy/Bad Strategy (2011) and The Crux (2022)"
      >
        <Field
          name="diagnosis"
          label="Diagnosis: what is going on?"
          multiline
          placeholder="The challenge you face, in plain words. Not a goal."
          defaultValue={text("diagnosis")}
          errors={state.fieldErrors?.diagnosis}
        />
        <Field
          name="crux"
          label="The crux: which part matters most and can be tackled now?"
          multiline
          defaultValue={text("crux")}
          errors={state.fieldErrors?.crux}
        />
        <Field
          name="guidingPolicy"
          label="Guiding policy: how will you deal with it, and what does that rule out?"
          multiline
          defaultValue={text("guidingPolicy")}
          errors={state.fieldErrors?.guidingPolicy}
        />
        {list("coherent_action")}
      </Section>

      <Section
        title="Strategic choices"
        credit="After A.G. Lafley and Roger Martin, Playing to Win (2013)"
      >
        <Field
          name="aspiration"
          label="Winning aspiration: what does winning look like?"
          multiline
          defaultValue={text("aspiration")}
          errors={state.fieldErrors?.aspiration}
        />
        {list("where_to_play")}
        {list("how_to_win")}
        {list("capability")}
        {list("management_system")}
      </Section>

      <Section
        title="Economic engine and momentum loop"
        credit="After Jim Collins, Good to Great (2001)"
      >
        <div className="grid gap-1.5">
          <Label htmlFor="field-economicEngine">Economic engine: profit per…</Label>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Profit per</span>
            <Input
              id="field-economicEngine"
              name="economicEngine"
              placeholder="client, site, engineer"
              className="max-w-60"
              maxLength={80}
              defaultValue={text("economicEngine")}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            The one denominator that, if it rose, would do most for your economics.
          </p>
        </div>
        <Field
          name="economicEngineWhy"
          label="Why that denominator?"
          multiline
          defaultValue={text("economicEngineWhy")}
          errors={state.fieldErrors?.economicEngineWhy}
        />
        {list("momentum_step")}
      </Section>

      <input type="hidden" name="lists" value={JSON.stringify(lists)} />
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save strategy"}
        </Button>
      </div>
    </form>
  );
}
