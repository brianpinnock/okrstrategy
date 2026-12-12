/**
 * Strategy history: frozen copies of the strategy as it stood on a day, what
 * changed between two of them, and what a period's plan promised set against
 * what actually happened.
 *
 * A snapshot is stored as JSON with a `version` number. When the database
 * changes, add a new version and teach `parseSnapshot` to read the old one, so
 * versions saved years ago still open. This file is pure so it can be tested.
 */
import { DEFAULT_MIX, type Horizon, type Mix, horizonInfo, horizons } from "./horizon";
import { formatKpiValue } from "./kpi";
import { bandLabel, gradeBand, type GradeBand } from "./review";
import { type ElementKind, elementKinds } from "./strategy";

export const SNAPSHOT_VERSION = 1;

export type SnapshotKeyResult = {
  id: string;
  title: string;
  startValue: number;
  targetValue: number;
  currentValue: number;
  unit: string | null;
};

export type SnapshotObjective = {
  id: string;
  title: string;
  level: "annual" | "quarterly";
  period: string;
  status: "candidate" | "active" | "parked" | "closed";
  kind: "committed" | "stretch";
  horizon: Horizon | null;
  /** Names, not ids, so the snapshot still reads after people leave. */
  owner: string | null;
  team: string | null;
  parentId: string | null;
  choiceId: string | null;
  isTopPriority: boolean;
  finalScore: number | null;
  reviewWhatHappened: string | null;
  reviewWhy: string | null;
  reviewNextTime: string | null;
  keyResults: SnapshotKeyResult[];
};

export type Snapshot = {
  version: typeof SNAPSHOT_VERSION;
  /** The planning periods whose goals it holds, such as ["2027", "2027-Q1"]. */
  periods: string[];
  identity: {
    purpose: string | null;
    longTermGoal: string | null;
    longTermYear: number | null;
    vividDescription: string | null;
  };
  values: { name: string; behaviours: string | null }[];
  strategy: {
    diagnosis: string | null;
    crux: string | null;
    guidingPolicy: string | null;
    aspiration: string | null;
    economicEngine: string | null;
    economicEngineWhy: string | null;
  };
  /** Choices, coherent actions, capabilities and the other list parts, in order. */
  elements: { id: string; kind: ElementKind; text: string }[];
  /** The target mix of goals across the three horizons. */
  horizonTarget: Mix;
  /** Goals parked on the not-doing list, with why. */
  notDoing: { id: string; title: string; period: string; reason: string | null }[];
  objectives: SnapshotObjective[];
};

/* ---------- Reading stored snapshots ---------- */

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const num = (v: unknown, fallback = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const arr = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : [];
const obj = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  typeof v === "string" && (options as readonly string[]).includes(v) ? (v as T) : fallback;

/** List parts in the order the strategy reads: the choices, then the actions, then the loop. */
export const elementKindOrder: ElementKind[] = [
  "where_to_play",
  "how_to_win",
  "capability",
  "management_system",
  "coherent_action",
  "momentum_step",
];
const elementKindList = elementKindOrder;

function readKeyResult(r: Record<string, unknown>, i: number): SnapshotKeyResult {
  return {
    id: str(r.id) ?? `kr-${i}`,
    title: str(r.title) ?? "Untitled key result",
    startValue: num(r.startValue),
    targetValue: num(r.targetValue),
    currentValue: num(r.currentValue, num(r.startValue)),
    unit: str(r.unit),
  };
}

function readObjective(o: Record<string, unknown>, i: number): SnapshotObjective {
  const horizon = typeof o.horizon === "string" && (horizons as readonly string[]).includes(o.horizon) ? (o.horizon as Horizon) : null;
  return {
    id: str(o.id) ?? `objective-${i}`,
    title: str(o.title) ?? "Untitled",
    level: oneOf(o.level, ["annual", "quarterly"] as const, "quarterly"),
    period: str(o.period) ?? "",
    status: oneOf(o.status, ["candidate", "active", "parked", "closed"] as const, "active"),
    kind: oneOf(o.kind, ["committed", "stretch"] as const, "committed"),
    horizon,
    owner: str(o.owner),
    team: str(o.team),
    parentId: str(o.parentId),
    choiceId: str(o.choiceId),
    isTopPriority: o.isTopPriority === true,
    finalScore: numOrNull(o.finalScore),
    reviewWhatHappened: str(o.reviewWhatHappened),
    reviewWhy: str(o.reviewWhy),
    reviewNextTime: str(o.reviewNextTime),
    keyResults: arr(o.keyResults).map(readKeyResult),
  };
}

/**
 * Reads a stored snapshot. Missing or malformed parts become empty rather
 * than failing, so a damaged or partial snapshot still shows what it has.
 */
export function parseSnapshot(raw: unknown): { snapshot: Snapshot } | { error: string } {
  let data: unknown = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return { error: "This version could not be read." };
    }
  }
  const root = obj(data);
  if (root.version !== 1) {
    return {
      error:
        typeof root.version === "number" && root.version > SNAPSHOT_VERSION
          ? "This version was saved by a newer release of OKRStrategy. Update to open it."
          : "This version could not be read.",
    };
  }
  const identity = obj(root.identity);
  const strategy = obj(root.strategy);
  const target = obj(root.horizonTarget);
  const mixOk = horizons.every((h) => typeof target[h] === "number");
  return {
    snapshot: {
      version: 1,
      periods: Array.isArray(root.periods) ? root.periods.filter((p): p is string => typeof p === "string") : [],
      identity: {
        purpose: str(identity.purpose),
        longTermGoal: str(identity.longTermGoal),
        longTermYear: numOrNull(identity.longTermYear),
        vividDescription: str(identity.vividDescription),
      },
      values: arr(root.values)
        .map((v) => ({ name: str(v.name) ?? "", behaviours: str(v.behaviours) }))
        .filter((v) => v.name),
      strategy: {
        diagnosis: str(strategy.diagnosis),
        crux: str(strategy.crux),
        guidingPolicy: str(strategy.guidingPolicy),
        aspiration: str(strategy.aspiration),
        economicEngine: str(strategy.economicEngine),
        economicEngineWhy: str(strategy.economicEngineWhy),
      },
      elements: arr(root.elements)
        .filter((e) => typeof e.kind === "string" && (elementKindList as string[]).includes(e.kind) && str(e.text))
        .map((e, i) => ({ id: str(e.id) ?? `element-${i}`, kind: e.kind as ElementKind, text: str(e.text)! })),
      horizonTarget: mixOk ? { core: num(target.core), emerging: num(target.emerging), options: num(target.options) } : DEFAULT_MIX,
      notDoing: arr(root.notDoing).map((n, i) => ({
        id: str(n.id) ?? `parked-${i}`,
        title: str(n.title) ?? "Untitled",
        period: str(n.period) ?? "",
        reason: str(n.reason),
      })),
      objectives: arr(root.objectives).map(readObjective),
    },
  };
}

/* ---------- What changed between two versions ---------- */

export type ChangeType = "added" | "removed" | "changed";
export type Change = { section: string; type: ChangeType; text: string };

/** Long text cut down to a readable quote. */
export function quote(text: string, max = 140): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return `“${clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean}”`;
}

const same = (a: string | null, b: string | null) => (a ?? "").replace(/\s+/g, " ").trim() === (b ?? "").replace(/\s+/g, " ").trim();

function textChange(section: string, before: string | null, after: string | null): Change[] {
  if (same(before, after)) return [];
  if (!before) return [{ section, type: "added", text: `Written: ${quote(after!)}` }];
  if (!after) return [{ section, type: "removed", text: `Cleared. It said ${quote(before)}` }];
  return [{ section, type: "changed", text: `Changed from ${quote(before)} to ${quote(after)}` }];
}

export const mixText = (m: Mix) => horizons.map((h) => `${horizonInfo[h].label} ${m[h]}%`).join(", ");

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Pairs up items from two lists: by id first, then by matching text for
 * items that were deleted and written again.
 */
function pair<T>(before: T[], after: T[], id: (x: T) => string, text: (x: T) => string) {
  const pairs: [T, T][] = [];
  const left = [...before];
  const right = [...after];
  for (const b of [...left]) {
    const i = right.findIndex((a) => id(a) === id(b));
    if (i >= 0) {
      pairs.push([b, right[i]]);
      right.splice(i, 1);
      left.splice(left.indexOf(b), 1);
    }
  }
  for (const b of [...left]) {
    const i = right.findIndex((a) => same(text(a), text(b)));
    if (i >= 0) {
      pairs.push([b, right[i]]);
      right.splice(i, 1);
      left.splice(left.indexOf(b), 1);
    }
  }
  return { pairs, removed: left, added: right };
}

const statusWords: Record<SnapshotObjective["status"], string> = {
  candidate: "a candidate",
  active: "active",
  parked: "on the not-doing list",
  closed: "closed",
};

function objectiveChanges(before: Snapshot, after: Snapshot): Change[] {
  const changes: Change[] = [];
  const sectionOf = (o: SnapshotObjective) => (o.level === "annual" ? "Annual goals" : "Objectives");
  const { pairs, removed, added } = pair(
    before.objectives,
    after.objectives,
    (o) => o.id,
    (o) => `${o.period} ${o.title}`,
  );

  for (const o of added) {
    const who = o.owner ? `, owned by ${o.owner}` : "";
    const krs = o.keyResults.length ? ` with ${plural(o.keyResults.length, "key result")}` : "";
    changes.push({ section: sectionOf(o), type: "added", text: `New for ${o.period}: ${quote(o.title)}${who}${krs}` });
  }

  // Goals that drop out only because the later version covers other periods are summed up, not listed.
  const outOfRange = new Map<string, SnapshotObjective[]>();
  for (const o of removed) {
    if (after.periods.length > 0 && !after.periods.includes(o.period)) {
      outOfRange.set(o.period, [...(outOfRange.get(o.period) ?? []), o]);
    } else {
      changes.push({ section: sectionOf(o), type: "removed", text: `${quote(o.title)} (${o.period}) is no longer in the plan` });
    }
  }
  for (const [period, goals] of outOfRange) {
    const noun = goals.every((g) => g.level === "annual") ? "annual goal" : "objective";
    changes.push({
      section: sectionOf(goals[0]),
      type: "removed",
      text: `${plural(goals.length, noun)} for ${period} ${goals.length === 1 ? "is" : "are"} not in the later version, which covers ${after.periods.join(" and ")}`,
    });
  }

  for (const [b, a] of pairs) {
    const section = sectionOf(a);
    const name = quote(a.title, 80);
    const push = (type: ChangeType, text: string) => changes.push({ section, type, text });
    if (!same(b.title, a.title)) push("changed", `Renamed from ${quote(b.title, 80)} to ${name}`);
    if (b.period !== a.period) push("changed", `${name} moved from ${b.period} to ${a.period}`);
    if (!same(b.owner, a.owner)) push("changed", `${name} is now owned by ${a.owner ?? "nobody"} (was ${b.owner ?? "nobody"})`);
    if (!same(b.team, a.team)) push("changed", `${name} moved to ${a.team ?? "the whole workspace"} (was ${b.team ?? "the whole workspace"})`);
    if (b.kind !== a.kind) push("changed", `${name} is now ${a.kind === "stretch" ? "a stretch goal" : "must-hit"}`);
    if (b.horizon !== a.horizon) {
      push("changed", `${name} is now tagged ${a.horizon ? horizonInfo[a.horizon].label : "with no horizon"} (was ${b.horizon ? horizonInfo[b.horizon].label : "untagged"})`);
    }
    if (b.isTopPriority !== a.isTopPriority) push("changed", a.isTopPriority ? `${name} became a top priority` : `${name} is no longer a top priority`);
    if (b.status !== a.status) {
      if (a.status === "closed" && a.finalScore !== null) {
        push("changed", `${name} was closed with a grade of ${a.finalScore.toFixed(1)} (${bandLabel[gradeBand(a.finalScore)]})`);
      } else {
        push("changed", `${name} went from ${statusWords[b.status]} to ${statusWords[a.status]}`);
      }
    }
    changes.push(...keyResultChanges(name, b.keyResults, a.keyResults));
  }
  return changes;
}

function keyResultChanges(objective: string, before: SnapshotKeyResult[], after: SnapshotKeyResult[]): Change[] {
  const section = "Key results";
  const changes: Change[] = [];
  const { pairs, removed, added } = pair(before, after, (k) => k.id, (k) => k.title);
  for (const k of added) {
    changes.push({ section, type: "added", text: `New on ${objective}: ${quote(k.title, 80)}, target ${formatKpiValue(k.targetValue, k.unit)}` });
  }
  for (const k of removed) {
    changes.push({ section, type: "removed", text: `Dropped from ${objective}: ${quote(k.title, 80)}` });
  }
  for (const [b, a] of pairs) {
    if (!same(b.title, a.title)) changes.push({ section, type: "changed", text: `On ${objective}, ${quote(b.title, 80)} is now ${quote(a.title, 80)}` });
    if (b.targetValue !== a.targetValue || !same(b.unit, a.unit)) {
      const direction = a.targetValue === b.targetValue ? "changed" : a.targetValue > b.targetValue ? "raised" : "lowered";
      changes.push({
        section,
        type: "changed",
        text: `Target ${direction} for ${quote(a.title, 80)}: ${formatKpiValue(b.targetValue, b.unit)} → ${formatKpiValue(a.targetValue, a.unit)}`,
      });
    }
  }
  return changes;
}

/** Section names in the order they appear on the page. */
export const sectionOrder = [
  "Purpose",
  "Long-term goal",
  "Values",
  "Diagnosis",
  "Crux",
  "Guiding policy",
  "Winning aspiration",
  "Economic engine",
  ...elementKindList.map((k) => elementKinds[k].label),
  "Horizon mix",
  "Not doing",
  "Annual goals",
  "Objectives",
  "Key results",
];

/** Everything that was added, removed or changed from `before` to `after`, in plain words. */
export function diffSnapshots(before: Snapshot, after: Snapshot): Change[] {
  const changes: Change[] = [];
  changes.push(...textChange("Purpose", before.identity.purpose, after.identity.purpose));
  const goalLine = (i: Snapshot["identity"]) =>
    i.longTermGoal ? `${i.longTermGoal}${i.longTermYear ? ` (by ${i.longTermYear})` : ""}` : null;
  changes.push(...textChange("Long-term goal", goalLine(before.identity), goalLine(after.identity)));
  changes.push(...textChange("Long-term goal", before.identity.vividDescription, after.identity.vividDescription).map((c) => ({ ...c, text: `Picture of success: ${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}` })));

  const values = pair(before.values, after.values, (v) => v.name.toLowerCase(), (v) => v.name);
  for (const v of values.added) changes.push({ section: "Values", type: "added", text: `New value: ${quote(v.name)}` });
  for (const v of values.removed) changes.push({ section: "Values", type: "removed", text: `Value dropped: ${quote(v.name)}` });
  for (const [b, a] of values.pairs) {
    if (!same(b.behaviours, a.behaviours)) changes.push({ section: "Values", type: "changed", text: `What ${quote(a.name)} looks like in practice was rewritten` });
  }

  const s = [
    ["Diagnosis", "diagnosis"],
    ["Crux", "crux"],
    ["Guiding policy", "guidingPolicy"],
    ["Winning aspiration", "aspiration"],
    ["Economic engine", "economicEngine"],
    ["Economic engine", "economicEngineWhy"],
  ] as const;
  for (const [section, key] of s) changes.push(...textChange(section, before.strategy[key], after.strategy[key]));

  for (const kind of elementKindList) {
    const section = elementKinds[kind].label;
    const of = (snap: Snapshot) => snap.elements.filter((e) => e.kind === kind);
    const { pairs, removed, added } = pair(of(before), of(after), (e) => e.id, (e) => e.text);
    for (const e of added) changes.push({ section, type: "added", text: `Added ${quote(e.text)}` });
    for (const e of removed) changes.push({ section, type: "removed", text: `Removed ${quote(e.text)}` });
    for (const [b, a] of pairs) {
      if (!same(b.text, a.text)) changes.push({ section, type: "changed", text: `Changed from ${quote(b.text)} to ${quote(a.text)}` });
    }
  }

  if (horizons.some((h) => before.horizonTarget[h] !== after.horizonTarget[h])) {
    changes.push({
      section: "Horizon mix",
      type: "changed",
      text: `Target mix went from ${mixText(before.horizonTarget)} to ${mixText(after.horizonTarget)}`,
    });
  }

  const parked = pair(before.notDoing, after.notDoing, (n) => n.id, (n) => n.title);
  for (const n of parked.added) {
    changes.push({ section: "Not doing", type: "added", text: `${quote(n.title)} is now on the not-doing list${n.reason ? `: ${n.reason}` : ""}` });
  }
  for (const n of parked.removed) changes.push({ section: "Not doing", type: "removed", text: `${quote(n.title)} is off the not-doing list` });

  changes.push(...objectiveChanges(before, after));
  return changes.sort((a, b) => sectionOrder.indexOf(a.section) - sectionOrder.indexOf(b.section));
}

/** Changes grouped by section, in page order. */
export function groupChanges(changes: Change[]): { section: string; changes: Change[] }[] {
  const groups: { section: string; changes: Change[] }[] = [];
  for (const c of changes) {
    const last = groups[groups.length - 1];
    if (last && last.section === c.section) last.changes.push(c);
    else groups.push({ section: c.section, changes: [c] });
  }
  return groups;
}

/* ---------- Plan against actual ---------- */

/**
 * How one promised objective turned out: graded into a band when closed, still
 * open, dropped (parked or deleted), or added after the plan was made.
 */
export type Outcome = GradeBand | "open" | "dropped" | "added";

export const outcomeLabel: Record<Outcome, string> = {
  ...bandLabel,
  open: "Not closed yet",
  dropped: "Dropped",
  added: "Added later",
};

export type KeyResultOutcome = {
  title: string;
  unit: string | null;
  /** The target in the plan. Null when the key result was added later. */
  plannedTarget: number | null;
  /** The target at the end. Null when the key result was dropped. */
  finalTarget: number | null;
  /** Where it ended. Null when the key result was dropped. */
  finalValue: number | null;
  startValue: number;
  status: "met" | "short" | "dropped" | "added";
};

export type PlanRow = {
  id: string;
  title: string;
  kind: "committed" | "stretch";
  owner: string | null;
  outcome: Outcome;
  finalScore: number | null;
  /** What the closing review said. */
  whatHappened: string | null;
  why: string | null;
  nextTime: string | null;
  keyResults: KeyResultOutcome[];
};

/** True when a value has reached its target, whichever way the target points. */
export function reached(start: number, target: number, value: number): boolean {
  return target >= start ? value >= target : value <= target;
}

/**
 * Sets what a plan promised for one period against what is recorded now.
 * `actual` is the period's goals as they stand today (including parked ones);
 * a promised goal missing from it was deleted.
 */
export function planVsActual(plan: Snapshot, period: string, actual: SnapshotObjective[]) {
  const promised = plan.objectives.filter((o) => o.period === period && o.status !== "parked" && o.status !== "candidate");
  const now = new Map(actual.filter((o) => o.period === period).map((o) => [o.id, o]));
  const rows: PlanRow[] = [];

  for (const p of promised) {
    const a = now.get(p.id);
    now.delete(p.id);
    let outcome: Outcome;
    if (!a || a.status === "parked" || a.status === "candidate") outcome = "dropped";
    else if (a.status === "closed" && a.finalScore !== null) outcome = gradeBand(a.finalScore);
    else outcome = "open";
    const krs = pair(p.keyResults, a && outcome !== "dropped" ? a.keyResults : [], (k) => k.id, (k) => k.title);
    rows.push({
      id: p.id,
      title: a?.title ?? p.title,
      kind: a?.kind ?? p.kind,
      owner: a?.owner ?? p.owner,
      outcome,
      finalScore: outcome === "dropped" ? null : (a?.finalScore ?? null),
      whatHappened: a?.reviewWhatHappened ?? null,
      why: a?.reviewWhy ?? null,
      nextTime: a?.reviewNextTime ?? null,
      keyResults: [
        ...p.keyResults.map((k): KeyResultOutcome => {
          const match = krs.pairs.find(([b]) => b === k)?.[1];
          if (!match) {
            return { title: k.title, unit: k.unit, plannedTarget: k.targetValue, finalTarget: null, finalValue: null, startValue: k.startValue, status: "dropped" };
          }
          return {
            title: match.title,
            unit: match.unit ?? k.unit,
            plannedTarget: k.targetValue,
            finalTarget: match.targetValue,
            finalValue: match.currentValue,
            startValue: k.startValue,
            // Judged against what was promised, not a target moved later.
            status: reached(k.startValue, k.targetValue, match.currentValue) ? "met" : "short",
          };
        }),
        ...krs.added.map((k): KeyResultOutcome => ({
          title: k.title,
          unit: k.unit,
          plannedTarget: null,
          finalTarget: k.targetValue,
          finalValue: k.currentValue,
          startValue: k.startValue,
          status: "added",
        })),
      ],
    });
  }

  for (const a of now.values()) {
    if (a.status === "parked" || a.status === "candidate") continue;
    rows.push({
      id: a.id,
      title: a.title,
      kind: a.kind,
      owner: a.owner,
      outcome: "added",
      finalScore: a.finalScore,
      whatHappened: a.reviewWhatHappened,
      why: a.reviewWhy,
      nextTime: a.reviewNextTime,
      keyResults: a.keyResults.map((k) => ({
        title: k.title,
        unit: k.unit,
        plannedTarget: null,
        finalTarget: k.targetValue,
        finalValue: k.currentValue,
        startValue: k.startValue,
        status: "added",
      })),
    });
  }

  const count = (o: Outcome) => rows.filter((r) => r.outcome === o).length;
  const graded = rows.filter((r) => r.outcome !== "dropped" && r.finalScore !== null).map((r) => r.finalScore!);
  return {
    rows,
    summary: {
      promised: promised.length,
      delivered: count("delivered"),
      progress: count("progress"),
      missed: count("missed"),
      open: count("open"),
      dropped: count("dropped"),
      added: count("added"),
      average: graded.length ? Math.round((graded.reduce((a, b) => a + b, 0) / graded.length) * 100) / 100 : null,
    },
  };
}

/** One line that sums up how a period's plan turned out. */
export function planSummaryLine(s: ReturnType<typeof planVsActual>["summary"]): string {
  if (s.promised === 0) return "The plan held no objectives for this period.";
  const parts = [`${s.delivered} delivered`];
  if (s.progress) parts.push(`${s.progress} made progress`);
  if (s.missed) parts.push(`${s.missed} missed`);
  if (s.open) parts.push(`${s.open} not closed yet`);
  if (s.dropped) parts.push(`${s.dropped} dropped`);
  const added = s.added ? ` ${plural(s.added, "objective was", "objectives were")} added along the way.` : "";
  return `${plural(s.promised, "objective")} promised: ${parts.join(", ")}.${added}`;
}
