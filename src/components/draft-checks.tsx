"use client";

import { Lightbulb, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { reviewDraftAction, type ReviewResult } from "@/app/objectives/actions";
import { checkDraft, type OkrCheck } from "@/lib/okr-checks";

type Row = { title: string; startValue: string; targetValue: string; unit: string };

const partLabel = (target: OkrCheck["target"]) =>
  target === "objective" ? "Objective" : `Key result ${target + 1}`;

/** Instant rule checks on the draft, plus an optional deeper check with Grok. */
export function DraftChecks({
  title,
  keyResults,
  period,
  grokEnabled,
}: {
  title: string;
  keyResults: Row[];
  period: string;
  grokEnabled: boolean;
}) {
  const checks = title.trim() ? checkDraft({ title, keyResults }) : [];
  const [result, setResult] = useState<ReviewResult | null>(null);
  const [checking, startChecking] = useTransition();

  function checkWithGrok() {
    startChecking(async () => {
      setResult(
        await reviewDraftAction({
          title,
          period,
          keyResults: keyResults.filter((kr) => kr.title.trim() !== ""),
        }),
      );
    });
  }

  if (!title.trim() && !result) return null;

  return (
    <section aria-label="Draft checks" className="grid gap-2 rounded-lg border bg-muted/40 p-4">
      <h3 className="flex items-center gap-1.5 text-sm font-medium">
        <Lightbulb className="size-4" aria-hidden /> Draft checks
      </h3>
      {checks.length === 0 ? (
        <p className="text-sm text-muted-foreground">No problems spotted by the quick checks.</p>
      ) : (
        <ul className="grid gap-1 text-sm">
          {checks.map((c, i) => (
            <li key={i}>
              <span className="font-medium">{partLabel(c.target)}:</span> {c.message}
            </li>
          ))}
        </ul>
      )}

      {grokEnabled && (
        <div className="grid gap-2 border-t pt-3">
          <div>
            <Button type="button" variant="outline" size="sm" onClick={checkWithGrok} disabled={checking}>
              <Sparkles data-icon="inline-start" />
              {checking ? "Checking…" : "Check with Grok"}
            </Button>
          </div>
          {result?.error && (
            <p role="alert" className="text-sm text-destructive">
              {result.error}
            </p>
          )}
          {result?.review && (
            <div className="grid gap-2 text-sm">
              <p>{result.review.summary}</p>
              {result.review.issues.length > 0 && (
                <ul className="grid gap-2">
                  {result.review.issues.map((issue, i) => (
                    <li key={i} className="grid gap-0.5">
                      <span>
                        <span className="font-medium">{issue.part}:</span> {issue.problem}
                      </span>
                      <span className="text-muted-foreground">Try: {issue.suggestion}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-muted-foreground">Grok can be wrong. Treat this as a second opinion.</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
