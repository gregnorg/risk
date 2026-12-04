import { readFile } from "node:fs/promises";
import { auth } from "../lib/auth.ts";
import { pool } from "../lib/db.ts";

try {
  const context = await auth.$context;
  await context.runMigrations();
  await pool.query(await readFile(new URL("../database/schema.sql", import.meta.url), "utf8"));
} finally {
  await pool.end();
}
