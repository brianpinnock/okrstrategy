import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local", quiet: true });

// Only `drizzle-kit generate` uses this; it reads the schema, not the database.
// Migrations are applied by `npm run db:migrate` or when the app starts.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
