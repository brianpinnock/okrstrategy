import { describe, expect, it } from "vitest";
import { loadWarnings, parseTeamScope, scopeTeamId } from "./teams";

describe("parseTeamScope", () => {
  const fallback = { kind: "workspace" } as const;

  it("accepts the workspace or a team of this workspace", () => {
    expect(parseTeamScope("workspace", ["a"], { kind: "team", teamId: "a" })).toEqual({ kind: "workspace" });
    expect(parseTeamScope("a", ["a", "b"], fallback)).toEqual({ kind: "team", teamId: "a" });
  });

  it("falls back for missing or unknown teams", () => {
    expect(parseTeamScope(undefined, ["a"], fallback)).toBe(fallback);
    expect(parseTeamScope("zzz", ["a"], fallback)).toBe(fallback);
  });

  it("gives the team id to filter on", () => {
    expect(scopeTeamId({ kind: "workspace" })).toBeNull();
    expect(scopeTeamId({ kind: "team", teamId: "a" })).toBe("a");
  });
});

describe("loadWarnings", () => {
  it("warns when one person owns too many objectives", () => {
    expect(loadWarnings({ objectives: 3, kpis: 9, openActions: 5 })).toEqual([]);
    expect(loadWarnings({ objectives: 4, kpis: 0, openActions: 0 })[0]).toMatch(/4 active objectives/);
  });
});
