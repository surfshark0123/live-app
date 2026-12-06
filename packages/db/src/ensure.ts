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
    CREATE TABLE IF NOT EXISTS email_otps (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      consumed_at TEXT,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      last_sent_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS email_otps_user ON email_otps (user_id);

    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );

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

  const backfill = db
    .prepare("SELECT 1 AS ok FROM schema_migrations WHERE id = ?")
    .get("otp_backfill_existing_members_verified") as { ok: number } | undefined;
  if (!backfill) {
    db.exec(`UPDATE users SET email_verified = 1 WHERE account_kind = 'member'`);
    db.prepare(
      "INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)",
    ).run("otp_backfill_existing_members_verified", new Date().toISOString());
    added.push("otp_backfill_existing_members_verified");
  }

  console.log(JSON.stringify({ ok: true, stage: "ensure", added }));
}

main();
