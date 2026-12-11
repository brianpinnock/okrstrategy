/**
 * Teams and workload. Focus limits apply per team: each team (and the
 * workspace as a whole, for goals with no team) gets its own five slots a
 * quarter, so one busy team can't crowd out another.
 */

/** More active objectives than this, owned by one person in one quarter, is spreading them thin. */
export const PERSON_OBJECTIVE_GUIDE = 3;

/** The dashboard's team filter: the workspace as a whole, or one team. */
export type TeamScope = { kind: "workspace" } | { kind: "team"; teamId: string };

export function parseTeamScope(value: string | undefined, teamIds: string[], fallback: TeamScope): TeamScope {
  if (value === "workspace") return { kind: "workspace" };
  if (value && teamIds.includes(value)) return { kind: "team", teamId: value };
  return fallback;
}

export function scopeTeamId(scope: TeamScope): string | null {
  return scope.kind === "team" ? scope.teamId : null;
}

export type Load = { objectives: number; kpis: number; openActions: number };

/** Plain-words warnings about one person's load, or none. */
export function loadWarnings(load: Load): string[] {
  const warnings: string[] = [];
  if (load.objectives > PERSON_OBJECTIVE_GUIDE) {
    warnings.push(`Owns ${load.objectives} active objectives this quarter (more than ${PERSON_OBJECTIVE_GUIDE})`);
  }
  return warnings;
}
