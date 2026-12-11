"use client";

import { Check, Plus, Sparkles } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/field";
import type { FormState } from "@/app/objectives/actions";
import {
  type SuggestAssumptionsResult,
  acceptSuggestionAction,
  saveAssumptionAction,
  setAssumptionStatusAction,
  suggestAssumptionsAction,
} from "@/app/assumptions/actions";
import { type AssumptionConfidence, type AssumptionStatus, confidenceLabel } from "@/lib/assumption";

const select = "h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm";

export type AssumptionFormValues = {
  statement: string;
  why: string;
  link: string;
  ownerId: string;
  testPlan: string;
  confidence: string;
  reviewOn: string;
  kpiId: string;
  tripwireWhen: string;
  tripwireValue: string;
};

export function AssumptionForm({
  assumptionId,
  initial,
  elements,
  objectives,
  kpis,
  members,
  today,
}: {
  assumptionId?: string;
  initial?: Partial<AssumptionFormValues>;
  /** Strategy elements, grouped by the part of the strategy they belong to. */
  elements: { group: string; items: { id: string; text: string }[] }[];
  objectives: { id: string; title: string; period: string }[];
  kpis: { id: string; name: string; unit: string | null }[];
  members: { id: string; name: string }[];
  today: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveAssumptionAction, {});
  const v = state.values;
  const value = (key: keyof AssumptionFormValues) => (v ? (v[key] ?? "") : (initial?.[key] ?? ""));
  const errors = state.fieldErrors ?? {};
  const [kpiId, setKpiId] = useState(value("kpiId"));
  const unit = kpis.find((k) => k.id === kpiId)?.unit;

  return (
    <form action={action} className="grid gap-4" key={state.savedAt}>
      {assumptionId && <input type="hidden" name="assumptionId" value={assumptionId} />}
      <Field
        name="statement"
        label="What would have to be true?"
        placeholder="e.g. Commuters will pay a monthly fee to skip the wait"
        defaultValue={value("statement")}
        errors={errors.statement}
        required
      />
      <Field
        name="why"
        label="Why it matters (optional)"
        multiline
        placeholder="What breaks in the strategy if this turns out to be false"
        defaultValue={value("why")}
        errors={errors.why}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="assumption-link">Sits behind</Label>
          <select id="assumption-link" name="link" defaultValue={value("link")} className={select}>
            <option value="">The strategy as a whole</option>
            {elements.map((g) => (
              <optgroup key={g.group} label={g.group}>
                {g.items.map((e) => (
                  <option key={e.id} value={`e:${e.id}`}>
                    {e.text}
                  </option>
                ))}
              </optgroup>
            ))}
            {objectives.length > 0 && (
              <optgroup label="Objectives">
                {objectives.map((o) => (
                  <option key={o.id} value={`o:${o.id}`}>
                    {o.period} · {o.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="assumption-ownerId">Owner</Label>
          <select id="assumption-ownerId" name="ownerId" defaultValue={value("ownerId")} className={select}>
            <option value="">Nobody yet</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Field
        name="testPlan"
        label="How will you test it? (optional)"
        multiline
        placeholder="The cheapest, quickest test, or the evidence that would settle it"
        defaultValue={value("testPlan")}
        errors={errors.testPlan}
      />
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">What does the evidence say so far?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(confidenceLabel) as AssumptionConfidence[]).map((c) => (
            <label key={c} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="confidence"
                value={c}
                defaultChecked={(value("confidence") || "untested") === c}
                className="mt-1"
              />
              <span>
                <span className="font-medium">{confidenceLabel[c].label}</span>
                <span className="block text-muted-foreground">{confidenceLabel[c].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="grid gap-2 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Tripwire (optional)</legend>
        <p className="text-sm text-muted-foreground">
          Pick a KPI and the reading that would say this may no longer hold. Decide it now, so nobody has to argue about
          it later.
        </p>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="grid gap-1.5">
            <Label htmlFor="assumption-kpiId">Alert when</Label>
            <select
              id="assumption-kpiId"
              name="kpiId"
              defaultValue={value("kpiId")}
              onChange={(e) => setKpiId(e.target.value)}
              className={select}
            >
              <option value="">No tripwire</option>
              {kpis.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="assumption-tripwireWhen">goes</Label>
            <select id="assumption-tripwireWhen" name="tripwireWhen" defaultValue={value("tripwireWhen")} className={select}>
              <option value="">Pick one</option>
              <option value="below">below</option>
              <option value="above">above</option>
            </select>
          </div>
          <Field
            name="tripwireValue"
            label={unit ? `this value (${unit})` : "this value"}
            type="number"
            step="any"
            inputMode="decimal"
            defaultValue={value("tripwireValue")}
            errors={errors.tripwireValue}
          />
        </div>
      </fieldset>
      <Field
        name="reviewOn"
        label="Look at it again on (optional)"
        type="date"
        min={assumptionId ? undefined : today}
        defaultValue={value("reviewOn")}
        errors={errors.reviewOn}
        className="sm:max-w-xs"
      />
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : assumptionId ? "Save changes" : "Add assumption"}
        </Button>
        {state.savedAt && !pending && <span className="text-sm text-muted-foreground">Saved</span>}
      </div>
    </form>
  );
}

const verdicts: { status: Exclude<AssumptionStatus, "open">; label: string; hint: string }[] = [
  { status: "confirmed", label: "Confirmed", hint: "The evidence says it is true" },
  { status: "disproved", label: "Disproved", hint: "The evidence says it is false: revisit the choice behind it" },
  { status: "retired", label: "Retired", hint: "No longer matters, for example the choice was dropped" },
];

/** Settle an open assumption with a note on what showed it, or reopen a settled one. */
export function ResolveAssumptionForm({
  assumptionId,
  kpiId,
  status,
}: {
  assumptionId: string;
  kpiId: string | null;
  status: AssumptionStatus;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(setAssumptionStatusAction, {});
  const errors = state.fieldErrors ?? {};
  const hidden = (
    <>
      <input type="hidden" name="assumptionId" value={assumptionId} />
      <input type="hidden" name="kpiId" value={kpiId ?? ""} />
    </>
  );

  if (status !== "open") {
    return (
      <form action={action}>
        {hidden}
        <input type="hidden" name="status" value="open" />
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          Reopen
        </Button>
      </form>
    );
  }

  return (
    <form action={action} className="grid gap-3" key={state.savedAt}>
      {hidden}
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">What happened?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {verdicts.map((v) => (
            <label key={v.status} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="status"
                value={v.status}
                defaultChecked={(state.values?.status ?? "confirmed") === v.status}
                className="mt-1"
              />
              <span>
                <span className="font-medium">{v.label}</span>
                <span className="block text-muted-foreground">{v.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        name="note"
        label="What showed it?"
        multiline
        placeholder="e.g. 40 of the first 50 riders we asked signed up at the full price"
        defaultValue={state.values?.note}
        errors={errors.note}
      />
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Saving…" : "Settle this assumption"}
        </Button>
      </div>
    </form>
  );
}

type Suggestion = NonNullable<SuggestAssumptionsResult["suggestions"]>[number];

/** Asks Grok for what would have to be true, and lets the user add each one to the register. */
export function SuggestAssumptions() {
  const [result, setResult] = useState<SuggestAssumptionsResult | null>(null);
  const [asking, startAsking] = useTransition();
  const [added, setAdded] = useState<Record<number, string>>({});
  const [adding, setAdding] = useState<number | null>(null);
  const [addError, setAddError] = useState<string | null>(null);

  function ask() {
    startAsking(async () => {
      setAdded({});
      setAddError(null);
      setResult(await suggestAssumptionsAction());
    });
  }

  async function accept(i: number, s: Suggestion) {
    setAdding(i);
    setAddError(null);
    const r = await acceptSuggestionAction(s);
    setAdding(null);
    if (r.id) setAdded((prev) => ({ ...prev, [i]: r.id! }));
    else setAddError(r.error ?? "That suggestion couldn't be added");
  }

  return (
    <div className="grid gap-3">
      <div>
        <Button type="button" variant="outline" onClick={ask} disabled={asking}>
          <Sparkles data-icon="inline-start" />
          {asking ? "Reading your strategy…" : result?.suggestions ? "Suggest more with Grok" : "Suggest assumptions with Grok"}
        </Button>
      </div>
      {result?.error && (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      )}
      {result?.suggestions && (
        <div className="grid gap-2" aria-live="polite">
          {result.suggestions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Grok had nothing new to add to your list.</p>
          ) : (
            <ol className="grid gap-2">
              {result.suggestions.map((s, i) => (
                <li key={i} className="grid gap-2 rounded-lg border bg-background p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                  <div className="grid min-w-0 gap-1">
                    <span className="font-medium">{s.statement}</span>
                    {s.why && <span className="text-muted-foreground">Why it matters: {s.why}</span>}
                    {s.test && <span className="text-muted-foreground">Test: {s.test}</span>}
                  </div>
                  {added[i] ? (
                    <Link href={`/assumptions/${added[i]}`} className="inline-flex items-center gap-1 text-sm underline">
                      <Check className="size-4" aria-hidden /> Added · open
                    </Link>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => accept(i, s)}
                      disabled={adding !== null}
                      className="justify-self-start"
                    >
                      <Plus data-icon="inline-start" />
                      {adding === i ? "Adding…" : "Add to register"}
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          )}
          {addError && (
            <p role="alert" className="text-sm text-destructive">
              {addError}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Grok can be wrong. Add only the ones that are real bets for you; each is added as untested, with you as owner.
          </p>
        </div>
      )}
    </div>
  );
}
