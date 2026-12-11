// Applies database migrations. The app also does this when it starts.
// With the built-in database (PGlite), stop the app first: only one process may open it.
import { openDatabase } from "./db.mjs";

const { db, kind, close, dir } = await openDatabase();
const { migrate } = await import(kind === "postgres" ? "drizzle-orm/postgres-js/migrator" : "drizzle-orm/pglite/migrator");
try {
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log(`Database is up to date (${kind === "postgres" ? "PostgreSQL" : `built-in, ${dir}`}).`);
} finally {
  await close();
}
