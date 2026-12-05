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
  if (userCols.length > 0 && !names.has("account_kind")) {
    sqlite.exec(
      "ALTER TABLE users ADD COLUMN account_kind TEXT NOT NULL DEFAULT 'anonymous'",
    );
  }
  if (userCols.length > 0 && !names.has("email")) {
    sqlite.exec("ALTER TABLE users ADD COLUMN email TEXT");
  }
  if (userCols.length > 0 && !names.has("password_hash")) {
    sqlite.exec("ALTER TABLE users ADD COLUMN password_hash TEXT");
  }
  if (userCols.length > 0 && !names.has("avatar_url")) {
    sqlite.exec("ALTER TABLE users ADD COLUMN avatar_url TEXT");
  }
  if (userCols.length > 0 && !names.has("email_verified")) {
    sqlite.exec(
      "ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0",
    );
  }

  // Unique email when present (SQLite allows multiple NULLs).
  sqlite.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique
      ON users (email)
      WHERE email IS NOT NULL;
  `);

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

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS auth_identities (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS auth_identities_provider_uid
      ON auth_identities (provider, provider_user_id);
    CREATE INDEX IF NOT EXISTS auth_identities_user
      ON auth_identities (user_id);
  `);

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      user_agent TEXT
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
  `);

  // Promote known demo/seed users to members so smoke scripts can use X-User-Id under AUTH_ALLOW_X_USER_ID.
  sqlite.exec(`
    UPDATE users
    SET account_kind = 'member'
    WHERE id IN ('user_ask_a', 'user_ans_b', 'user_cfm_c')
      AND (account_kind IS NULL OR account_kind = 'anonymous');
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
