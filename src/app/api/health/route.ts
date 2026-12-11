import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";

/** For Docker and load balancers: 200 when the app can reach its database. */
export async function GET() {
  await connection();
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Health check failed", error);
    return Response.json({ ok: false }, { status: 503 });
  }
}
