"use client";

import { Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { writeBriefAction } from "@/app/kpis/actions";

/** Asks Grok for a new KPI brief; the page refreshes when it is saved. */
export function BriefButton({ label, variant = "default" }: { label: string; variant?: "default" | "outline" }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="grid justify-items-start gap-1.5 sm:justify-items-end">
      <Button
        type="button"
        variant={variant}
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await writeBriefAction();
            if (result.error) setError(result.error);
          })
        }
      >
        <Sparkles data-icon="inline-start" />
        {pending ? "Grok is writing…" : label}
      </Button>
      {error && (
        <p role="alert" className="max-w-xs text-sm text-destructive sm:text-right">
          {error}
        </p>
      )}
    </div>
  );
}
