import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzleNodePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import { Pool } from "pg";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * The database. With DATABASE_URL set to a postgres:// address it uses that
 * PostgreSQL server. Without it, it runs PGlite (PostgreSQL compiled to
 * WebAssembly) on files in ./data/pglite, so a laptop needs no database server.
 *
 * On Cloudflare Workers a connection cannot outlive the request that opened
 * it, so there each request gets its own small client, closed when the request
 * is done (the runtime closes its socket then). It goes through Hyperdrive
 * when the Worker has a HYPERDRIVE binding. Workers always need DATABASE_URL; PGlite is not available there.
 * Workers use the pg driver, which Cloudflare supports: postgres.js fails there
 * when it switches the connection to TLS, as Neon and most hosts require.
 */

type Database = ReturnType<typeof drizzlePostgres<typeof schema>>;

type Connection = { db: Database; kind: "postgres" | "pglite"; migrated?: Promise<void> };

// Kept on globalThis so that every copy of this module (instrumentation, routes,
// hot reloads) shares one connection. PGlite must only be opened once per folder.
const KEY = Symbol.for("okrstrategy.db");
const store = globalThis as typeof globalThis & { [KEY]?: Connection };

export function databaseUrl(): string | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  if (!/^postgres(ql)?:\/\//.test(url)) {
    throw new Error(
      "DATABASE_URL must be a postgres:// address. Leave it empty to use the built-in database in ./data/pglite.",
    );
  }
  return url;
}

export const pgliteDir = () => process.env.PGLITE_DIR?.trim() || "./data/pglite";

/** True when running on Cloudflare Workers (the workerd runtime). */
export const onWorkers = () => globalThis.navigator?.userAgent === "Cloudflare-Workers";

// One client per request on Workers, keyed by the request's execution context.
const perRequest = new WeakMap<object, Connection>();

function connectOnWorkers(): Connection {
  const { env, ctx } = getCloudflareContext();
  const existing = perRequest.get(ctx);
  if (existing) return existing;
  // With a Hyperdrive binding, connect through it: Hyperdrive keeps warm
  // connections next to the database, so a request skips the TCP, TLS and
  // login round trips that otherwise cost about a second. Without one, connect directly.
  const hyperdrive = (env as { HYPERDRIVE?: { connectionString: string } }).HYPERDRIVE;
  const url = hyperdrive?.connectionString ?? databaseUrl();
  if (!url) throw new Error("DATABASE_URL must be set on Cloudflare Workers.");
  // One connection, made when the first query runs. pg reads sslmode from the address.
  const pool = new Pool({ connectionString: url, max: 1 });
  // Both drivers expose the same query builder; only the raw result type differs.
  const db = drizzleNodePg(pool, { schema }) as unknown as Database;
  const connection: Connection = { db, kind: "postgres" };
  perRequest.set(ctx, connection);
  return connection;
}

function connect(): Connection {
  if (onWorkers()) return connectOnWorkers();
  const existing = store[KEY];
  if (existing) return existing;

  const url = databaseUrl();
  let connection: Connection;
  if (url) {
    const client = postgres(url, { max: Number(process.env.DATABASE_POOL_SIZE) || 10 });
    connection = { db: drizzlePostgres(client, { schema }), kind: "postgres" };
  } else {
    const dir = pgliteDir();
    mkdirSync(dir, { recursive: true });
    const client = new PGlite(dir);
    // Both drivers expose the same query builder; only the raw result type differs.
    connection = { db: drizzlePglite(client, { schema }) as unknown as Database, kind: "pglite" };
  }
  store[KEY] = connection;
  return connection;
}

/** Connects on first use, so that building the app never opens the database. */
export const db = new Proxy({} as Database, {
  get(_, prop) {
    const real = connect().db;
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});

/** Applies any migrations in ./drizzle that have not run yet. Safe to call more than once. */
export function migrateDatabase(): Promise<void> {
  const connection = connect();
  connection.migrated ??= (async () => {
    const migrationsFolder = join(process.cwd(), "drizzle");
    if (connection.kind === "postgres") {
      await migratePostgres(connection.db, { migrationsFolder });
    } else {
      await migratePglite(connection.db as unknown as Parameters<typeof migratePglite>[0], { migrationsFolder });
    }
  })();
  return connection.migrated;
}
