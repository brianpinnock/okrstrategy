import { confidenceSignal, worstSignal } from "./confidence";
import { type KpiStatus, type Trend, formatKpiValue, statusLabel } from "./kpi";
import { DEFAULT_MIX, type Horizon, type Mix, horizonInfo, horizonMix, mixLine, mixVerdict } from "./horizon";
import { formatPercent, objectiveProgress } from "./progress";
import { type ElementKind, elementKinds } from "./strategy";

/**
 * The one-page strategy: the whole plan on a single page, read from the top
 * (why we exist) down to the bottom (what we have chosen not to do). Built from
 * the same records as the rest of the app; this file is pure so it can be tested.
 *
 * The idea of a strategy on one page comes from many sources (Harnish 2002, the
 * OGSM tradition); this layout is our own.
 */

type KeyResultLike = { startValue: number; targetValue: number; currentValue: number };

export type GoalInput = {
  id: string;
  title: string;
  level: "annual" | "quarterly";
  period: string;
  status: "candidate" | "active" | "parked" | "closed";
  isTopPriority: boolean;
  kind: "committed" | "stretch";
  horizon?: Horizon | null;
  parentId: string | null;
  choiceId: string | null;
  parkedReason: string | null;
  owner: { name: string };
  team: { id: string; name: string } | null;
  keyResults: (KeyResultLike & { checkIns?: { confidence: number }[] })[];
};

export type KpiInput = {
  id: string;
  name: string;
  unit: string | null;
  target: number | null;
  isEngine: boolean;
  owner: { name: string };
  team: { name: string } | null;
  summary: { status: KpiStatus; trend: Trend; latest: { value: number } | null };
};

export type OnePageInput = {
  workspaceName: string;
  year: string;
  quarter: string;
  identity: {
    purpose: string | null;
    longTermGoal: string | null;
    longTermYear: number | null;
  } | null;
  values: { name: string; behaviours: string | null }[];
  strategy: {
    diagnosis: string | null;
    crux: string | null;
    guidingPolicy: string | null;
    aspiration: string | null;
    economicEngine: string | null;
  } | null;
  elements: { id: string; kind: ElementKind; text: string }[];
  goals: GoalInput[];
  kpis: KpiInput[];
  /** The target mix across the horizons; the 70/20/10 rule of thumb when left out. */
  horizonTarget?: Mix;
};

export type Flag = "low" | "falling" | null;

export type OnePageObjective = {
  id: string;
  title: string;
  progress: number;
  flag: Flag;
  isTopPriority: boolean;
  stretch: boolean;
  owner: string;
  /** The annual goal it serves, if any. */
  serves: string | null;
  horizon: Horizon | null;
};

export type OnePage = {
  workspaceName: string;
  year: string;
  quarter: string;
  why: {
    purpose: string | null;
    longTermGoal: string | null;
    longTermYear: number | null;
    values: string[];
  };
  strategy: {
    challenge: string | null;
    guidingPolicy: string | null;
    aspiration: string | null;
    economicEngine: string | null;
    lists: { kind: ElementKind; label: string; items: string[] }[];
    momentum: string[];
  };
  annualGoals: {
    id: string;
    title: string;
    progress: number;
    choice: string | null;
    quarterly: number;
    horizon: Horizon | null;
  }[];
  /** This year's goals and this quarter's objectives across the horizons, in one line; null when none is tagged. */
  horizonMix: { line: string; verdict: string } | null;
  /** Objectives for the quarter, whole workspace first, then each team by name. */
  byTeam: { team: string | null; objectives: OnePageObjective[] }[];
  kpis: {
    id: string;
    name: string;
    value: string | null;
    target: string | null;
    status: KpiStatus;
    isEngine: boolean;
    owner: string;
    team: string | null;
  }[];
  notDoing: { id: string; title: string; reason: string | null }[];
  /** True when nothing at all has been written yet. */
  empty: boolean;
};

/** Which element lists the strategy section shows, in reading order. */
const LIST_KINDS: ElementKind[] = ["where_to_play", "how_to_win", "capability", "coherent_action"];

export const NOT_DOING_LIMIT = 6;

const flagOf = (g: GoalInput): Flag => {
  const status = worstSignal(
    g.keyResults.map((kr) => confidenceSignal([...(kr.checkIns ?? [])].reverse().map((c) => c.confidence))),
  );
  return status === "low" || status === "falling" ? status : null;
};

const periodYear = (period: string) => period.slice(0, 4);

export function buildOnePage(input: OnePageInput): OnePage {
  const { year, quarter } = input;
  const elementText = new Map(input.elements.map((e) => [e.id, e.text]));
  const active = input.goals.filter((g) => g.status === "active");

  const annual = active.filter((g) => g.level === "annual" && g.period === year);
  const annualTitle = new Map(annual.map((g) => [g.id, g.title]));
  const thisQuarter = active.filter((g) => g.level === "quarterly" && g.period === quarter);

  const groups = new Map<string | null, { team: string | null; objectives: OnePageObjective[] }>();
  for (const g of thisQuarter) {
    const key = g.team?.id ?? null;
    if (!groups.has(key)) groups.set(key, { team: g.team?.name ?? null, objectives: [] });
    groups.get(key)!.objectives.push({
      id: g.id,
      title: g.title,
      progress: objectiveProgress(g.keyResults),
      flag: flagOf(g),
      isTopPriority: g.isTopPriority,
      stretch: g.kind === "stretch",
      owner: g.owner.name,
      serves: g.parentId ? (annualTitle.get(g.parentId) ?? null) : null,
      horizon: g.horizon ?? null,
    });
  }
  for (const group of groups.values()) {
    group.objectives.sort((a, b) => Number(b.isTopPriority) - Number(a.isTopPriority));
  }
  const quarterGroups = [...groups.values()].sort((a, b) =>
    a.team === null ? -1 : b.team === null ? 1 : a.team.localeCompare(b.team),
  );

  const s = input.strategy;
  const challenge = [s?.diagnosis, s?.crux].filter(Boolean).join(" ") || null;
  const lists = LIST_KINDS.map((kind) => ({
    kind,
    label: elementKinds[kind].label,
    items: input.elements.filter((e) => e.kind === kind).map((e) => e.text),
  })).filter((l) => l.items.length > 0);
  const momentum = input.elements.filter((e) => e.kind === "momentum_step").map((e) => e.text);

  const kpis = [...input.kpis]
    .sort((a, b) => Number(b.isEngine) - Number(a.isEngine))
    .map((k) => ({
      id: k.id,
      name: k.name,
      value: k.summary.latest ? formatKpiValue(k.summary.latest.value, k.unit) : null,
      target: k.target === null ? null : formatKpiValue(k.target, k.unit),
      status: k.summary.status,
      isEngine: k.isEngine,
      owner: k.owner.name,
      team: k.team?.name ?? null,
    }));

  const notDoing = input.goals
    .filter((g) => g.status === "parked" && (g.period === quarter || periodYear(g.period) === year))
    .slice(0, NOT_DOING_LIMIT)
    .map((g) => ({ id: g.id, title: g.title, reason: g.parkedReason }));

  const why = {
    purpose: input.identity?.purpose ?? null,
    longTermGoal: input.identity?.longTermGoal ?? null,
    longTermYear: input.identity?.longTermYear ?? null,
    values: input.values.map((v) => v.name),
  };

  const page: OnePage = {
    workspaceName: input.workspaceName,
    year,
    quarter,
    why,
    strategy: {
      challenge,
      guidingPolicy: s?.guidingPolicy ?? null,
      aspiration: s?.aspiration ?? null,
      economicEngine: s?.economicEngine ?? null,
      lists,
      momentum,
    },
    annualGoals: annual.map((g) => ({
      id: g.id,
      title: g.title,
      progress: objectiveProgress(g.keyResults),
      choice: g.choiceId ? (elementText.get(g.choiceId) ?? null) : null,
      quarterly: thisQuarter.filter((q) => q.parentId === g.id).length,
      horizon: g.horizon ?? null,
    })),
    horizonMix: null,
    byTeam: quarterGroups,
    kpis,
    notDoing,
    empty: false,
  };
  const mix = horizonMix(
    [...annual, ...thisQuarter].map((g) => ({ horizon: g.horizon ?? null, progress: objectiveProgress(g.keyResults) })),
  );
  if (mix.byCount) {
    page.horizonMix = { line: mixLine(mix), verdict: mixVerdict(mix, input.horizonTarget ?? DEFAULT_MIX).text };
  }
  page.empty =
    !why.purpose &&
    !why.longTermGoal &&
    why.values.length === 0 &&
    !challenge &&
    !page.strategy.guidingPolicy &&
    lists.length === 0 &&
    annual.length === 0 &&
    thisQuarter.length === 0 &&
    kpis.length === 0;
  return page;
}

/* ---------- Spreadsheet export ---------- */

const CSV_HEADER = ["Section", "Item", "Detail", "Status", "Progress", "Owner", "Team"];

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  // Stop spreadsheets treating text as a formula.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const flagText = (flag: Flag) => (flag === "low" ? "Low confidence" : flag === "falling" ? "Confidence falling" : "");

/** The one-page strategy as CSV rows, one item per row, for spreadsheets. */
export function onePageCsv(page: OnePage): string {
  const rows: (string | number | null)[][] = [CSV_HEADER];
  const add = (...row: (string | number | null)[]) =>
    rows.push([...row, ...Array<null>(Math.max(0, CSV_HEADER.length - row.length)).fill(null)]);

  if (page.why.purpose) add("Purpose", page.why.purpose);
  for (const v of page.why.values) add("Values", v);
  if (page.why.longTermGoal) add("Long-term goal", page.why.longTermGoal, page.why.longTermYear ? `By ${page.why.longTermYear}` : null);
  if (page.strategy.challenge) add("Challenge", page.strategy.challenge);
  if (page.strategy.guidingPolicy) add("Guiding policy", page.strategy.guidingPolicy);
  if (page.strategy.aspiration) add("Aspiration", page.strategy.aspiration);
  for (const list of page.strategy.lists) for (const item of list.items) add(list.label, item);
  if (page.strategy.economicEngine) add("Economic engine", page.strategy.economicEngine);
  page.strategy.momentum.forEach((step, i) => add("Momentum loop", step, `Step ${i + 1}`));
  for (const g of page.annualGoals) {
    const detail = [g.horizon ? horizonInfo[g.horizon].label : null, g.choice ? `Serves: ${g.choice}` : null].filter(Boolean).join("; ");
    add(`Goals for ${page.year}`, g.title, detail || null, null, formatPercent(g.progress));
  }
  for (const group of page.byTeam) {
    for (const o of group.objectives) {
      const detail = [
        o.isTopPriority ? "Top priority" : null,
        o.stretch ? "Stretch" : null,
        o.horizon ? horizonInfo[o.horizon].label : null,
        o.serves ? `Serves: ${o.serves}` : null,
      ]
        .filter(Boolean)
        .join("; ");
      add(`Objectives ${page.quarter}`, o.title, detail || null, flagText(o.flag) || null, formatPercent(o.progress), o.owner, group.team ?? "Whole workspace");
    }
  }
  if (page.horizonMix) add("Horizons", page.horizonMix.line, page.horizonMix.verdict);
  for (const k of page.kpis) {
    const detail = [k.value ? `Now ${k.value}` : "No readings", k.target ? `target ${k.target}` : null, k.isEngine ? "economic engine" : null]
      .filter(Boolean)
      .join("; ");
    add("KPIs", k.name, detail, statusLabel[k.status], null, k.owner, k.team);
  }
  for (const n of page.notDoing) add("Not doing", n.title, n.reason);

  // A byte-order mark so Excel reads the file as UTF-8.
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
