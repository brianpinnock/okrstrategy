// Shared by the command-line scripts: opens the same database the app uses.
import { mkdirSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

/** Returns { db, kind, close } for DATABASE_URL, or for PGlite in ./data/pglite when it is empty. */
export async function openDatabase() {
  const url = process.env.DATABASE_URL?.trim();
  if (url) {
    if (!/^postgres(ql)?:\/\//.test(url)) {
      throw new Error("DATABASE_URL must be a postgres:// address. Leave it empty to use the built-in database.");
    }
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const client = postgres(url, { max: 1, onnotice: () => {} });
    return { db: drizzle(client), kind: "postgres", close: () => client.end() };
  }
  const dir = process.env.PGLITE_DIR?.trim() || "./data/pglite";
  mkdirSync(dir, { recursive: true });
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const client = new PGlite(dir);
  return { db: drizzle(client), kind: "pglite", close: () => client.close(), dir };
}
