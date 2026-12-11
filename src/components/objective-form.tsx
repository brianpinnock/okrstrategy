"use client";

import { Sparkles, Trash2 } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DraftChecks } from "@/components/draft-checks";
import { Field } from "@/components/field";
import { ScoreFields } from "@/components/score-fields";
import { type Level, levelLabel } from "@/lib/cascade";
import { kindHint, kindLabel } from "@/lib/confidence";
import { horizonInfo, horizons } from "@/lib/horizon";
import { KEY_RESULT_LIMIT } from "@/lib/focus";
import {
  createCandidateAction,
  draftObjectiveAction,
  type FormState,
} from "@/app/objectives/actions";

type KeyResultRow = { title: string; startValue: string; targetValue: string; unit: string };

const emptyRow: KeyResultRow = { title: "", startValue: "0", targetValue: "", unit: "" };

export type AnnualGoalOption = { id: string; title: string; period: string; status: string };
export type ChoiceOption = { id: string; label: string };
export type PersonOption = { id: string; name: string };

export function ObjectiveForm({
  defaultPeriod,
  defaultYear,
  defaultLevel = "quarterly",
  defaultParentId,
  annualGoals,
  choices,
  teams,
  members,
  defaultTeamId,
  currentUserId,
  grokEnabled,
}: {
  defaultPeriod: string;
  defaultYear: string;
  defaultLevel?: Level;
  defaultParentId?: string;
  annualGoals: AnnualGoalOption[];
  choices: ChoiceOption[];
  teams: PersonOption[];
  members: PersonOption[];
  defaultTeamId?: string;
  currentUserId: string;
  grokEnabled: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(createCandidateAction, {});

  // Controlled fields, so a Grok draft can fill them and a failed save keeps them.
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [level, setLevel] = useState<Level>(defaultLevel);
  const [period, setPeriod] = useState(defaultLevel === "annual" ? defaultYear : defaultPeriod);
  const [parentId, setParentId] = useState(defaultParentId ?? "");
  const [choiceId, setChoiceId] = useState("");

  function changeLevel(next: Level) {
    setLevel(next);
    // Swap the period to suit the level, unless the person has typed their own.
    if (next === "annual" && period === defaultPeriod) setPeriod(defaultYear);
    if (next === "quarterly" && period === defaultYear) setPeriod(defaultPeriod);
  }
  const [keyResults, setKeyResults] = useState<KeyResultRow[]>([]);

  const [goal, setGoal] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);
  const [drafting, startDrafting] = useTransition();

  function draftWithGrok() {
    setDraftError(null);
    startDrafting(async () => {
      const result = await draftObjectiveAction(goal, period);
      if (result.error || !result.draft) {
        setDraftError(result.error ?? "Grok couldn't draft that. Please try again.");
        return;
      }
      setTitle(result.draft.title);
      setDescription(result.draft.description);
      setKeyResults(
        result.draft.keyResults.slice(0, KEY_RESULT_LIMIT).map((kr) => ({
          title: kr.title,
          startValue: String(kr.startValue),
          targetValue: String(kr.targetValue),
          unit: kr.unit,
        })),
      );
    });
  }

  function updateRow(index: number, change: Partial<KeyResultRow>) {
    setKeyResults((rows) => rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  }

  const keyResultsJson = JSON.stringify(
    keyResults.map((kr) => ({
      title: kr.title,
      startValue: kr.startValue,
      targetValue: kr.targetValue,
      unit: kr.unit,
    })),
  );

  return (
    <div className="grid gap-6">
      {grokEnabled && (
        <div className="grid gap-3 rounded-lg border border-dashed p-4">
          <div className="grid gap-1.5">
            <Label htmlFor="goal">Describe your goal and let Grok draft the OKR</Label>
            <Textarea
              id="goal"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="e.g. We want to grow our managed security business with mid-size firms in Johannesburg"
              maxLength={500}
            />
          </div>
          {draftError && (
            <p role="alert" className="text-sm text-destructive">
              {draftError}
            </p>
          )}
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={draftWithGrok}
              disabled={drafting || goal.trim().length < 5}
            >
              <Sparkles data-icon="inline-start" />
              {drafting ? "Drafting…" : "Draft with Grok"}
            </Button>
            <span className="text-xs text-muted-foreground">
              Review and edit the draft before you save it.
            </span>
          </div>
        </div>
      )}

      <form action={action} className="grid gap-4">
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Level</legend>
          <div className="flex flex-wrap gap-4 text-sm">
            {(["quarterly", "annual"] as const).map((l) => (
              <label key={l} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="level"
                  value={l}
                  checked={level === l}
                  onChange={() => changeLevel(l)}
                />
                {levelLabel[l]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Must-hit or stretch?</legend>
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            {(["committed", "stretch"] as const).map((k) => (
              <label key={k} className="flex items-start gap-2 rounded-lg border p-3">
                <input type="radio" name="kind" value={k} defaultChecked={(state.values?.kind ?? "committed") === k} className="mt-1" />
                <span>
                  <span className="font-medium">{kindLabel[k]}</span>
                  <span className="block text-xs text-muted-foreground">{kindHint[k]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-1.5">
          <label htmlFor="horizon" className="text-sm font-medium">
            Horizon (optional)
          </label>
          <select
            id="horizon"
            name="horizon"
            defaultValue={state.values?.horizon ?? ""}
            className="h-8 w-full min-w-0 rounded-md border bg-background px-2 text-sm"
          >
            <option value="">Not tagged</option>
            {horizons.map((h) => (
              <option key={h} value={h}>
                {horizonInfo[h].label} · {horizonInfo[h].hint.toLowerCase()}
              </option>
            ))}
          </select>
        </div>
        <Field
          name="title"
          label={level === "annual" ? "Annual goal" : "Objective"}
          placeholder={
            level === "annual"
              ? "e.g. Double recurring revenue from managed services"
              : "e.g. Become the go-to security partner for mid-size firms"
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          errors={state.fieldErrors?.title}
          required
        />
        <Field
          name="description"
          label="Why it matters (optional)"
          multiline
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          errors={state.fieldErrors?.description}
        />
        <ScoreFields errors={state.fieldErrors} values={state.values} />
        {level === "annual" && (
          <div className="grid gap-1.5">
            <Label htmlFor="choiceId">Serves which strategic choice?</Label>
            <select
              id="choiceId"
              name="choiceId"
              value={choiceId}
              onChange={(e) => setChoiceId(e.target.value)}
              className="h-9 rounded-md border bg-transparent px-3 text-sm"
            >
              <option value="">None yet</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            {choices.length === 0 && (
              <span className="text-xs text-muted-foreground">
                No strategic choices yet. Write them on the Strategy page so goals have something to serve.
              </span>
            )}
          </div>
        )}
        {level === "quarterly" && (
          <div className="grid gap-1.5">
            <Label htmlFor="parentId">Supports which annual goal?</Label>
            <select
              id="parentId"
              name="parentId"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="h-9 rounded-md border bg-transparent px-3 text-sm"
            >
              <option value="">None yet</option>
              {annualGoals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.period} · {g.title}
                  {g.status === "candidate" ? " (candidate)" : ""}
                </option>
              ))}
            </select>
            {annualGoals.length === 0 && (
              <span className="text-xs text-muted-foreground">
                No annual goals yet. Add one so quarterly objectives have something to support.
              </span>
            )}
          </div>
        )}
        {(teams.length > 0 || members.length > 1) && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="teamId">Team</Label>
              <select
                id="teamId"
                name="teamId"
                defaultValue={state.values?.teamId ?? defaultTeamId ?? ""}
                className="h-9 rounded-md border bg-transparent px-3 text-sm"
              >
                <option value="">Whole workspace</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <span className="text-xs text-muted-foreground">Each team has its own five slots a quarter.</span>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ownerId">Owner</Label>
              <select
                id="ownerId"
                name="ownerId"
                defaultValue={state.values?.ownerId ?? currentUserId}
                className="h-9 rounded-md border bg-transparent px-3 text-sm"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        <Field
          name="period"
          label={level === "annual" ? "Proposed year" : "Proposed quarter"}
          placeholder={level === "annual" ? "2027" : "2027-Q1"}
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          errors={state.fieldErrors?.period}
          className="max-w-40"
          required
        />

        <fieldset className="grid gap-3">
          <legend className="mb-2 text-sm font-medium">Key results (optional)</legend>
          {keyResults.map((kr, i) => (
            <div
              key={i}
              className="grid grid-cols-[1fr_auto] gap-2 rounded-lg border p-3 sm:grid-cols-[3fr_1fr_1fr_1fr_auto] sm:items-end"
            >
              <div className="col-span-2 grid gap-1 sm:col-span-1">
                <Label htmlFor={`kr-${i}-title`} className="text-xs">
                  Key result
                </Label>
                <Input
                  id={`kr-${i}-title`}
                  value={kr.title}
                  onChange={(e) => updateRow(i, { title: e.target.value })}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`kr-${i}-start`} className="text-xs">
                  Start
                </Label>
                <Input
                  id={`kr-${i}-start`}
                  type="number"
                  step="any"
                  value={kr.startValue}
                  onChange={(e) => updateRow(i, { startValue: e.target.value })}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`kr-${i}-target`} className="text-xs">
                  Target
                </Label>
                <Input
                  id={`kr-${i}-target`}
                  type="number"
                  step="any"
                  value={kr.targetValue}
                  onChange={(e) => updateRow(i, { targetValue: e.target.value })}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`kr-${i}-unit`} className="text-xs">
                  Unit
                </Label>
                <Input
                  id={`kr-${i}-unit`}
                  value={kr.unit}
                  maxLength={20}
                  onChange={(e) => updateRow(i, { unit: e.target.value })}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove key result ${i + 1}`}
                onClick={() => setKeyResults((rows) => rows.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={keyResults.length >= KEY_RESULT_LIMIT}
              onClick={() => setKeyResults((rows) => [...rows, { ...emptyRow }])}
            >
              Add a key result
            </Button>
            {keyResults.length >= KEY_RESULT_LIMIT && (
              <span className="text-xs text-muted-foreground">
                {KEY_RESULT_LIMIT} is the limit. Fewer, sharper key results work better.
              </span>
            )}
          </div>
          <input type="hidden" name="keyResults" value={keyResultsJson} />
        </fieldset>

        <DraftChecks title={title} keyResults={keyResults} period={period} grokEnabled={grokEnabled} />

        {state.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Add candidate"}
          </Button>
        </div>
      </form>
    </div>
  );
}
