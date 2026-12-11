/**
 * The strategy check: rule checks that look for the signs of a weak strategy.
 *
 * Grouped after Richard Rumelt's hallmarks of bad strategy ("The perils of bad
 * strategy", McKinsey Quarterly, 2011; Good Strategy/Bad Strategy, 2011):
 * failing to face the challenge, mistaking goals for strategy, fluff, and
 * objectives that can't be done. Two more groups come from Michael Porter
 * ("What Is Strategy?", HBR, 1996: strategy needs trade-offs) and Gary Klein
 * (the pre-mortem, HBR, 2007).
 */

import { OBJECTIVE_LIMIT } from "./focus";
import { type Horizon, type Mix, MIX_TOLERANCE, horizonInfo, horizonMix, mixVerdict, noFutureBets } from "./horizon";
import { type RiskStatus, riskLevel } from "./risk";
import { type ElementKind, strategyGaps } from "./strategy";

/** More active goals than this for one year, and nothing is really a priority. */
export const ANNUAL_GOAL_LIMIT = 5;
/** A diagnosis shorter than this many words rarely says what makes the challenge hard. */
export const DIAGNOSIS_MIN_WORDS = 15;

export type CheckGroup = "challenge" | "policy" | "plain" | "objectives" | "horizons" | "tradeoffs" | "risks";

export const checkGroups: Record<CheckGroup, { title: string; hint: string }> = {
  challenge: {
    title: "Faces the challenge",
    hint: "A strategy starts by saying what is going on and what makes it hard.",
  },
  policy: {
    title: "Is more than a list of goals",
    hint: "Goals say what you want. A strategy says how you will deal with the challenge.",
  },
  plain: {
    title: "Says it plainly",
    hint: "Buzzwords make a strategy sound clever while hiding whether there is any thinking behind it.",
  },
  objectives: {
    title: "Has goals that can be done",
    hint: "A few goals, each tied to a choice, each with a way to tell whether it worked.",
  },
  horizons: {
    title: "Builds what comes next",
    hint: "Today's business pays the bills. Some goals should build the next one, and a few should explore.",
  },
  tradeoffs: {
    title: "Makes trade-offs",
    hint: "Choosing what not to do is what makes a strategy a strategy.",
  },
  risks: {
    title: "Knows its risks",
    hint: "Imagine each goal has failed and ask why, before it happens.",
  },
};

export const groupOrder: CheckGroup[] = ["challenge", "policy", "plain", "objectives", "horizons", "tradeoffs", "risks"];

export type CheckItem = { label: string; href?: string };

export type StrategyCheck = {
  id: string;
  group: CheckGroup;
  ok: boolean;
  /** How much a failed check matters: a problem is a gap in the strategy, a warning a weakness. */
  severity: "problem" | "warning";
  title: string;
  detail?: string;
  items?: CheckItem[];
  fix?: { label: string; href: string };
};

export type CheckInput = {
  year: string;
  quarter: string;
  today: string;
  strategy: {
    diagnosis: string | null;
    crux: string | null;
    guidingPolicy: string | null;
    aspiration: string | null;
    economicEngine: string | null;
  } | null;
  elements: { id: string; kind: ElementKind; text: string }[];
  /** Active goals and objectives. */
  goals: {
    id: string;
    title: string;
    level: "annual" | "quarterly";
    period: string;
    choiceId: string | null;
    parentId: string | null;
    keyResultCount: number;
    team: { id: string; name: string } | null;
    horizon: Horizon | null;
  }[];
  /** The target mix across the horizons. */
  horizonTarget: Mix;
  /** Not doing entries, with the period they were parked in. */
  notDoing: { period: string }[];
  /** Risks of every status. */
  risks: {
    id: string;
    title: string;
    objectiveId: string | null;
    status: RiskStatus;
    likelihood: number | null;
    impact: number | null;
    ownerId: string | null;
    mitigation: string | null;
    reviewOn: string | null;
  }[];
  /** Objectives that have had a pre-mortem. */
  premortemObjectiveIds: string[];
};

/**
 * Words and phrases that usually stand in for thinking. Matched as whole words,
 * case ignored. Kept short on purpose: each one should almost never be the
 * clearest way to say something.
 */
export const BUZZWORDS = [
  "best-in-class",
  "best in class",
  "best of breed",
  "best practice",
  "best practices",
  "customer-centric",
  "cutting-edge",
  "cutting edge",
  "disruptive",
  "empower",
  "empowering",
  "excellence",
  "game-changer",
  "game-changing",
  "holistic",
  "leverage",
  "leveraging",
  "move the needle",
  "next-generation",
  "next-gen",
  "paradigm",
  "seamless",
  "seamlessly",
  "synergy",
  "synergies",
  "thought leader",
  "thought leadership",
  "transformational",
  "unlock value",
  "value-add",
  "value-added",
  "world-class",
  "world class",
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const buzzPattern = new RegExp(
  `(?<![\\w-])(${[...BUZZWORDS].sort((a, b) => b.length - a.length).map(escape).join("|")})(?![\\w-])`,
  "gi",
);

/** The buzzwords in a piece of text, lower case, each once. */
export function findBuzzwords(text: string | null | undefined): string[] {
  if (!text) return [];
  return [...new Set([...text.matchAll(buzzPattern)].map((m) => m[1].toLowerCase()))];
}

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
const filled = (text: string | null | undefined): text is string => Boolean(text?.trim());
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const goalLink = (g: { id: string; title: string }): CheckItem => ({ label: g.title, href: `/objectives/${g.id}` });
const riskLink = (r: { id: string; title: string }): CheckItem => ({ label: r.title, href: `/risks/${r.id}` });

const fieldName = {
  diagnosis: "the diagnosis",
  crux: "the crux",
  guidingPolicy: "the guiding policy",
  aspiration: "the winning aspiration",
  economicEngine: "the economic engine",
} as const;

export function checkStrategy(input: CheckInput): StrategyCheck[] {
  const { strategy, elements, goals, year, quarter } = input;
  const checks: StrategyCheck[] = [];
  const add = (check: StrategyCheck) => checks.push(check);
  const editStrategy = { label: "Edit the strategy", href: "/strategy/core" };
  const byKind = (kind: ElementKind) => elements.filter((e) => e.kind === kind);

  const annual = goals.filter((g) => g.level === "annual");
  const annualThisYear = annual.filter((g) => g.period === year);
  const quarterly = goals.filter((g) => g.level === "quarterly");
  const thisQuarter = quarterly.filter((g) => g.period === quarter);

  /* ---- Faces the challenge ---- */
  const diagnosis = strategy?.diagnosis ?? null;
  add({
    id: "diagnosis",
    group: "challenge",
    ok: filled(diagnosis),
    severity: "problem",
    title: filled(diagnosis) ? "The challenge is written down" : "No diagnosis yet",
    detail: filled(diagnosis)
      ? undefined
      : "Say what is going on and what makes it hard. Without a diagnosis there is no way to tell whether the rest of the strategy deals with anything.",
    fix: filled(diagnosis) ? undefined : editStrategy,
  });
  if (filled(diagnosis)) {
    const short = words(diagnosis) < DIAGNOSIS_MIN_WORDS;
    add({
      id: "diagnosis-depth",
      group: "challenge",
      ok: !short,
      severity: "warning",
      title: short ? "The diagnosis is very short" : "The diagnosis has some depth",
      detail: short
        ? "A line or two rarely says why the challenge is hard. Name the obstacle and what causes it."
        : undefined,
      fix: short ? editStrategy : undefined,
    });
  }
  add({
    id: "crux",
    group: "challenge",
    ok: filled(strategy?.crux),
    severity: "warning",
    title: filled(strategy?.crux) ? "The crux is named" : "No crux named",
    detail: filled(strategy?.crux)
      ? undefined
      : "Pick the one part of the challenge that matters most and can be tackled now, so effort goes there first.",
    fix: filled(strategy?.crux) ? undefined : editStrategy,
  });

  /* ---- Is more than a list of goals ---- */
  const policy = filled(strategy?.guidingPolicy);
  add({
    id: "guiding-policy",
    group: "policy",
    ok: policy,
    severity: "problem",
    title: policy
      ? "There is a guiding policy"
      : annual.length > 0
        ? `${plural(annual.length, "annual goal")} but no guiding policy`
        : "No guiding policy yet",
    detail: policy
      ? undefined
      : "The guiding policy is the overall approach to the challenge. It should rule some actions out. Without it, goals are wishes.",
    fix: policy ? undefined : editStrategy,
  });
  const actions = byKind("coherent_action");
  add({
    id: "coherent-actions",
    group: "policy",
    ok: actions.length > 0,
    severity: "warning",
    title: actions.length > 0 ? `${plural(actions.length, "coherent action")} carry out the policy` : "No coherent actions",
    detail:
      actions.length > 0
        ? undefined
        : "List the few co-ordinated moves that put the guiding policy into practice.",
    fix: actions.length > 0 ? undefined : editStrategy,
  });
  const where = byKind("where_to_play").length;
  const how = byKind("how_to_win").length;
  add({
    id: "choices",
    group: "policy",
    ok: where > 0 && how > 0,
    severity: "warning",
    title:
      where > 0 && how > 0
        ? "Where to play and how to win are both chosen"
        : where === 0 && how === 0
          ? "No choices about where to play or how to win"
          : where === 0
            ? "No choice about where to play"
            : "No choice about how to win",
    detail:
      where > 0 && how > 0
        ? undefined
        : "Say which customers and markets you will serve, and why they will choose you there.",
    fix: where > 0 && how > 0 ? undefined : editStrategy,
  });

  /* ---- Says it plainly ---- */
  const buzz: CheckItem[] = [];
  for (const key of Object.keys(fieldName) as (keyof typeof fieldName)[]) {
    for (const word of findBuzzwords(strategy?.[key])) buzz.push({ label: `“${word}” in ${fieldName[key]}` });
  }
  for (const e of elements) {
    for (const word of findBuzzwords(e.text)) buzz.push({ label: `“${word}” in “${e.text}”` });
  }
  for (const g of [...annualThisYear, ...thisQuarter]) {
    for (const word of findBuzzwords(g.title)) buzz.push({ label: `“${word}” in “${g.title}”`, href: `/objectives/${g.id}` });
  }
  add({
    id: "buzzwords",
    group: "plain",
    ok: buzz.length === 0,
    severity: "warning",
    title: buzz.length === 0 ? "No buzzwords found" : `${plural(buzz.length, "buzzword")} to replace`,
    detail:
      buzz.length === 0
        ? undefined
        : "Say what you actually mean: who does what, for whom, and how you will know.",
    items: buzz,
    fix: buzz.length === 0 ? undefined : editStrategy,
  });

  /* ---- Has goals that can be done ---- */
  const tooManyAnnual = annualThisYear.length > ANNUAL_GOAL_LIMIT;
  add({
    id: "annual-count",
    group: "objectives",
    ok: !tooManyAnnual,
    severity: "warning",
    title: tooManyAnnual
      ? `${annualThisYear.length} annual goals for ${year}`
      : `${plural(annualThisYear.length, "annual goal")} for ${year}`,
    detail: tooManyAnnual
      ? `More than ${ANNUAL_GOAL_LIMIT} goals for one year usually means none of them is really a priority.`
      : undefined,
    fix: tooManyAnnual ? { label: "See the strategy", href: "/strategy" } : undefined,
  });

  const perTeam = new Map<string, { name: string; n: number }>();
  for (const g of thisQuarter) {
    const key = g.team?.id ?? "";
    const entry = perTeam.get(key) ?? { name: g.team?.name ?? "Whole workspace", n: 0 };
    entry.n += 1;
    perTeam.set(key, entry);
  }
  const overloaded = [...perTeam.values()].filter((t) => t.n > OBJECTIVE_LIMIT);
  add({
    id: "quarter-count",
    group: "objectives",
    ok: overloaded.length === 0,
    severity: "warning",
    title:
      overloaded.length === 0
        ? `No team has more than ${OBJECTIVE_LIMIT} objectives in ${quarter}`
        : `Too many objectives in ${quarter}`,
    detail: overloaded.length === 0 ? undefined : `The limit is ${OBJECTIVE_LIMIT} per team, so each one gets real attention.`,
    items: overloaded.map((t) => ({ label: `${t.name}: ${t.n} objectives` })),
  });

  // Annual goals are measured through the quarterly objectives under them, so only those need key results.
  const noKrs = thisQuarter.filter((g) => g.keyResultCount === 0);
  add({
    id: "key-results",
    group: "objectives",
    ok: noKrs.length === 0,
    severity: "problem",
    title:
      noKrs.length === 0
        ? `Every objective in ${quarter} has key results`
        : `${plural(noKrs.length, "objective")} in ${quarter} with no key results`,
    detail: noKrs.length === 0 ? undefined : "Without a measurable result, nobody can tell whether the goal was met.",
    items: noKrs.map(goalLink),
  });

  const { unservedChoices, goalsWithoutChoice } = strategyGaps(
    elements,
    annual.map((g) => ({ ...g, level: g.level as string })),
  );
  if (where + how + byKind("capability").length + byKind("management_system").length + actions.length > 0) {
    add({
      id: "choices-served",
      group: "objectives",
      ok: unservedChoices.length === 0,
      severity: "warning",
      title:
        unservedChoices.length === 0
          ? "Every part of the strategy has a goal behind it"
          : `${plural(unservedChoices.length, "part")} of the strategy with no goal behind ${unservedChoices.length === 1 ? "it" : "them"}`,
      detail:
        unservedChoices.length === 0
          ? undefined
          : "A choice, capability or action nobody is working on is a hope. Link an annual goal to it, or drop it.",
      items: unservedChoices.map((c) => ({ label: c.text })),
      fix: unservedChoices.length === 0 ? undefined : { label: "See the strategy", href: "/strategy" },
    });
    add({
      id: "goals-tied",
      group: "objectives",
      ok: goalsWithoutChoice.length === 0,
      severity: "warning",
      title:
        goalsWithoutChoice.length === 0
          ? "Every annual goal serves a part of the strategy"
          : `${plural(goalsWithoutChoice.length, "annual goal")} not tied to the strategy`,
      detail:
        goalsWithoutChoice.length === 0
          ? undefined
          : "A goal that serves no part of the strategy may be business as usual. Link it, or ask whether it belongs.",
      items: goalsWithoutChoice.map(goalLink),
    });
  }

  const annualIds = new Set(annual.map((g) => g.id));
  const orphans = thisQuarter.filter((g) => !g.parentId || !annualIds.has(g.parentId));
  if (annual.length > 0) {
    add({
      id: "objectives-linked",
      group: "objectives",
      ok: orphans.length === 0,
      severity: "warning",
      title:
        orphans.length === 0
          ? `Every objective in ${quarter} supports an annual goal`
          : `${plural(orphans.length, "objective")} in ${quarter} not linked to an annual goal`,
      detail: orphans.length === 0 ? undefined : "Link each one to the annual goal it moves, or ask why it is there.",
      items: orphans.map(goalLink),
    });
  }

  /* ---- Builds what comes next ---- */
  const currentGoals = [...annualThisYear, ...thisQuarter];
  if (currentGoals.length > 0) {
    const asMix = (list: typeof goals) => horizonMix(list.map((g) => ({ horizon: g.horizon, progress: 0 })));
    const all = asMix(currentGoals);
    const seeHorizons = { label: "See the horizons", href: "/strategy/horizons" };
    const noFuture = noFutureBets(all);
    add({
      id: "horizon-future",
      group: "horizons",
      ok: !noFuture,
      severity: "warning",
      title: noFuture
        ? all.untagged === all.total
          ? "No current goal is tagged with a horizon"
          : "No current goal is tagged Emerging or Options"
        : "Some current goals build or explore what comes next",
      detail: noFuture
        ? "If every goal defends today's business, nobody is building the next one. Tag each goal Core, Emerging or Options, and make room for at least one beyond Core."
        : undefined,
      fix: noFuture ? seeHorizons : undefined,
    });
    const offTarget = (
      [
        [`Annual goals ${year}`, annualThisYear],
        [`Objectives ${quarter}`, thisQuarter],
      ] as const
    )
      .map(([label, list]) => ({ label, verdict: mixVerdict(asMix(list), input.horizonTarget) }))
      .filter((v) => v.verdict.tone === "off");
    if (!noFuture) {
      add({
        id: "horizon-mix",
        group: "horizons",
        ok: offTarget.length === 0,
        severity: "warning",
        title:
          offTarget.length === 0
            ? `The horizon mix is within ${MIX_TOLERANCE} points of target`
            : `The horizon mix is more than ${MIX_TOLERANCE} points off target`,
        detail:
          offTarget.length === 0
            ? undefined
            : "Either the goals or the target need a second look. The target is a choice, not a law.",
        items: offTarget.map((v) => ({ label: `${v.label}: ${v.verdict.text}`, href: "/strategy/horizons" })),
        fix: offTarget.length === 0 ? undefined : seeHorizons,
      });
    }
  }

  /* ---- Makes trade-offs ---- */
  const parkedNow = input.notDoing.filter((n) => n.period === quarter || n.period.startsWith(year)).length;
  add({
    id: "not-doing",
    group: "tradeoffs",
    ok: parkedNow > 0,
    severity: "warning",
    title: parkedNow > 0 ? `${plural(parkedNow, "thing")} on the Not doing list for ${year}` : `Nothing on the Not doing list for ${year}`,
    detail:
      parkedNow > 0
        ? undefined
        : "If the strategy rules nothing out, it isn't choosing. Write down the good ideas you are saying no to, and why.",
    fix: parkedNow > 0 ? undefined : { label: "Open Not doing", href: "/not-doing" },
  });

  /* ---- Knows its risks ---- */
  const examined = new Set([
    ...input.premortemObjectiveIds,
    ...input.risks.map((r) => r.objectiveId).filter((id): id is string => id !== null),
  ]);
  const current = [...annualThisYear, ...thisQuarter];
  const unexamined = current.filter((g) => !examined.has(g.id));
  if (current.length > 0) {
    add({
      id: "premortems",
      group: "risks",
      ok: unexamined.length === 0,
      severity: "warning",
      title:
        unexamined.length === 0
          ? "Every current goal has had its risks looked at"
          : `${plural(unexamined.length, "current goal")} with no pre-mortem or risks`,
      detail:
        unexamined.length === 0
          ? undefined
          : "Run a pre-mortem: imagine it is the end of the period and the goal has failed, then write down why.",
      items: unexamined.map((g) => ({ label: g.title, href: `/objectives/${g.id}/premortem` })),
    });
  }

  const open = input.risks.filter((r) => r.status === "open");
  const high = open.filter((r) => riskLevel(r) === "high");
  const unowned = high.filter((r) => !r.ownerId);
  const noPlan = high.filter((r) => !r.mitigation?.trim());
  const overdue = open.filter((r) => r.reviewOn !== null && r.reviewOn <= input.today);
  const unscored = open.filter((r) => riskLevel(r) === "unscored");
  if (open.length > 0) {
    add({
      id: "risks-scored",
      group: "risks",
      ok: unscored.length === 0,
      severity: "warning",
      title: unscored.length === 0 ? "Every open risk is scored" : `${plural(unscored.length, "open risk")} not scored yet`,
      detail: unscored.length === 0 ? undefined : "Score how likely each one is and how much it would hurt, so the worst get attention first.",
      items: unscored.map(riskLink),
    });
    add({
      id: "risks-owned",
      group: "risks",
      ok: unowned.length === 0,
      severity: "problem",
      title: unowned.length === 0 ? "Every high risk has an owner" : `${plural(unowned.length, "high risk")} with no owner`,
      detail: unowned.length === 0 ? undefined : "A risk nobody owns is a risk nobody is watching.",
      items: unowned.map(riskLink),
    });
    add({
      id: "risks-planned",
      group: "risks",
      ok: noPlan.length === 0,
      severity: "warning",
      title: noPlan.length === 0 ? "Every high risk has a plan" : `${plural(noPlan.length, "high risk")} with no plan`,
      detail: noPlan.length === 0 ? undefined : "Say what is being done to make it less likely or less harmful, or that you accept it.",
      items: noPlan.map(riskLink),
    });
    add({
      id: "risks-reviewed",
      group: "risks",
      ok: overdue.length === 0,
      severity: "warning",
      title: overdue.length === 0 ? "No risk reviews are overdue" : `${plural(overdue.length, "risk")} due for review`,
      items: overdue.map(riskLink),
    });
  }

  return checks;
}

/** Counts for the summary line. */
export function checkSummary(checks: StrategyCheck[]) {
  return {
    passed: checks.filter((c) => c.ok).length,
    problems: checks.filter((c) => !c.ok && c.severity === "problem").length,
    warnings: checks.filter((c) => !c.ok && c.severity === "warning").length,
    total: checks.length,
  };
}

/** The strategy written out as plain text, for a second opinion from Grok. */
export function strategyReviewInput(input: CheckInput): string {
  const s = input.strategy;
  const lines: string[] = [];
  const field = (label: string, value: string | null | undefined) => {
    if (filled(value)) lines.push(`${label}: ${value.trim()}`);
  };
  field("Diagnosis", s?.diagnosis);
  field("Crux", s?.crux);
  field("Guiding policy", s?.guidingPolicy);
  field("Winning aspiration", s?.aspiration);
  field("Economic engine (profit per ...)", s?.economicEngine);
  const kinds: [ElementKind, string][] = [
    ["coherent_action", "Coherent action"],
    ["where_to_play", "Where to play"],
    ["how_to_win", "How to win"],
    ["capability", "Capability"],
    ["management_system", "Management system"],
  ];
  for (const [kind, label] of kinds) {
    for (const e of input.elements.filter((x) => x.kind === kind)) lines.push(`${label}: ${e.text}`);
  }
  for (const g of input.goals.filter((x) => x.level === "annual" && x.period === input.year)) {
    lines.push(`Annual goal ${input.year}${g.horizon ? ` (${horizonInfo[g.horizon].label})` : ""}: ${g.title}`);
  }
  for (const g of input.goals.filter((x) => x.level === "quarterly" && x.period === input.quarter)) {
    const tags = [g.team?.name, g.horizon ? horizonInfo[g.horizon].label : null].filter(Boolean).join(", ");
    lines.push(`Objective ${input.quarter}${tags ? ` (${tags})` : ""}: ${g.title}`);
  }
  lines.push(`Not doing entries this year: ${input.notDoing.filter((n) => n.period.startsWith(input.year)).length}`);
  return lines.join("\n");
}
