/** Runs once when the server starts: brings the database up to date before any request. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.DB_MIGRATE_ON_START === "false") return;
  const { migrateDatabase } = await import("./db");
  await migrateDatabase();
}
