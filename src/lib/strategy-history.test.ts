import { describe, expect, it } from "vitest";
import {
  type Snapshot,
  type SnapshotObjective,
  diffSnapshots,
  groupChanges,
  parseSnapshot,
  planSummaryLine,
  planVsActual,
  quote,
  reached,
} from "./strategy-history";

const goal = (over: Partial<SnapshotObjective> = {}): SnapshotObjective => ({
  id: "o1",
  title: "Fix most bikes the same day",
  level: "quarterly",
  period: "2027-Q1",
  status: "active",
  kind: "committed",
  horizon: "core",
  owner: "Ama",
  team: "Workshop",
  parentId: null,
  choiceId: null,
  isTopPriority: true,
  finalScore: null,
  reviewWhatHappened: null,
  reviewWhy: null,
  reviewNextTime: null,
  keyResults: [{ id: "k1", title: "Repairs finished the same day", startValue: 50, targetValue: 80, currentValue: 50, unit: "%" }],
  ...over,
});

const snap = (over: Partial<Snapshot> = {}): Snapshot => ({
  version: 1,
  periods: ["2027", "2027-Q1"],
  identity: { purpose: "Get people riding", longTermGoal: "One in ten trips by bike", longTermYear: 2037, vividDescription: null },
  values: [{ name: "Fix it right", behaviours: "Test-ride every repair" }],
  strategy: {
    diagnosis: "Workshops are full",
    crux: null,
    guidingPolicy: "Grow through service",
    aspiration: null,
    economicEngine: null,
    economicEngineWhy: null,
  },
  elements: [
    { id: "e1", kind: "where_to_play", text: "Daily commuters" },
    { id: "e2", kind: "how_to_win", text: "Same-day repairs" },
  ],
  horizonTarget: { core: 70, emerging: 20, options: 10 },
  notDoing: [],
  objectives: [goal()],
  ...over,
});

describe("parseSnapshot", () => {
  it("reads a saved version 1 snapshot back unchanged", () => {
    const s = snap();
    expect(parseSnapshot(JSON.stringify(s))).toEqual({ snapshot: s });
  });

  it("fills in missing parts so a partial snapshot still opens", () => {
    const result = parseSnapshot({ version: 1, objectives: [{ title: "Only a title", keyResults: [{ targetValue: 5 }] }] });
    if (!("snapshot" in result)) throw new Error("expected a snapshot");
    expect(result.snapshot.values).toEqual([]);
    expect(result.snapshot.horizonTarget).toEqual({ core: 70, emerging: 20, options: 10 });
    expect(result.snapshot.objectives[0]).toMatchObject({ title: "Only a title", status: "active", level: "quarterly" });
    expect(result.snapshot.objectives[0].keyResults[0]).toMatchObject({ title: "Untitled key result", targetValue: 5, currentValue: 0 });
  });

  it("drops list items it cannot understand", () => {
    const result = parseSnapshot({ version: 1, elements: [{ kind: "nonsense", text: "x" }, { kind: "capability", text: "" }, { kind: "capability", text: "Mechanics" }] });
    if (!("snapshot" in result)) throw new Error("expected a snapshot");
    expect(result.snapshot.elements).toEqual([{ id: "element-0", kind: "capability", text: "Mechanics" }]);
  });

  it("explains when a snapshot cannot be read", () => {
    expect(parseSnapshot("{not json")).toEqual({ error: "This version could not be read." });
    expect(parseSnapshot({ version: 2 })).toMatchObject({ error: expect.stringContaining("newer release") });
    expect(parseSnapshot({})).toEqual({ error: "This version could not be read." });
  });
});

describe("diffSnapshots", () => {
  it("finds nothing when the two versions match", () => {
    expect(diffSnapshots(snap(), snap())).toEqual([]);
  });

  it("ignores spacing-only edits", () => {
    const after = snap({ strategy: { ...snap().strategy, diagnosis: "Workshops   are full " } });
    expect(diffSnapshots(snap(), after)).toEqual([]);
  });

  it("describes text written, cleared and rewritten", () => {
    const after = snap({
      identity: { ...snap().identity, purpose: null },
      strategy: { ...snap().strategy, diagnosis: "Workshops are full and riders wait", crux: "Capacity, not demand" },
    });
    const changes = diffSnapshots(snap(), after);
    expect(changes).toContainEqual({ section: "Purpose", type: "removed", text: "Cleared. It said “Get people riding”" });
    expect(changes).toContainEqual({
      section: "Diagnosis",
      type: "changed",
      text: "Changed from “Workshops are full” to “Workshops are full and riders wait”",
    });
    expect(changes).toContainEqual({ section: "Crux", type: "added", text: "Written: “Capacity, not demand”" });
  });

  it("matches list items by id, then by text, so re-created items are not counted twice", () => {
    const after = snap({
      elements: [
        { id: "e1", kind: "where_to_play", text: "Daily commuters in three neighbourhoods" },
        { id: "new-id", kind: "how_to_win", text: "Same-day repairs" },
        { id: "e3", kind: "capability", text: "E-bike mechanics" },
      ],
    });
    const changes = diffSnapshots(snap(), after);
    expect(changes).toEqual([
      { section: "Where to play", type: "changed", text: "Changed from “Daily commuters” to “Daily commuters in three neighbourhoods”" },
      { section: "Capabilities", type: "added", text: "Added “E-bike mechanics”" },
    ]);
  });

  it("reports values, the horizon mix and the not-doing list", () => {
    const after = snap({
      values: [{ name: "fix it right", behaviours: "Test-ride and photograph every repair" }, { name: "Keep promises", behaviours: null }],
      horizonTarget: { core: 60, emerging: 30, options: 10 },
      notDoing: [{ id: "p1", title: "Own-brand bike", period: "2027-Q1", reason: "Thin margins" }],
    });
    const changes = diffSnapshots(snap(), after);
    expect(changes.map((c) => c.text)).toEqual([
      "New value: “Keep promises”",
      "What “fix it right” looks like in practice was rewritten",
      "Target mix went from Core 70%, Emerging 20%, Options 10% to Core 60%, Emerging 30%, Options 10%",
      "“Own-brand bike” is now on the not-doing list: Thin margins",
    ]);
  });

  it("describes goals added, renamed, re-owned, closed and with moved targets", () => {
    const after = snap({
      objectives: [
        goal({
          title: "Fix nearly every bike the same day",
          owner: "Leo",
          status: "closed",
          finalScore: 0.7,
          keyResults: [
            { id: "k1", title: "Repairs finished the same day", startValue: 50, targetValue: 70, currentValue: 68, unit: "%" },
            { id: "k2", title: "Average wait", startValue: 3, targetValue: 1, currentValue: 2, unit: "days" },
          ],
        }),
        goal({ id: "o2", title: "Launch the service plan", owner: "Leo", keyResults: [] }),
      ],
    });
    const texts = diffSnapshots(snap(), after).map((c) => `${c.section}: ${c.text}`);
    expect(texts).toEqual([
      "Objectives: New for 2027-Q1: “Launch the service plan”, owned by Leo",
      "Objectives: Renamed from “Fix most bikes the same day” to “Fix nearly every bike the same day”",
      "Objectives: “Fix nearly every bike the same day” is now owned by Leo (was Ama)",
      "Objectives: “Fix nearly every bike the same day” was closed with a grade of 0.7 (Delivered)",
      "Key results: New on “Fix nearly every bike the same day”: “Average wait”, target 1 days",
      "Key results: Target lowered for “Repairs finished the same day”: 80% → 70%",
    ]);
  });

  it("sums up goals that only drop out because the later version covers other periods", () => {
    const after = snap({ periods: ["2027", "2027-Q2"], objectives: [goal({ id: "o9", title: "Open the second workshop", period: "2027-Q2", keyResults: [] })] });
    const texts = diffSnapshots(snap(), after).map((c) => c.text);
    expect(texts).toEqual([
      "New for 2027-Q2: “Open the second workshop”, owned by Ama",
      "1 objective for 2027-Q1 is not in the later version, which covers 2027 and 2027-Q2",
    ]);
  });

  it("lists a goal removed within the same period on its own", () => {
    const texts = diffSnapshots(snap(), snap({ objectives: [] })).map((c) => c.text);
    expect(texts).toEqual(["“Fix most bikes the same day” (2027-Q1) is no longer in the plan"]);
  });

  it("puts changes in page order and groups them by section", () => {
    const after = snap({
      objectives: [],
      identity: { ...snap().identity, purpose: "Get everyone riding" },
      elements: [...snap().elements, { id: "e9", kind: "coherent_action", text: "Launch the plan" }],
    });
    const groups = groupChanges(diffSnapshots(snap(), after));
    expect(groups.map((g) => g.section)).toEqual(["Purpose", "Coherent actions", "Objectives"]);
  });
});

describe("quote", () => {
  it("cuts long text with an ellipsis", () => {
    expect(quote("a ".repeat(100), 10)).toBe("“a a a a a…”");
    expect(quote("short")).toBe("“short”");
  });
});

describe("reached", () => {
  it("works for targets that go up and down", () => {
    expect(reached(50, 80, 80)).toBe(true);
    expect(reached(50, 80, 79)).toBe(false);
    expect(reached(3, 1, 1)).toBe(true);
    expect(reached(3, 1, 1.5)).toBe(false);
  });
});

describe("planVsActual", () => {
  const plan = snap({
    objectives: [
      goal(),
      goal({ id: "o2", title: "Hire a workshop manager", keyResults: [] }),
      goal({ id: "o3", title: "Design the plan", kind: "stretch", keyResults: [{ id: "k3", title: "Riders tested", startValue: 0, targetValue: 30, currentValue: 0, unit: null }] }),
      goal({ id: "o4", title: "Annual goal", level: "annual", period: "2027" }),
      goal({ id: "o5", title: "Parked before the plan", status: "parked" }),
    ],
  });

  it("sets each promised objective against how it turned out", () => {
    const actual = [
      goal({
        status: "closed",
        finalScore: 0.6,
        reviewWhatHappened: "Parts were late",
        keyResults: [
          { id: "k1", title: "Repairs finished the same day", startValue: 50, targetValue: 70, currentValue: 72, unit: "%" },
          { id: "k9", title: "Parts in stock", startValue: 70, targetValue: 95, currentValue: 90, unit: "%" },
        ],
      }),
      goal({ id: "o2", title: "Hire a workshop manager", status: "parked", keyResults: [] }),
      goal({ id: "o3", title: "Design the plan", kind: "stretch", status: "active", keyResults: [{ id: "k3", title: "Riders tested", startValue: 0, targetValue: 30, currentValue: 34, unit: null }] }),
      goal({ id: "o6", title: "Switch wholesaler", status: "closed", finalScore: 1, keyResults: [] }),
      goal({ id: "o7", title: "Elsewhere", period: "2027-Q2" }),
    ];
    const { rows, summary } = planVsActual(plan, "2027-Q1", actual);
    expect(rows.map((r) => [r.title, r.outcome])).toEqual([
      ["Fix most bikes the same day", "progress"],
      ["Hire a workshop manager", "dropped"],
      ["Design the plan", "open"],
      ["Switch wholesaler", "added"],
    ]);
    // Judged against the promised 80%, even though the target was later lowered to 70%.
    expect(rows[0].keyResults).toEqual([
      { title: "Repairs finished the same day", unit: "%", plannedTarget: 80, finalTarget: 70, finalValue: 72, startValue: 50, status: "short" },
      { title: "Parts in stock", unit: "%", plannedTarget: null, finalTarget: 95, finalValue: 90, startValue: 70, status: "added" },
    ]);
    expect(rows[0].whatHappened).toBe("Parts were late");
    expect(rows[2].keyResults[0].status).toBe("met");
    expect(summary).toEqual({ promised: 3, delivered: 0, progress: 1, missed: 0, open: 1, dropped: 1, added: 1, average: 0.8 });
    expect(planSummaryLine(summary)).toBe(
      "3 objectives promised: 0 delivered, 1 made progress, 1 not closed yet, 1 dropped. 1 objective was added along the way.",
    );
  });

  it("counts a deleted objective as dropped, with its key results", () => {
    const { rows } = planVsActual(plan, "2027-Q1", []);
    expect(rows[0]).toMatchObject({ outcome: "dropped", finalScore: null });
    expect(rows[0].keyResults[0]).toMatchObject({ status: "dropped", plannedTarget: 80, finalValue: null });
  });

  it("says so when the plan held nothing for the period", () => {
    const { summary } = planVsActual(plan, "2026-Q4", []);
    expect(planSummaryLine(summary)).toBe("The plan held no objectives for this period.");
  });
});
