// Copies everything from an OKRStrategy SQLite database (versions before 0.2)
// into the PostgreSQL database the app now uses.
//
//   npm run db:import-sqlite -- data/okrstrategy.db
//
// The target must be empty and migrated. Stop the app first if it uses the built-in database.
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { sql } from "drizzle-orm";
import { openDatabase } from "./db.mjs";

const file = process.argv[2] ?? "data/okrstrategy.db";
if (!existsSync(file)) {
  console.error(`No SQLite file at ${file}.`);
  process.exit(1);
}

const source = new DatabaseSync(file, { readOnly: true });
const { db, kind, close } = await openDatabase();
const { migrate } = await import(kind === "postgres" ? "drizzle-orm/postgres-js/migrator" : "drizzle-orm/pglite/migrator");
const rows = (result) => (Array.isArray(result) ? result : result.rows);

try {
  await migrate(db, { migrationsFolder: "./drizzle" });

  // Tables and column types in the target.
  const columns = rows(
    await db.execute(sql`select table_name, column_name, data_type from information_schema.columns
      where table_schema = 'public' order by table_name, ordinal_position`),
  );
  const tables = new Map();
  for (const c of columns) {
    if (!tables.has(c.table_name)) tables.set(c.table_name, new Map());
    tables.get(c.table_name).set(c.column_name, c.data_type);
  }

  // Foreign keys, to insert parents before children.
  const fks = rows(
    await db.execute(sql`select tc.table_name as child, kcu.column_name as col, ccu.table_name as parent
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu on kcu.constraint_name = tc.constraint_name
      join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name
      where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'`),
  );

  for (const name of tables.keys()) {
    const n = rows(await db.execute(sql.raw(`select count(*)::int as n from "${name}"`)))[0].n;
    if (n > 0) throw new Error(`The target database is not empty ("${name}" has ${n} rows). Import into an empty database.`);
  }

  const sourceTables = new Set(
    source.prepare("select name from sqlite_master where type = 'table'").all().map((r) => r.name),
  );
  const order = [];
  const visit = (t, seen = new Set()) => {
    if (order.includes(t) || seen.has(t)) return;
    seen.add(t);
    for (const fk of fks) if (fk.child === t && fk.parent !== t) visit(fk.parent, seen);
    order.push(t);
  };
  for (const t of tables.keys()) if (t !== "__drizzle_migrations") visit(t);

  const convert = (value, type) => {
    if (value === null || value === undefined) return null;
    if (type.startsWith("timestamp")) return new Date(Number(value)).toISOString();
    if (type === "boolean") return Boolean(Number(value));
    return value;
  };

  await db.transaction(async (tx) => {
    for (const table of order) {
      if (!sourceTables.has(table)) continue;
      const types = tables.get(table);
      const selfRefs = fks.filter((fk) => fk.child === table && fk.parent === table).map((fk) => fk.col);
      const data = source.prepare(`select * from "${table}"`).all();
      for (const row of data) {
        const cols = Object.keys(row).filter((c) => types.has(c));
        const values = cols.map((c) => (selfRefs.includes(c) ? null : convert(row[c], types.get(c))));
        await tx.execute(
          sql`insert into ${sql.identifier(table)} (${sql.join(cols.map((c) => sql.identifier(c)), sql`, `)})
              values (${sql.join(values.map((v) => sql`${v}`), sql`, `)})`,
        );
      }
      // Links within one table (an objective's parent) are set once every row exists.
      for (const col of selfRefs) {
        for (const row of data) {
          if (row[col] == null) continue;
          await tx.execute(
            sql`update ${sql.identifier(table)} set ${sql.identifier(col)} = ${row[col]} where id = ${row.id}`,
          );
        }
      }
      console.log(`${table}: ${data.length}`);
    }
  });
  console.log("Import finished.");
} finally {
  source.close();
  await close();
}
