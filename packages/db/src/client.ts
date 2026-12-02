/**
 * DB client factory.
 * Local zero-setup: SQLite via better-sqlite3 (requires native build).
 * Single-process production also uses SQLite on a persistent volume.
 *
 * If better-sqlite3 fails to load, run from repo root:
 *   pnpm rebuild better-sqlite3
 * (needs python3 + make + g++ / build-essential)
 */
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema.js";
import fs from "node:fs";
import path from "node:path";

export type Db = ReturnType<typeof createDb>;

function migrateSqlite(sqlite: InstanceType<typeof Database>) {
  const userCols = sqlite
    .prepare("PRAGMA table_info(users)")
    .all() as { name: string }[];
  const names = new Set(userCols.map((c) => c.name));
  if (userCols.length > 0 && !names.has("trust_score")) {
    sqlite.exec(
      "ALTER TABLE users ADD COLUMN trust_score INTEGER NOT NULL DEFAULT 100",
    );
  }
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS answer_reports (
      id TEXT PRIMARY KEY,
      answer_id TEXT NOT NULL,
      reporter_id TEXT NOT NULL,
      verdict TEXT NOT NULL DEFAULT 'false',
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS answer_reports_answer_reporter
      ON answer_reports (answer_id, reporter_id);
  `);
}

export function createDb(databaseUrl?: string) {
  const url =
    databaseUrl ??
    process.env.DATABASE_URL ??
    "file:./data/local.db";
  const filePath = url.startsWith("file:") ? url.slice("file:".length) : url;
  const dir = path.dirname(filePath);
  if (dir && dir !== "." && !fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const sqlite = new Database(filePath);
  sqlite.pragma("journal_mode = WAL");
  migrateSqlite(sqlite);
  return drizzle(sqlite, { schema });
}
