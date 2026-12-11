"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/app/objectives/actions";
import { setOwnershipAction } from "@/app/objectives/actions";

type Option = { id: string; name: string };
const select = "h-8 max-w-full rounded-md border bg-background px-2 text-sm";

/** Who owns a goal and which team it belongs to. */
export function OwnershipForm({
  objectiveId,
  ownerId,
  teamId,
  members,
  teams,
}: {
  objectiveId: string;
  ownerId: string;
  teamId: string | null;
  members: Option[];
  teams: Option[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(setOwnershipAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="objectiveId" value={objectiveId} />
      <label htmlFor="ownerId" className="text-muted-foreground">
        Owner
      </label>
      <select id="ownerId" name="ownerId" defaultValue={ownerId} key={`o-${ownerId}`} className={select}>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
      <label htmlFor="teamId" className="text-muted-foreground">
        Team
      </label>
      <select id="teamId" name="teamId" defaultValue={teamId ?? ""} key={`t-${teamId}`} className={select}>
        <option value="">Whole workspace</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        Save
      </Button>
      {state.error && (
        <span role="alert" className="basis-full text-destructive">
          {state.error}
        </span>
      )}
      {state.savedAt && !pending && !state.error && <span className="text-muted-foreground">Saved</span>}
    </form>
  );
}
