import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type FieldProps = {
  name: string;
  label: string;
  errors?: string[];
  multiline?: boolean;
} & React.InputHTMLAttributes<HTMLInputElement>;

/** A labelled input with its validation message underneath. */
export function Field({ name, label, errors, multiline, className, id: idProp, ...props }: FieldProps) {
  const id = idProp ?? `field-${name}`;
  const errorId = `${id}-error`;
  const invalid = Boolean(errors?.length);
  return (
    <div className={className ? `grid gap-1.5 ${className}` : "grid gap-1.5"}>
      <Label htmlFor={id}>{label}</Label>
      {multiline ? (
        <Textarea
          id={id}
          name={name}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          {...(props as unknown as React.TextareaHTMLAttributes<HTMLTextAreaElement>)}
        />
      ) : (
        <Input
          id={id}
          name={name}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          {...props}
        />
      )}
      {invalid && (
        <p id={errorId} className="text-sm text-destructive">
          {errors![0]}
        </p>
      )}
    </div>
  );
}
