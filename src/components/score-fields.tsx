import { Field } from "@/components/field";

const scores = [
  { name: "impact", label: "Impact", hint: "How much it moves the strategy" },
  { name: "confidence", label: "Confidence", hint: "How sure you are it will work" },
  { name: "effort", label: "Effort", hint: "How much time and money it takes" },
] as const;

/** Impact, confidence and effort, each scored 1 to 10. */
export function ScoreFields({
  errors,
  values,
  defaults,
}: {
  errors?: Record<string, string[] | undefined>;
  values?: Record<string, string>;
  defaults?: Partial<Record<(typeof scores)[number]["name"], number | null>>;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">Score it, 1 (low) to 10 (high)</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {scores.map((s) => (
          <div key={s.name} className="grid gap-1">
            <Field
              name={s.name}
              label={s.label}
              type="number"
              min={1}
              max={10}
              step={1}
              defaultValue={values?.[s.name] ?? defaults?.[s.name] ?? undefined}
              errors={errors?.[s.name]}
              required
            />
            <span className="text-xs text-muted-foreground">{s.hint}</span>
          </div>
        ))}
      </div>
    </fieldset>
  );
}
