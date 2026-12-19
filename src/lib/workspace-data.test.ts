import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

const client = new PGlite();
const testDb = drizzle(client, { schema });

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: testDb }));

const { ensurePersonalWorkspace, memberships } = await import("./workspace-data");

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "./drizzle" });
}, 30_000);

describe("ensurePersonalWorkspace", () => {
  it("makes one workspace when the page and the header ask at the same time", async () => {
    await testDb.insert(schema.user).values({ id: "u1", name: "Sam", email: "sam@example.test" });
    await Promise.all([
      ensurePersonalWorkspace("u1", "Sam’s workspace"),
      ensurePersonalWorkspace("u1", "Sam’s workspace"),
      ensurePersonalWorkspace("u1", "Sam’s workspace"),
    ]);
    const mine = await memberships("u1");
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ name: "Sam’s workspace", role: "owner" });
  });

  it("leaves someone who already has a workspace alone", async () => {
    await ensurePersonalWorkspace("u1", "Another");
    expect(await memberships("u1")).toHaveLength(1);
  });
});
