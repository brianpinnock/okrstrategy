import { relations, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/** A point in time, stored with its time zone and read as a Date. */
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

const timestamps = {
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

/* ---------- Authentication (tables used by Better Auth) ---------- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  ...timestamps,
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  ...timestamps,
});

/* ---------- Workspaces ---------- */

/**
 * A shared space for one organisation or team: its strategy, goals and KPIs.
 * Everyone signs up with a personal workspace and can be invited to others.
 */
export const workspace = pgTable("workspace", {
  id: id(),
  name: text("name").notNull(),
  ...timestamps,
});

export const memberRoles = ["owner", "admin", "member"] as const;

export const member = pgTable(
  "member",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Owners and admins manage members and settings; everyone can work on goals and KPIs. */
    role: text("role", { enum: memberRoles }).notNull().default("member"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("member_workspace_user_idx").on(t.workspaceId, t.userId),
    index("member_user_id_idx").on(t.userId),
  ],
);

/** A single-use invitation link to join a workspace. */
export const invite = pgTable(
  "invite",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    /** Random secret in the link. */
    token: text("token").notNull().unique(),
    role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
    /** Who the link is for, as a reminder; anyone with the link can use it. */
    note: text("note"),
    createdById: text("created_by_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    acceptedById: text("accepted_by_id").references(() => user.id, { onDelete: "set null" }),
    acceptedAt: ts("accepted_at"),
    ...timestamps,
  },
  (t) => [index("invite_workspace_id_idx").on(t.workspaceId)],
);

/**
 * A group of people inside a workspace who own goals and KPIs together, such
 * as Sales or Platform. Goals with no team belong to the whole workspace.
 */
export const team = pgTable(
  "team",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** What the team is for, in a line. */
    purpose: text("purpose"),
    ...timestamps,
  },
  (t) => [index("team_workspace_id_idx").on(t.workspaceId)],
);

export const teamMember = pgTable(
  "team_member",
  {
    id: id(),
    teamId: text("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Leads can add and remove people in their team. */
    isLead: boolean("is_lead").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("team_member_team_user_idx").on(t.teamId, t.userId),
    index("team_member_user_id_idx").on(t.userId),
  ],
);

/** The three horizons of growth, as stored. Labels live in src/lib/horizon.ts. */
export const horizons = ["core", "emerging", "options"] as const;

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" });

/* ---------- OKRs ---------- */

export const objective = pgTable(
  "objective",
  {
    id: id(),
    workspaceId: workspaceId(),
    /** The person accountable for it. */
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The team that owns it. Empty means the whole workspace. */
    teamId: text("team_id").references((): AnyPgColumn => team.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    description: text("description"),
    /** Where it sits in the cascade: a goal for the year, or an objective for a quarter. */
    level: text("level", { enum: ["annual", "quarterly"] }).notNull().default("quarterly"),
    /** The strategic choice an annual goal serves. */
    choiceId: text("choice_id").references((): AnyPgColumn => strategyElement.id, {
      onDelete: "set null",
    }),
    /** The KPI this goal is meant to move, if any. */
    kpiId: text("kpi_id").references((): AnyPgColumn => kpi.id, { onDelete: "set null" }),
    /** The annual goal a quarterly objective supports. Empty means it links to nothing above it. */
    parentId: text("parent_id").references((): AnyPgColumn => objective.id, {
      onDelete: "set null",
    }),
    /**
     * Planning period: "2027" for an annual goal, "2027-Q1" for a quarterly objective.
     * For a candidate, the period it is proposed for.
     */
    period: text("period").notNull(),
    /**
     * Where the goal is in its life: a scored candidate, an active objective,
     * parked on the "Not doing" list, or closed at the end of its quarter.
     */
    status: text("status", { enum: ["candidate", "active", "parked", "closed"] })
      .notNull()
      .default("active"),
    /**
     * Must-hit (committed: expected to reach 100%) or stretch (aspirational:
     * around 70% counts as success). After Google's committed and aspirational OKRs.
     */
    kind: text("kind", { enum: ["committed", "stretch"] }).notNull().default("committed"),
    /**
     * Which horizon of growth it belongs to: defend and extend today's business,
     * build the next one, or explore future bets. Empty until someone tags it.
     * After Baghai, Coley and White's Three Horizons (1999).
     */
    horizon: text("horizon", { enum: horizons }),
    /** Candidate scores, 1 (low) to 10 (high). Ranked by impact × confidence ÷ effort. */
    impact: integer("impact"),
    confidence: integer("confidence"),
    effort: integer("effort"),
    /** The one objective that matters most in its quarter. At most one per owner and period. */
    isTopPriority: boolean("is_top_priority").notNull().default(false),
    activatedAt: ts("activated_at"),
    /** Why it is on the "Not doing" list. */
    parkedReason: text("parked_reason"),
    parkedAt: ts("parked_at"),
    /** Answer to "What does this replace?" when it was added mid-quarter. */
    replacesObjectiveId: text("replaces_objective_id").references(
      (): AnyPgColumn => objective.id,
      { onDelete: "set null" },
    ),
    /** Why it was added mid-quarter without replacing anything. */
    addedReason: text("added_reason"),
    /** End-of-period grade, 0.0 to 1.0. */
    finalScore: doublePrecision("final_score"),
    closedAt: ts("closed_at"),
    /** The closing review: what happened, why, and what to do differently next time. */
    reviewWhatHappened: text("review_what_happened"),
    reviewWhy: text("review_why"),
    reviewNextTime: text("review_next_time"),
    ...timestamps,
  },
  (t) => [
    index("objective_owner_id_idx").on(t.ownerId),
    index("objective_workspace_status_period_idx").on(t.workspaceId, t.status, t.period),
    // One top priority per team (or for the whole workspace) per period.
    uniqueIndex("objective_one_top_priority_idx")
      .on(t.workspaceId, sql`coalesce(${t.teamId}, '')`, t.period)
      .where(sql`${t.isTopPriority} = true`),
  ],
);

/**
 * The top of the cascade: why the organisation exists and where it is going.
 * One per workspace.
 */
export const identity = pgTable("identity", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => workspace.id, { onDelete: "cascade" }),
  /** Why we exist, beyond making money. */
  purpose: text("purpose"),
  /** A bold goal 10 to 25 years out. */
  longTermGoal: text("long_term_goal"),
  longTermYear: integer("long_term_year"),
  /** What it will look and feel like when the long-term goal is reached. */
  vividDescription: text("vivid_description"),
  ...timestamps,
});

/** Core values, each with the behaviours that show it in practice. */
export const coreValue = pgTable(
  "core_value",
  {
    id: id(),
    workspaceId: workspaceId(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    behaviours: text("behaviours"),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("core_value_workspace_id_idx").on(t.workspaceId)],
);

/**
 * The single-value parts of the strategy: Rumelt's diagnosis and guiding
 * policy, the winning aspiration, and the economic engine.
 */
export const strategy = pgTable("strategy", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => workspace.id, { onDelete: "cascade" }),
  /** What is going on: the challenge the strategy has to deal with. */
  diagnosis: text("diagnosis"),
  /** The single most important part of the challenge that can be tackled now. */
  crux: text("crux"),
  /** The overall approach to the challenge, including what it rules out. */
  guidingPolicy: text("guiding_policy"),
  /** What winning looks like. */
  aspiration: text("aspiration"),
  /** The one denominator that best drives the economics, as in "profit per ___". */
  economicEngine: text("economic_engine"),
  economicEngineWhy: text("economic_engine_why"),
  /**
   * The target mix of goals across the three horizons, in whole percentages
   * adding up to 100. Empty means the common 70/20/10 rule of thumb.
   */
  horizonCore: integer("horizon_core"),
  horizonEmerging: integer("horizon_emerging"),
  horizonOptions: integer("horizon_options"),
  ...timestamps,
});

/** Kinds of strategy element that come as lists. */
export const strategyElementKinds = [
  "coherent_action",
  "where_to_play",
  "how_to_win",
  "capability",
  "management_system",
  "momentum_step",
] as const;

/**
 * The list parts of the strategy: coherent actions, the strategic choices,
 * and the steps of the momentum loop. Annual goals link to one of these.
 */
export const strategyElement = pgTable(
  "strategy_element",
  {
    id: id(),
    workspaceId: workspaceId(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: strategyElementKinds }).notNull(),
    text: text("text").notNull(),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("strategy_element_workspace_kind_idx").on(t.workspaceId, t.kind)],
);

/**
 * A commitment for one week, ideally moving a key result forward.
 * After Christina Wodtke's Monday commitments and Friday wins (Radical Focus, 2015).
 */
export const action = pgTable(
  "action",
  {
    id: id(),
    workspaceId: workspaceId(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** ISO week, e.g. "2026-W50". */
    week: text("week").notNull(),
    text: text("text").notNull(),
    keyResultId: text("key_result_id").references(() => keyResult.id, { onDelete: "set null" }),
    done: boolean("done").notNull().default(false),
    doneAt: ts("done_at"),
    /** How many times it has been moved on to a later week. */
    carriedOver: integer("carried_over").notNull().default(0),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("action_workspace_owner_week_idx").on(t.workspaceId, t.ownerId, t.week)],
);

/**
 * A key performance indicator: a measure of health tracked over time against a
 * target, as in Kaplan and Norton's Balanced Scorecard. Objectives come and go;
 * KPIs keep running, and an objective can be set to move one.
 */
export const kpi = pgTable(
  "kpi",
  {
    id: id(),
    workspaceId: workspaceId(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The team that owns it. Empty means the whole workspace. */
    teamId: text("team_id").references((): AnyPgColumn => team.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    description: text("description"),
    /** Free-text unit, e.g. "%", "clients", "R". */
    unit: text("unit"),
    /** Whether a higher or a lower value is better. */
    direction: text("direction", { enum: ["up", "down"] }).notNull().default("up"),
    /** The value to reach or hold. */
    target: doublePrecision("target"),
    /**
     * The worst value that is still acceptable. Between this and the target the
     * KPI is "watch"; past it, "off target".
     */
    threshold: doublePrecision("threshold"),
    /** How often a new reading is expected. */
    frequency: text("frequency", { enum: ["weekly", "monthly", "quarterly"] })
      .notNull()
      .default("monthly"),
    /** The strategy element this KPI tracks, such as a strategic choice or the economic engine. */
    elementId: text("element_id").references(() => strategyElement.id, { onDelete: "set null" }),
    /** Marks the KPI that measures the economic engine's denominator. */
    isEngine: boolean("is_engine").notNull().default(false),
    archivedAt: ts("archived_at"),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("kpi_workspace_id_idx").on(t.workspaceId)],
);

export const kpiReading = pgTable(
  "kpi_reading",
  {
    id: id(),
    kpiId: text("kpi_id")
      .notNull()
      .references(() => kpi.id, { onDelete: "cascade" }),
    /** Empty once the author's account is deleted: the record stays with the workspace. */
    authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
    /** The date the value applies to, "YYYY-MM-DD". */
    readOn: text("read_on").notNull(),
    value: doublePrecision("value").notNull(),
    note: text("note"),
    ...timestamps,
  },
  (t) => [index("kpi_reading_kpi_read_on_idx").on(t.kpiId, t.readOn)],
);

/**
 * Grok's written summary of the workspace's KPI trends. One per workspace,
 * replaced each time someone asks for a new one.
 */
export const kpiBrief = pgTable(
  "kpi_brief",
  {
    id: id(),
    workspaceId: workspaceId(),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    /** Hash of the KPI data the brief was written from, to tell when it is out of date. */
    fingerprint: text("fingerprint").notNull(),
    /** The brief as JSON (see src/lib/kpi-brief.ts). */
    content: text("content").notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("kpi_brief_workspace_idx").on(t.workspaceId)],
);

/**
 * Grok's written read of a quarter's check-ins for one team, or for the goals
 * that belong to the whole workspace. Replaced each time someone asks again.
 */
export const checkinBrief = pgTable(
  "checkin_brief",
  {
    id: id(),
    workspaceId: workspaceId(),
    /** A team id, or "workspace" for goals with no team. */
    scopeKey: text("scope_key").notNull(),
    period: text("period").notNull(),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    /** Hash of the check-in data the brief was written from, to tell when it is out of date. */
    fingerprint: text("fingerprint").notNull(),
    /** The brief as JSON (see src/lib/checkin-brief.ts). */
    content: text("content").notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("checkin_brief_scope_idx").on(t.workspaceId, t.scopeKey, t.period)],
);

/** The Friday look back on a week. */
export const weekReview = pgTable(
  "week_review",
  {
    id: id(),
    workspaceId: workspaceId(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    week: text("week").notNull(),
    /** Wins beyond the ticked-off actions. */
    wins: text("wins"),
    /** What got in the way, and what to change next week. */
    learned: text("learned"),
    ...timestamps,
  },
  (t) => [uniqueIndex("week_review_workspace_owner_week_idx").on(t.workspaceId, t.ownerId, t.week)],
);

/**
 * A recorded decision to go over a focus limit: more active objectives in a
 * quarter, or more key results on one objective, than the limit allows.
 */
export const focusOverride = pgTable(
  "focus_override",
  {
    id: id(),
    workspaceId: workspaceId(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    objectiveId: text("objective_id")
      .notNull()
      .references(() => objective.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["objectives", "key_results"] }).notNull(),
    limit: integer("limit").notNull(),
    /** How many there are once this one is added. */
    count: integer("count").notNull(),
    reason: text("reason").notNull(),
    ...timestamps,
  },
  (t) => [index("focus_override_workspace_id_idx").on(t.workspaceId)],
);

export const keyResult = pgTable(
  "key_result",
  {
    id: id(),
    objectiveId: text("objective_id")
      .notNull()
      .references(() => objective.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    startValue: doublePrecision("start_value").notNull().default(0),
    targetValue: doublePrecision("target_value").notNull(),
    currentValue: doublePrecision("current_value").notNull().default(0),
    /** Free-text unit, e.g. "%", "clients", "R". */
    unit: text("unit"),
    ...timestamps,
  },
  (t) => [index("key_result_objective_id_idx").on(t.objectiveId)],
);

export const checkIn = pgTable(
  "check_in",
  {
    id: id(),
    keyResultId: text("key_result_id")
      .notNull()
      .references(() => keyResult.id, { onDelete: "cascade" }),
    /** Empty once the author's account is deleted: the record stays with the workspace. */
    authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
    value: doublePrecision("value").notNull(),
    /** How confident the owner is of hitting the target, 1 (low) to 10 (high). */
    confidence: integer("confidence").notNull(),
    note: text("note"),
    ...timestamps,
  },
  (t) => [index("check_in_key_result_id_idx").on(t.keyResultId)],
);

export const objectiveRelations = relations(objective, ({ many, one }) => ({
  owner: one(user, { fields: [objective.ownerId], references: [user.id] }),
  keyResults: many(keyResult),
  risks: many(risk),
  premortems: many(premortem),
  overrides: many(focusOverride),
  parent: one(objective, {
    fields: [objective.parentId],
    references: [objective.id],
    relationName: "cascade",
  }),
  children: many(objective, { relationName: "cascade" }),
  choice: one(strategyElement, {
    fields: [objective.choiceId],
    references: [strategyElement.id],
  }),
  kpi: one(kpi, { fields: [objective.kpiId], references: [kpi.id] }),
  team: one(team, { fields: [objective.teamId], references: [team.id] }),
}));

export const kpiRelations = relations(kpi, ({ many, one }) => ({
  readings: many(kpiReading),
  objectives: many(objective),
  element: one(strategyElement, { fields: [kpi.elementId], references: [strategyElement.id] }),
  owner: one(user, { fields: [kpi.ownerId], references: [user.id] }),
  team: one(team, { fields: [kpi.teamId], references: [team.id] }),
}));

export const checkinBriefRelations = relations(checkinBrief, ({ one }) => ({
  createdBy: one(user, { fields: [checkinBrief.createdById], references: [user.id] }),
}));

export const kpiBriefRelations = relations(kpiBrief, ({ one }) => ({
  createdBy: one(user, { fields: [kpiBrief.createdById], references: [user.id] }),
}));

export const kpiReadingRelations = relations(kpiReading, ({ one }) => ({
  kpi: one(kpi, { fields: [kpiReading.kpiId], references: [kpi.id] }),
}));

export const strategyElementRelations = relations(strategyElement, ({ many }) => ({
  goals: many(objective),
  kpis: many(kpi),
}));

export const focusOverrideRelations = relations(focusOverride, ({ one }) => ({
  objective: one(objective, { fields: [focusOverride.objectiveId], references: [objective.id] }),
}));

export const keyResultRelations = relations(keyResult, ({ many, one }) => ({
  objective: one(objective, { fields: [keyResult.objectiveId], references: [objective.id] }),
  checkIns: many(checkIn),
  actions: many(action),
}));

export const actionRelations = relations(action, ({ one }) => ({
  keyResult: one(keyResult, { fields: [action.keyResultId], references: [keyResult.id] }),
}));

export const checkInRelations = relations(checkIn, ({ one }) => ({
  keyResult: one(keyResult, { fields: [checkIn.keyResultId], references: [keyResult.id] }),
  author: one(user, { fields: [checkIn.authorId], references: [user.id] }),
}));

export const workspaceRelations = relations(workspace, ({ many }) => ({
  members: many(member),
  invites: many(invite),
}));

export const memberRelations = relations(member, ({ one }) => ({
  workspace: one(workspace, { fields: [member.workspaceId], references: [workspace.id] }),
  user: one(user, { fields: [member.userId], references: [user.id] }),
}));

export const inviteRelations = relations(invite, ({ one }) => ({
  workspace: one(workspace, { fields: [invite.workspaceId], references: [workspace.id] }),
}));

export const teamRelations = relations(team, ({ many }) => ({
  members: many(teamMember),
  objectives: many(objective),
  kpis: many(kpi),
}));

export const teamMemberRelations = relations(teamMember, ({ one }) => ({
  team: one(team, { fields: [teamMember.teamId], references: [team.id] }),
  user: one(user, { fields: [teamMember.userId], references: [user.id] }),
}));

/* ---------- Pre-mortems and risks ---------- */

/**
 * A pre-mortem on an objective: imagine it has already failed and write down why.
 * After Gary Klein, "Performing a Project Premortem" (HBR, 2007). Each reason
 * becomes a risk that can be scored, owned and watched.
 */
export const premortem = pgTable(
  "premortem",
  {
    id: id(),
    workspaceId: workspaceId(),
    objectiveId: text("objective_id")
      .notNull()
      .references(() => objective.id, { onDelete: "cascade" }),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    /** Who took part, as free text. */
    participants: text("participants"),
    /** What the team will change in the plan because of what came up. */
    changes: text("changes"),
    ...timestamps,
  },
  (t) => [index("premortem_objective_idx").on(t.objectiveId)],
);

export const riskStatuses = ["open", "closed", "happened"] as const;
export const riskResponses = ["reduce", "avoid", "share", "accept"] as const;

/**
 * Something that could stop an objective (or the strategy as a whole) from
 * succeeding, scored by likelihood and impact from 1 to 5.
 */
export const risk = pgTable(
  "risk",
  {
    id: id(),
    workspaceId: workspaceId(),
    /** The objective it threatens. Empty means the strategy as a whole. */
    objectiveId: text("objective_id").references(() => objective.id, { onDelete: "cascade" }),
    /** The pre-mortem it came from, if any. */
    premortemId: text("premortem_id").references(() => premortem.id, { onDelete: "set null" }),
    ownerId: text("owner_id").references(() => user.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    detail: text("detail"),
    /** 1 (rare) to 5 (almost certain). Empty until someone scores it. */
    likelihood: integer("likelihood"),
    /** 1 (minor) to 5 (severe). */
    impact: integer("impact"),
    response: text("response", { enum: riskResponses }),
    /** What is being done about it. */
    mitigation: text("mitigation"),
    /** When to look at it again, "YYYY-MM-DD". */
    reviewOn: text("review_on"),
    status: text("status", { enum: riskStatuses }).notNull().default("open"),
    closedAt: ts("closed_at"),
    ...timestamps,
  },
  (t) => [
    index("risk_workspace_status_idx").on(t.workspaceId, t.status),
    index("risk_objective_idx").on(t.objectiveId),
  ],
);

export const premortemRelations = relations(premortem, ({ many, one }) => ({
  objective: one(objective, { fields: [premortem.objectiveId], references: [objective.id] }),
  createdBy: one(user, { fields: [premortem.createdById], references: [user.id] }),
  risks: many(risk),
}));

export const riskRelations = relations(risk, ({ one }) => ({
  objective: one(objective, { fields: [risk.objectiveId], references: [objective.id] }),
  premortem: one(premortem, { fields: [risk.premortemId], references: [premortem.id] }),
  owner: one(user, { fields: [risk.ownerId], references: [user.id] }),
}));

/* ---------- Decision log ---------- */

export const decisionStatuses = ["proposed", "decided", "superseded", "withdrawn"] as const;
export const decisionReversibility = ["two_way", "one_way"] as const;
export const reviewGrades = ["good", "mixed", "poor"] as const;

/**
 * A decision record: numbered, with its context, the options weighed, what
 * was decided and what is expected to follow. Locked once decided; a later
 * decision replaces it instead of editing it. After Michael Nygard's
 * architecture decision records (2011), with the reversible / hard-to-reverse
 * split from Amazon's 2016 shareholder letter and a later review that judges
 * the decision apart from how it turned out, as in a decision journal.
 */
export const decision = pgTable(
  "decision",
  {
    id: id(),
    workspaceId: workspaceId(),
    /** 1, 2, 3 … within the workspace. */
    number: integer("number").notNull(),
    title: text("title").notNull(),
    /** The situation and the forces at play. */
    context: text("context"),
    /** The options weighed, one per line. */
    options: text("options"),
    /** What was decided, and why. */
    choice: text("choice"),
    /** What follows from it, good and bad. */
    consequences: text("consequences"),
    /** What you expect to happen, and how you will know. */
    expected: text("expected"),
    /** How confident the decider is that it will work, 1 to 10. */
    confidence: integer("confidence"),
    /** Easy to undo, or hard to undo. */
    reversibility: text("reversibility", { enum: decisionReversibility }).notNull().default("two_way"),
    /** Who disagreed and why, so the minority view stays on record. */
    dissent: text("dissent"),
    status: text("status", { enum: decisionStatuses }).notNull().default("proposed"),
    /** The one person who makes the call. */
    deciderId: text("decider_id").references(() => user.id, { onDelete: "set null" }),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    objectiveId: text("objective_id").references(() => objective.id, { onDelete: "set null" }),
    /** The earlier decision this one replaces. */
    supersedesId: text("supersedes_id").references((): AnyPgColumn => decision.id, { onDelete: "set null" }),
    decidedAt: ts("decided_at"),
    /** When to look back on it, "YYYY-MM-DD". */
    reviewOn: text("review_on"),
    reviewedAt: ts("reviewed_at"),
    /** Was it a good decision, given what was known at the time? */
    reviewQuality: text("review_quality", { enum: reviewGrades }),
    /** How did it turn out? */
    reviewOutcome: text("review_outcome", { enum: reviewGrades }),
    reviewNotes: text("review_notes"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("decision_workspace_number_idx").on(t.workspaceId, t.number),
    index("decision_objective_idx").on(t.objectiveId),
  ],
);

export const decisionRelations = relations(decision, ({ one }) => ({
  decider: one(user, { fields: [decision.deciderId], references: [user.id], relationName: "decider" }),
  createdBy: one(user, { fields: [decision.createdById], references: [user.id], relationName: "decisionAuthor" }),
  objective: one(objective, { fields: [decision.objectiveId], references: [objective.id] }),
  supersedes: one(decision, { fields: [decision.supersedesId], references: [decision.id], relationName: "supersedes" }),
}));

/* ---------- Assumptions register ---------- */

export const assumptionStatuses = ["open", "confirmed", "disproved", "retired"] as const;
export const assumptionConfidence = ["untested", "holding", "shaky", "disproved"] as const;
export const tripwireDirections = ["above", "below"] as const;

/**
 * Something that would have to be true for the strategy (or one part of it)
 * to work. After A.G. Lafley and Roger Martin's "what would have to be true"
 * (Playing to Win, 2013) and Rita McGrath and Ian MacMillan's
 * discovery-driven planning (HBR, 1995): write the assumptions down, test
 * them, and watch for the signal that one has stopped holding.
 */
export const assumption = pgTable(
  "assumption",
  {
    id: id(),
    workspaceId: workspaceId(),
    statement: text("statement").notNull(),
    /** Why it matters: what breaks if it turns out false. */
    why: text("why"),
    /** The strategy element it sits behind. Empty, with no objective, means the strategy as a whole. */
    elementId: text("element_id").references(() => strategyElement.id, { onDelete: "set null" }),
    /** The objective it sits behind. */
    objectiveId: text("objective_id").references(() => objective.id, { onDelete: "set null" }),
    ownerId: text("owner_id").references(() => user.id, { onDelete: "set null" }),
    /** How it will be tested, or what evidence would settle it. */
    testPlan: text("test_plan"),
    /** What the evidence says so far. */
    confidence: text("confidence", { enum: assumptionConfidence }).notNull().default("untested"),
    /** When to look at it again, "YYYY-MM-DD". */
    reviewOn: text("review_on"),
    /** Tripwire: alert when this KPI's latest reading goes above or below the value. */
    kpiId: text("kpi_id").references(() => kpi.id, { onDelete: "set null" }),
    tripwireValue: doublePrecision("tripwire_value"),
    tripwireWhen: text("tripwire_when", { enum: tripwireDirections }),
    status: text("status", { enum: assumptionStatuses }).notNull().default("open"),
    /** What showed it was confirmed or disproved, or why it was retired. */
    resolutionNote: text("resolution_note"),
    resolvedAt: ts("resolved_at"),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("assumption_workspace_status_idx").on(t.workspaceId, t.status),
    index("assumption_kpi_idx").on(t.kpiId),
  ],
);

export const assumptionRelations = relations(assumption, ({ one }) => ({
  element: one(strategyElement, { fields: [assumption.elementId], references: [strategyElement.id] }),
  objective: one(objective, { fields: [assumption.objectiveId], references: [objective.id] }),
  owner: one(user, { fields: [assumption.ownerId], references: [user.id], relationName: "assumptionOwner" }),
  createdBy: one(user, { fields: [assumption.createdById], references: [user.id], relationName: "assumptionAuthor" }),
  kpi: one(kpi, { fields: [assumption.kpiId], references: [kpi.id] }),
}));

/* ---------- Weekly team meeting and issues ---------- */

export const issueStatuses = ["open", "solved"] as const;

/**
 * A weekly team meeting: what was said and who came. One per team (or for the
 * whole workspace) per week. The agenda itself is built from live data each
 * time, so only the notes are kept. After the weekly session in McChesney,
 * Covey and Huling's execution model and Patrick Lencioni's tactical meeting.
 */
export const meeting = pgTable(
  "meeting",
  {
    id: id(),
    workspaceId: workspaceId(),
    /** The team that met. Empty means the whole workspace. */
    teamId: text("team_id").references(() => team.id, { onDelete: "cascade" }),
    /** ISO week, e.g. "2026-W50". */
    week: text("week").notNull(),
    /** When someone pressed "Start meeting". Empty until then. */
    heldAt: ts("held_at"),
    /** Who came, as free text. */
    attendees: text("attendees"),
    notes: text("notes"),
    /** Grok's draft of the agenda notes as JSON (see src/lib/meeting.ts). */
    brief: text("brief"),
    briefAt: ts("brief_at"),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [uniqueIndex("meeting_scope_week_idx").on(t.workspaceId, sql`coalesce(${t.teamId}, '')`, t.week)],
);

/**
 * Something a team needs to talk through and settle: raised, discussed, then
 * solved with a short note of what was decided. Ranked so the most important
 * comes first. May point at the objective, key result, KPI or risk it is about.
 */
export const issue = pgTable(
  "issue",
  {
    id: id(),
    workspaceId: workspaceId(),
    /** The team whose list it is on. Empty means the whole workspace. */
    teamId: text("team_id").references(() => team.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    detail: text("detail"),
    /** At most one of these four is set. */
    objectiveId: text("objective_id").references(() => objective.id, { onDelete: "set null" }),
    keyResultId: text("key_result_id").references(() => keyResult.id, { onDelete: "set null" }),
    kpiId: text("kpi_id").references(() => kpi.id, { onDelete: "set null" }),
    riskId: text("risk_id").references(() => risk.id, { onDelete: "set null" }),
    raisedById: text("raised_by_id").references(() => user.id, { onDelete: "set null" }),
    ownerId: text("owner_id").references(() => user.id, { onDelete: "set null" }),
    /** Lower comes first. */
    rank: integer("rank").notNull().default(0),
    status: text("status", { enum: issueStatuses }).notNull().default("open"),
    /** What was decided, written when it is solved. */
    resolution: text("resolution"),
    solvedAt: ts("solved_at"),
    /** The meeting it was solved in, if it was solved during one. */
    meetingId: text("meeting_id").references(() => meeting.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("issue_workspace_status_idx").on(t.workspaceId, t.status),
    index("issue_meeting_idx").on(t.meetingId),
  ],
);

export const meetingRelations = relations(meeting, ({ many, one }) => ({
  team: one(team, { fields: [meeting.teamId], references: [team.id] }),
  createdBy: one(user, { fields: [meeting.createdById], references: [user.id] }),
  solved: many(issue),
}));

export const issueRelations = relations(issue, ({ one }) => ({
  team: one(team, { fields: [issue.teamId], references: [team.id] }),
  objective: one(objective, { fields: [issue.objectiveId], references: [objective.id] }),
  keyResult: one(keyResult, { fields: [issue.keyResultId], references: [keyResult.id] }),
  kpi: one(kpi, { fields: [issue.kpiId], references: [kpi.id] }),
  risk: one(risk, { fields: [issue.riskId], references: [risk.id] }),
  raisedBy: one(user, { fields: [issue.raisedById], references: [user.id], relationName: "issueRaisedBy" }),
  owner: one(user, { fields: [issue.ownerId], references: [user.id], relationName: "issueOwner" }),
  meeting: one(meeting, { fields: [issue.meetingId], references: [meeting.id] }),
}));

/* ---------- Strategy history ---------- */

export const snapshotKinds = ["manual", "period_close"] as const;

/**
 * A frozen copy of the strategy as it stood on a day: purpose, values, the
 * strategy core and its choices, the horizon mix, the not-doing list, and the
 * period's goals with their key results. Saved by hand, or automatically when
 * the last objective of a period is closed. Never edited after it is saved.
 */
export const strategySnapshot = pgTable(
  "strategy_snapshot",
  {
    id: id(),
    workspaceId: workspaceId(),
    label: text("label").notNull(),
    note: text("note"),
    kind: text("kind", { enum: snapshotKinds }).notNull().default("manual"),
    /** For an automatic snapshot, the period whose close saved it. */
    period: text("period"),
    /** The snapshot as versioned JSON (see src/lib/strategy-history.ts). */
    content: text("content").notNull(),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("strategy_snapshot_workspace_created_idx").on(t.workspaceId, t.createdAt)],
);

export const strategySnapshotRelations = relations(strategySnapshot, ({ one }) => ({
  createdBy: one(user, { fields: [strategySnapshot.createdById], references: [user.id] }),
}));
