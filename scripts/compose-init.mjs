import { run } from "./isolated-database.mjs";
import { auth } from "../lib/auth.ts";
import { pool } from "../lib/db.ts";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");

try {
  const context = await auth.$context;
  await context.runMigrations();
  const { rows } = await pool.query("SELECT to_regclass('public.games') IS NOT NULL AS initialized");
  if (!rows[0].initialized) {
    run("psql", [databaseUrl, "-X", "-v", "ON_ERROR_STOP=1", "-1", "-f", "database/schema.sql"]);
  }
  run(process.execPath, ["scripts/apply-migration.js"]);
} finally {
  await pool.end();
}
