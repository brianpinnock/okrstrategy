import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { describe, expect, it } from "vitest";
import * as schema from "./schema";

describe("migrations", () => {
  it("build the schema on an empty PostgreSQL and enforce one top priority per team", async () => {
    const client = new PGlite();
    const db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: "./drizzle" });

    await db.insert(schema.user).values({ id: "u1", name: "Sam", email: "sam@example.test" });
    await db.insert(schema.workspace).values({ id: "w1", name: "Acme" });
    const goal = (id: string, teamId: string | null) => ({
      id,
      workspaceId: "w1",
      ownerId: "u1",
      teamId,
      title: `Goal ${id}`,
      period: "2027-Q1",
      status: "active" as const,
      isTopPriority: true,
    });
    await db.insert(schema.team).values({ id: "t1", workspaceId: "w1", name: "Sales" });
    await db.insert(schema.objective).values([goal("o1", null), goal("o2", "t1")]);
    // A second top priority for the whole workspace is refused.
    await expect(db.insert(schema.objective).values(goal("o3", null))).rejects.toThrow();

    const [row] = await db.select().from(schema.objective).where(sql`id = 'o1'`);
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(row.isTopPriority).toBe(true);

    // A pre-mortem's risks go with their objective; a risk on the whole strategy stays.
    await db.insert(schema.premortem).values({ id: "p1", workspaceId: "w1", objectiveId: "o2" });
    await db.insert(schema.risk).values([
      { workspaceId: "w1", objectiveId: "o2", premortemId: "p1", title: "Rep leaves", likelihood: 4, impact: 5 },
      { workspaceId: "w1", objectiveId: null, title: "Rates rise" },
    ]);
    await db.delete(schema.objective).where(sql`id = 'o2'`);
    const risks = await db.select().from(schema.risk);
    expect(risks.map((r) => r.title)).toEqual(["Rates rise"]);
    expect(risks[0].status).toBe("open");

    // Decision numbers are unique per workspace, and a replaced decision keeps its record.
    await db.insert(schema.decision).values({ id: "d1", workspaceId: "w1", number: 1, title: "First", status: "decided" });
    await db.insert(schema.decision).values({ id: "d2", workspaceId: "w1", number: 2, title: "Second", supersedesId: "d1" });
    await expect(db.insert(schema.decision).values({ workspaceId: "w1", number: 2, title: "Clash" })).rejects.toThrow();
    await db.delete(schema.decision).where(sql`id = 'd1'`);
    const [second] = await db.select().from(schema.decision);
    expect(second.supersedesId).toBeNull();
    expect(second.reversibility).toBe("two_way");

    // One meeting per team (or for the whole workspace) per week; an issue outlives its meeting.
    await db.insert(schema.meeting).values([
      { id: "m1", workspaceId: "w1", teamId: null, week: "2027-W02" },
      { id: "m2", workspaceId: "w1", teamId: "t1", week: "2027-W02" },
    ]);
    await expect(db.insert(schema.meeting).values({ workspaceId: "w1", teamId: null, week: "2027-W02" })).rejects.toThrow();
    await db.insert(schema.issue).values({ id: "i1", workspaceId: "w1", teamId: "t1", title: "Slow", status: "solved", meetingId: "m2" });
    await db.delete(schema.meeting).where(sql`id = 'm2'`);
    const [solved] = await db.select().from(schema.issue);
    expect(solved.meetingId).toBeNull();
    expect(solved.rank).toBe(0);

    // An assumption outlives the KPI behind its tripwire and the choice it sat behind.
    await db.insert(schema.strategyElement).values({ id: "e1", workspaceId: "w1", ownerId: "u1", kind: "how_to_win", text: "Speed" });
    await db.insert(schema.kpi).values({ id: "k1", workspaceId: "w1", ownerId: "u1", name: "Same-day repairs" });
    await db.insert(schema.assumption).values({
      id: "a1",
      workspaceId: "w1",
      statement: "Riders pay for speed",
      elementId: "e1",
      kpiId: "k1",
      tripwireValue: 60,
      tripwireWhen: "below",
    });
    await db.delete(schema.kpi).where(sql`id = 'k1'`);
    await db.delete(schema.strategyElement).where(sql`id = 'e1'`);
    const [kept] = await db.select().from(schema.assumption);
    expect(kept.kpiId).toBeNull();
    expect(kept.elementId).toBeNull();
    expect(kept.status).toBe("open");
    expect(kept.confidence).toBe("untested");

    // A strategy version outlives the person who saved it, and goes with its workspace.
    await db.insert(schema.user).values({ id: "u2", name: "Lee", email: "lee@example.test" });
    await db.insert(schema.strategySnapshot).values({ id: "s1", workspaceId: "w1", label: "Plan", content: "{\"version\":1}", createdById: "u2" });
    // Lee's check-ins and KPI readings stay when Lee's account is deleted, without an author.
    await db.insert(schema.keyResult).values({ id: "k1", objectiveId: "o1", title: "Calls", targetValue: 10 });
    await db.insert(schema.checkIn).values({ keyResultId: "k1", authorId: "u2", value: 3, confidence: 7 });
    await db.insert(schema.kpi).values({ id: "m1", workspaceId: "w1", ownerId: "u1", name: "NPS", direction: "up", frequency: "monthly" });
    await db.insert(schema.kpiReading).values({ kpiId: "m1", authorId: "u2", readOn: "2027-01-31", value: 40 });
    await db.delete(schema.user).where(sql`id = 'u2'`);
    const [checkIn] = await db.select().from(schema.checkIn);
    expect(checkIn.authorId).toBeNull();
    const [reading] = await db.select().from(schema.kpiReading);
    expect(reading.authorId).toBeNull();
    const [version] = await db.select().from(schema.strategySnapshot);
    expect(version.createdById).toBeNull();
    expect(version.kind).toBe("manual");

    // Deleting the workspace removes its goals.
    await db.delete(schema.workspace);
    const left = await db.execute(sql`select count(*)::int as n from objective`);
    expect(left.rows[0]).toEqual({ n: 0 });
    const versionsLeft = await db.execute(sql`select count(*)::int as n from strategy_snapshot`);
    expect(versionsLeft.rows[0]).toEqual({ n: 0 });
    await client.close();
  }, 30_000);
});
