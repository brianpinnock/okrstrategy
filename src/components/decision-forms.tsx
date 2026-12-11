"use client";

import { Sparkles } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/field";
import type { FormState, ReviewResult } from "@/app/objectives/actions";
import {
  type DecideState,
  challengeDecisionAction,
  decideAction,
  reviewDecisionAction,
  saveDecisionAction,
  setReviewOnAction,
} from "@/app/decisions/actions";
import { type Reversibility, type ReviewGrade, gradeLabel, reversibilityLabel } from "@/lib/decision";

const select = "h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm";

export type DecisionFormValues = {
  title: string;
  context: string;
  options: string;
  choice: string;
  consequences: string;
  expected: string;
  confidence: string;
  reversibility: Reversibility;
  dissent: string;
  deciderId: string;
  objectiveId: string;
  reviewOn: string;
};

export function DecisionForm({
  decisionId,
  supersedesId,
  initial,
  objectives,
  members,
  today,
}: {
  decisionId?: string;
  supersedesId?: string;
  initial?: Partial<DecisionFormValues>;
  objectives: { id: string; title: string; period: string }[];
  members: { id: string; name: string }[];
  today: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveDecisionAction, {});
  const v = state.values;
  const value = (key: keyof DecisionFormValues) => (v ? (v[key] ?? "") : String(initial?.[key] ?? ""));
  const [reversibility, setReversibility] = useState<Reversibility>(
    (v?.reversibility as Reversibility) ?? initial?.reversibility ?? "two_way",
  );
  const errors = state.fieldErrors ?? {};
  const hard = reversibility === "one_way";

  return (
    <form action={action} className="grid gap-4" key={state.savedAt}>
      {decisionId && <input type="hidden" name="decisionId" value={decisionId} />}
      {supersedesId && <input type="hidden" name="supersedesId" value={supersedesId} />}
      <Field
        name="title"
        label="What is being decided?"
        placeholder="e.g. Open the second workshop in Riverside rather than the old town"
        defaultValue={value("title")}
        errors={errors.title}
        required
      />
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">If it turns out wrong, can you undo it?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(reversibilityLabel) as Reversibility[]).map((r) => (
            <label key={r} className="flex items-start gap-2 rounded-lg border p-3 text-sm has-[:checked]:border-foreground/40">
              <input
                type="radio"
                name="reversibility"
                value={r}
                checked={reversibility === r}
                onChange={() => setReversibility(r)}
                className="mt-1"
              />
              <span>
                <span className="font-medium">{reversibilityLabel[r].label}</span>
                <span className="block text-muted-foreground">{reversibilityLabel[r].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        name="context"
        label="Context"
        multiline
        placeholder="What is going on, what forces are at play, and why a decision is needed now"
        defaultValue={value("context")}
        errors={errors.context}
      />
      <Field
        name="options"
        label={hard ? "Options weighed (one per line, at least two)" : "Options weighed (one per line, optional)"}
        multiline
        placeholder={"Riverside: bigger site, two commuter routes\nOld town: cheaper rent, less passing trade\nWait a year"}
        defaultValue={value("options")}
        errors={errors.options}
      />
      <Field
        name="choice"
        label="Decision and why"
        multiline
        placeholder="What you chose, and the reasons that tipped it"
        defaultValue={value("choice")}
        errors={errors.choice}
      />
      <Field
        name="consequences"
        label="Consequences (optional)"
        multiline
        placeholder="What follows from it, good and bad, and what it rules out"
        defaultValue={value("consequences")}
        errors={errors.consequences}
      />
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
        <Field
          name="expected"
          label={hard ? "Expected result" : "Expected result (optional)"}
          placeholder="e.g. 40 repairs a week within three months of opening"
          defaultValue={value("expected")}
          errors={errors.expected}
        />
        <div className="grid gap-1.5">
          <Label htmlFor="decision-confidence">Confidence it works</Label>
          <select id="decision-confidence" name="confidence" defaultValue={value("confidence")} className={select}>
            <option value="">Not given</option>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}/10
              </option>
            ))}
          </select>
        </div>
      </div>
      <Field
        name="dissent"
        label="Who disagreed, and why (optional)"
        multiline
        placeholder="Keeping the minority view on record makes the later review honest"
        defaultValue={value("dissent")}
        errors={errors.dissent}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="decision-deciderId">Who makes the call</Label>
          <select id="decision-deciderId" name="deciderId" defaultValue={value("deciderId")} className={select}>
            <option value="">Whoever marks it decided</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="decision-objectiveId">Objective (optional)</Label>
          <select id="decision-objectiveId" name="objectiveId" defaultValue={value("objectiveId")} className={select}>
            <option value="">None</option>
            {objectives.map((o) => (
              <option key={o.id} value={o.id}>
                {o.period} · {o.title}
              </option>
            ))}
          </select>
        </div>
        <Field
          name="reviewOn"
          label={hard ? "Look back on" : "Look back on (optional)"}
          type="date"
          min={decisionId ? undefined : today}
          defaultValue={value("reviewOn")}
          errors={errors.reviewOn}
        />
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : decisionId ? "Save proposal" : "Save as proposal"}
        </Button>
        {state.savedAt && !pending && <span className="text-sm text-muted-foreground">Saved</span>}
      </div>
    </form>
  );
}

/** Marks a proposal as decided, listing anything still missing. */
export function DecideButton({ decisionId }: { decisionId: string }) {
  const [state, action, pending] = useActionState<DecideState, FormData>(decideAction, {});
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="decisionId" value={decisionId} />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Recording…" : "Mark as decided"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Once decided, the record is locked. To change course later, replace it.</p>
      {state.problems && state.problems.length > 0 && (
        <div role="alert" className="grid gap-1 text-sm text-destructive">
          <p className="font-medium">Before it can be decided:</p>
          <ul className="list-disc pl-5">
            {state.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}

function GradeChoice({ name, legend, defaultValue }: { name: string; legend: string; defaultValue?: ReviewGrade | null }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-4 text-sm">
        {(["good", "mixed", "poor"] as ReviewGrade[]).map((g) => (
          <label key={g} className="flex items-center gap-1.5">
            <input type="radio" name={name} value={g} defaultChecked={defaultValue === g} /> {gradeLabel[g]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Looks back on a decision, judging the call apart from the result. */
export function ReviewForm({
  decisionId,
  initial,
}: {
  decisionId: string;
  initial?: { quality: ReviewGrade | null; outcome: ReviewGrade | null; notes: string | null };
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(reviewDecisionAction, {});
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="decisionId" value={decisionId} />
      <GradeChoice
        name="quality"
        legend="Was it a good decision, given what you knew then?"
        defaultValue={(state.values?.quality as ReviewGrade) ?? initial?.quality}
      />
      {errors.quality && <p className="-mt-3 text-sm text-destructive">{errors.quality[0]}</p>}
      <GradeChoice
        name="outcome"
        legend="How did it turn out?"
        defaultValue={(state.values?.outcome as ReviewGrade) ?? initial?.outcome}
      />
      {errors.outcome && <p className="-mt-3 text-sm text-destructive">{errors.outcome[0]}</p>}
      <Field
        name="notes"
        label="What did you learn? (optional)"
        multiline
        placeholder="What you knew, what you didn't, and what you'd weigh differently"
        defaultValue={state.values?.notes ?? initial?.notes ?? ""}
      />
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save review"}
        </Button>
        {state.savedAt && !pending && <span className="text-sm text-muted-foreground">Saved</span>}
      </div>
    </form>
  );
}

export function ReviewDateForm({ decisionId, reviewOn }: { decisionId: string; reviewOn: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(setReviewOnAction, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="decisionId" value={decisionId} />
      <Field
        name="reviewOn"
        label="Look back on"
        type="date"
        defaultValue={reviewOn ?? ""}
        errors={state.fieldErrors?.reviewOn}
      />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Set date"}
      </Button>
      {state.savedAt && !pending && <span className="text-sm text-muted-foreground">Saved</span>}
    </form>
  );
}

/** Grok plays devil's advocate on a proposal. Not saved. */
export function ChallengeButton({ decisionId }: { decisionId: string }) {
  const [result, setResult] = useState<ReviewResult | null>(null);
  const [checking, start] = useTransition();
  return (
    <div className="grid gap-3">
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => start(async () => setResult(await challengeDecisionAction(decisionId)))}
          disabled={checking}
        >
          <Sparkles data-icon="inline-start" />
          {checking ? "Thinking it through…" : result ? "Challenge again" : "Challenge with Grok"}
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
            Grok is playing devil&rsquo;s advocate and can be wrong. This isn&rsquo;t saved; edit the proposal with
            anything worth keeping.
          </p>
        </div>
      )}
    </div>
  );
}
