import { relations, sql } from "drizzle-orm";
import { integer, real, sqliteTable, text, index } from "drizzle-orm/sqlite-core";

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

/* ---------- OKRs ---------- */

export const objective = sqliteTable(
  "objective",
  {
    id: id(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    /** Planning period, e.g. "2027-Q1". */
    period: text("period").notNull(),
    ...timestamps,
  },
  (t) => [index("objective_owner_id_idx").on(t.ownerId)],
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
}));

export const keyResultRelations = relations(keyResult, ({ many, one }) => ({
  objective: one(objective, { fields: [keyResult.objectiveId], references: [objective.id] }),
  checkIns: many(checkIn),
}));

export const checkInRelations = relations(checkIn, ({ one }) => ({
  keyResult: one(keyResult, { fields: [checkIn.keyResultId], references: [keyResult.id] }),
  author: one(user, { fields: [checkIn.authorId], references: [user.id] }),
}));
