import { relations, sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`)
    .$onUpdate(() => new Date()),
};

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

/* ---------- Authentication (tables used by Better Auth) ---------- */

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  ...timestamps,
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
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

export const account = sqliteTable(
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
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  ...timestamps,
});

/* ---------- Workspaces ---------- */

/**
 * A shared space for one organisation or team: its strategy, goals and KPIs.
 * Everyone signs up with a personal workspace and can be invited to others.
 */
export const workspace = sqliteTable("workspace", {
  id: id(),
  name: text("name").notNull(),
  ...timestamps,
});

export const memberRoles = ["owner", "admin", "member"] as const;

export const member = sqliteTable(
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
export const invite = sqliteTable(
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
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    acceptedById: text("accepted_by_id").references(() => user.id, { onDelete: "set null" }),
    acceptedAt: integer("accepted_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [index("invite_workspace_id_idx").on(t.workspaceId)],
);

/**
 * A group of people inside a workspace who own goals and KPIs together, such
 * as Sales or Platform. Goals with no team belong to the whole workspace.
 */
export const team = sqliteTable(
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

export const teamMember = sqliteTable(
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
    isLead: integer("is_lead", { mode: "boolean" }).notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("team_member_team_user_idx").on(t.teamId, t.userId),
    index("team_member_user_id_idx").on(t.userId),
  ],
);

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" });

/* ---------- OKRs ---------- */

export const objective = sqliteTable(
  "objective",
  {
    id: id(),
    workspaceId: workspaceId(),
    /** The person accountable for it. */
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The team that owns it. Empty means the whole workspace. */
    teamId: text("team_id").references((): AnySQLiteColumn => team.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    description: text("description"),
    /** Where it sits in the cascade: a goal for the year, or an objective for a quarter. */
    level: text("level", { enum: ["annual", "quarterly"] }).notNull().default("quarterly"),
    /** The strategic choice an annual goal serves. */
    choiceId: text("choice_id").references((): AnySQLiteColumn => strategyElement.id, {
      onDelete: "set null",
    }),
    /** The KPI this goal is meant to move, if any. */
    kpiId: text("kpi_id").references((): AnySQLiteColumn => kpi.id, { onDelete: "set null" }),
    /** The annual goal a quarterly objective supports. Empty means it links to nothing above it. */
    parentId: text("parent_id").references((): AnySQLiteColumn => objective.id, {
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
    /** Candidate scores, 1 (low) to 10 (high). Ranked by impact × confidence ÷ effort. */
    impact: integer("impact"),
    confidence: integer("confidence"),
    effort: integer("effort"),
    /** The one objective that matters most in its quarter. At most one per owner and period. */
    isTopPriority: integer("is_top_priority", { mode: "boolean" }).notNull().default(false),
    activatedAt: integer("activated_at", { mode: "timestamp_ms" }),
    /** Why it is on the "Not doing" list. */
    parkedReason: text("parked_reason"),
    parkedAt: integer("parked_at", { mode: "timestamp_ms" }),
    /** Answer to "What does this replace?" when it was added mid-quarter. */
    replacesObjectiveId: text("replaces_objective_id").references(
      (): AnySQLiteColumn => objective.id,
      { onDelete: "set null" },
    ),
    /** Why it was added mid-quarter without replacing anything. */
    addedReason: text("added_reason"),
    /** End-of-period grade, 0.0 to 1.0. */
    finalScore: real("final_score"),
    closedAt: integer("closed_at", { mode: "timestamp_ms" }),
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
      .where(sql`${t.isTopPriority} = 1`),
  ],
);

/**
 * The top of the cascade: why the organisation exists and where it is going.
 * One per workspace.
 */
export const identity = sqliteTable("identity", {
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
export const coreValue = sqliteTable(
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
export const strategy = sqliteTable("strategy", {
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
export const strategyElement = sqliteTable(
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
export const action = sqliteTable(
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
    done: integer("done", { mode: "boolean" }).notNull().default(false),
    doneAt: integer("done_at", { mode: "timestamp_ms" }),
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
export const kpi = sqliteTable(
  "kpi",
  {
    id: id(),
    workspaceId: workspaceId(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The team that owns it. Empty means the whole workspace. */
    teamId: text("team_id").references((): AnySQLiteColumn => team.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    description: text("description"),
    /** Free-text unit, e.g. "%", "clients", "R". */
    unit: text("unit"),
    /** Whether a higher or a lower value is better. */
    direction: text("direction", { enum: ["up", "down"] }).notNull().default("up"),
    /** The value to reach or hold. */
    target: real("target"),
    /**
     * The worst value that is still acceptable. Between this and the target the
     * KPI is "watch"; past it, "off target".
     */
    threshold: real("threshold"),
    /** How often a new reading is expected. */
    frequency: text("frequency", { enum: ["weekly", "monthly", "quarterly"] })
      .notNull()
      .default("monthly"),
    /** The strategy element this KPI tracks, such as a strategic choice or the economic engine. */
    elementId: text("element_id").references(() => strategyElement.id, { onDelete: "set null" }),
    /** Marks the KPI that measures the economic engine's denominator. */
    isEngine: integer("is_engine", { mode: "boolean" }).notNull().default(false),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("kpi_workspace_id_idx").on(t.workspaceId)],
);

export const kpiReading = sqliteTable(
  "kpi_reading",
  {
    id: id(),
    kpiId: text("kpi_id")
      .notNull()
      .references(() => kpi.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The date the value applies to, "YYYY-MM-DD". */
    readOn: text("read_on").notNull(),
    value: real("value").notNull(),
    note: text("note"),
    ...timestamps,
  },
  (t) => [index("kpi_reading_kpi_read_on_idx").on(t.kpiId, t.readOn)],
);

/**
 * Grok's written summary of the workspace's KPI trends. One per workspace,
 * replaced each time someone asks for a new one.
 */
export const kpiBrief = sqliteTable(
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
export const checkinBrief = sqliteTable(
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
export const weekReview = sqliteTable(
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
export const focusOverride = sqliteTable(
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

export const keyResult = sqliteTable(
  "key_result",
  {
    id: id(),
    objectiveId: text("objective_id")
      .notNull()
      .references(() => objective.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    startValue: real("start_value").notNull().default(0),
    targetValue: real("target_value").notNull(),
    currentValue: real("current_value").notNull().default(0),
    /** Free-text unit, e.g. "%", "clients", "R". */
    unit: text("unit"),
    ...timestamps,
  },
  (t) => [index("key_result_objective_id_idx").on(t.objectiveId)],
);

export const checkIn = sqliteTable(
  "check_in",
  {
    id: id(),
    keyResultId: text("key_result_id")
      .notNull()
      .references(() => keyResult.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    value: real("value").notNull(),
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
