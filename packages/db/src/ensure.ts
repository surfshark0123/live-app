/**
 * Idempotent schema ensure for an existing SQLite volume.
 * drizzle-kit push can fail with SQLITE_CONSTRAINT_FOREIGNKEY when it
 * rebuilds tables that other rows already reference. This script only
 * adds missing columns/tables and never drops or rebuilds.
 */
import Database from "better-sqlite3";

function filePath(url: string): string {
  return url.replace(/^file:/, "");
}

function tableExists(db: Database.Database, table: string): boolean {
  const row = db
    .prepare(
      "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?",
    )
    .get(table) as { ok: number } | undefined;
  return Boolean(row);
}

function columnNames(db: Database.Database, table: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as {
    name: string;
  }[];
  return new Set(rows.map((r) => r.name));
}

function main() {
  const url = process.env.DATABASE_URL ?? "file:./data/local.db";
  const db = new Database(filePath(url));
  const added: string[] = [];

  if (tableExists(db, "users")) {
    const cols = columnNames(db, "users");
    const extras: Array<[string, string]> = [
      ["account_kind", "TEXT NOT NULL DEFAULT 'anonymous'"],
      ["email", "TEXT"],
      ["password_hash", "TEXT"],
      ["avatar_url", "TEXT"],
      ["email_verified", "INTEGER NOT NULL DEFAULT 0"],
    ];
    for (const [name, def] of extras) {
      if (!cols.has(name)) {
        db.exec(`ALTER TABLE users ADD COLUMN ${name} ${def}`);
        added.push(`users.${name}`);
      }
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS auth_identities (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      provider TEXT NOT NULL,
      provider_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS auth_identities_provider_uid
      ON auth_identities(provider, provider_user_id);

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      user_agent TEXT
    );
  `);

  console.log(JSON.stringify({ ok: true, stage: "ensure", added }));
}

main();
