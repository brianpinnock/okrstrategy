"use client";

import { Sparkles } from "lucide-react";
import { useActionState, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/field";
import type { FormState, ReviewResult } from "@/app/objectives/actions";
import {
  createPremortemAction,
  reviewStrategyAction,
  saveRiskAction,
  scoreRisksAction,
  suggestReasonsAction,
} from "@/app/risks/actions";
import { PREMORTEM_REASON_LIMIT, impactLabel, likelihoodLabel, responseLabel, type RiskResponse } from "@/lib/risk";

const select = "h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
const scale = [1, 2, 3, 4, 5];

export type RiskFormValues = {
  title: string;
  detail: string;
  objectiveId: string;
  ownerId: string;
  likelihood: string;
  impact: string;
  response: string;
  mitigation: string;
  reviewOn: string;
};

function ScaleSelect({
  id,
  name,
  labels,
  defaultValue,
  className = select,
  ariaLabel,
  empty = "Not scored",
}: {
  empty?: string;
  id?: string;
  name: string;
  labels: Record<number, string>;
  defaultValue: string;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <select id={id} name={name} defaultValue={defaultValue} className={className} aria-label={ariaLabel}>
      <option value="">{empty}</option>
      {scale.map((n) => (
        <option key={n} value={n}>
          {n} · {labels[n]}
        </option>
      ))}
    </select>
  );
}

export function RiskForm({
  riskId,
  initial,
  objectives,
  members,
  today,
}: {
  riskId?: string;
  initial?: Partial<RiskFormValues>;
  objectives: { id: string; title: string; period: string }[];
  members: { id: string; name: string }[];
  today: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveRiskAction, {});
  const v = state.values;
  const value = (key: keyof RiskFormValues) => (v ? (v[key] ?? "") : (initial?.[key] ?? ""));
  const errors = state.fieldErrors ?? {};

  return (
    <form action={action} className="grid gap-4" key={state.savedAt}>
      {riskId && <input type="hidden" name="riskId" value={riskId} />}
      <Field
        name="title"
        label="What could go wrong?"
        placeholder="e.g. The new hire starts too late to run the pilot"
        defaultValue={value("title")}
        errors={errors.title}
        required
      />
      <Field
        name="detail"
        label="Cause and effect (optional)"
        multiline
        placeholder="What would cause it, and what would happen to the goal if it did"
        defaultValue={value("detail")}
        errors={errors.detail}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="risk-objectiveId">Threatens</Label>
          <select id="risk-objectiveId" name="objectiveId" defaultValue={value("objectiveId")} className={select}>
            <option value="">The strategy as a whole</option>
            {objectives.map((o) => (
              <option key={o.id} value={o.id}>
                {o.period} · {o.title}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="risk-ownerId">Owner</Label>
          <select id="risk-ownerId" name="ownerId" defaultValue={value("ownerId")} className={select}>
            <option value="">Nobody yet</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="risk-likelihood">How likely?</Label>
          <ScaleSelect id="risk-likelihood" name="likelihood" labels={likelihoodLabel} defaultValue={value("likelihood")} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="risk-impact">How bad if it happens?</Label>
          <ScaleSelect id="risk-impact" name="impact" labels={impactLabel} defaultValue={value("impact")} />
        </div>
      </div>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Response</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(responseLabel) as RiskResponse[]).map((r) => (
            <label key={r} className="flex items-start gap-2 text-sm">
              <input type="radio" name="response" value={r} defaultChecked={value("response") === r} className="mt-1" />
              <span>
                <span className="font-medium">{responseLabel[r].label}</span>
                <span className="block text-muted-foreground">{responseLabel[r].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        name="mitigation"
        label="Plan (optional)"
        multiline
        placeholder="What is being done about it, by when"
        defaultValue={value("mitigation")}
        errors={errors.mitigation}
      />
      <Field
        name="reviewOn"
        label="Look at it again on (optional)"
        type="date"
        min={riskId ? undefined : today}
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
          {pending ? "Saving…" : riskId ? "Save changes" : "Add risk"}
        </Button>
        {state.savedAt && !pending && <span className="text-sm text-muted-foreground">Saved</span>}
      </div>
    </form>
  );
}

/** Write the reasons the objective failed, one per line, with optional suggestions from Grok. */
export function PremortemForm({
  objectiveId,
  period,
  grokEnabled,
}: {
  objectiveId: string;
  period: string;
  grokEnabled: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(createPremortemAction, {});
  const errors = state.fieldErrors ?? {};
  const reasonsRef = useRef<HTMLTextAreaElement>(null);
  const [suggesting, startSuggesting] = useTransition();
  const [note, setNote] = useState<{ error?: string; added?: number } | null>(null);

  function suggest() {
    const box = reasonsRef.current;
    if (!box) return;
    startSuggesting(async () => {
      const result = await suggestReasonsAction(objectiveId, box.value);
      if (result.error || !result.reasons) {
        setNote({ error: result.error ?? "No suggestions came back." });
        return;
      }
      const current = box.value.replace(/\s+$/, "");
      box.value = [current, ...result.reasons].filter(Boolean).join("\n");
      setNote({ added: result.reasons.length });
    });
  }

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="objectiveId" value={objectiveId} />
      <div className="grid gap-1.5">
        <Label htmlFor="field-reasons">Why did it fail?</Label>
        <p id="reasons-hint" className="text-sm text-muted-foreground">
          One reason per line, up to {PREMORTEM_REASON_LIMIT}. Write as if it already happened: &ldquo;The supplier
          missed the March delivery&rdquo;. If you are doing this with others, have everyone write their own list
          first, then pool them.
        </p>
        <textarea
          ref={reasonsRef}
          id="field-reasons"
          name="reasons"
          rows={8}
          defaultValue={state.values?.reasons}
          aria-describedby="reasons-hint"
          aria-invalid={errors.reasons ? true : undefined}
          className="min-h-40 w-full rounded-md border bg-background px-3 py-2 text-sm"
          placeholder={`It is the end of ${period} and this objective failed because…`}
          required
        />
        {errors.reasons && <p className="text-sm text-destructive">{errors.reasons[0]}</p>}
      </div>
      {grokEnabled && (
        <div className="grid gap-1.5">
          <div>
            <Button type="button" variant="outline" size="sm" onClick={suggest} disabled={suggesting}>
              <Sparkles data-icon="inline-start" />
              {suggesting ? "Thinking…" : "Suggest more reasons with Grok"}
            </Button>
          </div>
          <p role="status" className="text-sm text-muted-foreground">
            {note?.error
              ? note.error
              : note?.added !== undefined
                ? `Added ${note.added} suggestion${note.added === 1 ? "" : "s"} to the list. Delete any that don't fit.`
                : "Write your own first; Grok's ideas are best for what you missed."}
          </p>
        </div>
      )}
      <Field
        name="participants"
        label="Who took part (optional)"
        placeholder="e.g. Sam, Priya and the workshop team"
        defaultValue={state.values?.participants}
        errors={errors.participants}
      />
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Turn these into risks"}
        </Button>
      </div>
    </form>
  );
}

/** Score all the risks from one pre-mortem at once, and say what changes in the plan. */
export function ScoreRisksForm({
  premortemId,
  risks,
  members,
  changes,
}: {
  premortemId: string;
  risks: { id: string; title: string; likelihood: number | null; impact: number | null; ownerId: string | null }[];
  members: { id: string; name: string }[];
  changes: string | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(scoreRisksAction, {});
  const small = "h-8 w-full min-w-0 rounded-md border bg-background px-1.5 text-sm";
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="premortemId" value={premortemId} />
      <ol className="grid gap-3">
        {risks.map((r, i) => (
          <li key={r.id} className="grid gap-2 rounded-lg border bg-background p-3">
            <input type="hidden" name="riskId" value={r.id} />
            <span className="text-sm font-medium">
              {i + 1}. {r.title}
            </span>
            <div className="grid gap-2 sm:grid-cols-3">
              <ScaleSelect
                name={`likelihood-${r.id}`}
                labels={likelihoodLabel}
                defaultValue={r.likelihood ? String(r.likelihood) : ""}
                className={small}
                empty="How likely?"
                ariaLabel={`How likely: ${r.title}`}
              />
              <ScaleSelect
                name={`impact-${r.id}`}
                labels={impactLabel}
                defaultValue={r.impact ? String(r.impact) : ""}
                className={small}
                empty="How bad?"
                ariaLabel={`How bad: ${r.title}`}
              />
              <select
                name={`owner-${r.id}`}
                defaultValue={r.ownerId ?? ""}
                className={small}
                aria-label={`Owner: ${r.title}`}
              >
                <option value="">Who watches it?</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </li>
        ))}
      </ol>
      <p className="-mt-2 text-xs text-muted-foreground">For each: how likely, how bad if it happens, and who watches it.</p>
      <Field
        name="changes"
        label="What will you change in the plan because of this?"
        multiline
        placeholder="e.g. Book the supplier slot now; add a key result for repeat bookings"
        defaultValue={state.values?.changes ?? changes ?? ""}
      />
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save scores"}
        </Button>
        {state.savedAt && !pending && <span className="text-sm text-muted-foreground">Saved</span>}
      </div>
    </form>
  );
}

/** A second opinion on the strategy as a whole from Grok. Not saved. */
export function StrategyReview() {
  const [result, setResult] = useState<ReviewResult | null>(null);
  const [checking, startChecking] = useTransition();
  return (
    <div className="grid gap-3">
      <div>
        <Button
          type="button"
          variant="outline"
          onClick={() => startChecking(async () => setResult(await reviewStrategyAction()))}
          disabled={checking}
        >
          <Sparkles data-icon="inline-start" />
          {checking ? "Reading your strategy…" : result ? "Review again with Grok" : "Review with Grok"}
        </Button>
      </div>
      {result?.error && (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      )}
      {result?.review && (
        <div className="grid gap-2 text-sm" aria-live="polite">
          <p className="font-medium">{result.review.summary}</p>
          {result.review.issues.length > 0 && (
            <ol className="grid gap-3">
              {result.review.issues.map((issue, i) => (
                <li key={i} className="grid gap-0.5">
                  <span>
                    <span className="font-medium">{issue.part}:</span> {issue.problem}
                  </span>
                  <span className="text-muted-foreground">Try: {issue.suggestion}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="text-xs text-muted-foreground">
            Grok can be wrong, and this review is not saved. Treat it as a second opinion.
          </p>
        </div>
      )}
    </div>
  );
}
