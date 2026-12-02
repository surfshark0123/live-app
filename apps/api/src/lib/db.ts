import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDb, type Db } from "@onsite/db";

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** Canonical local SQLite: packages/db/data/local.db (same as db:setup). */
const DEFAULT_SQLITE = path.resolve(
  HERE,
  "../../../../packages/db/data/local.db",
);

let cached: Db | undefined;

export function resolveDatabaseUrl(): string {
  const fromEnv = process.env.DATABASE_URL?.trim();
  if (fromEnv && !fromEnv.startsWith("file:./") && !fromEnv.startsWith("file:data/")) {
    if (fromEnv.startsWith("file:")) {
      const p = fromEnv.slice("file:".length);
      if (path.isAbsolute(p)) return fromEnv;
    } else if (!fromEnv.startsWith("file:")) {
      // postgres or absolute-ish
      return fromEnv;
    }
  }
  return `file:${DEFAULT_SQLITE}`;
}

export function getDb(): Db {
  if (!cached) {
    cached = createDb(resolveDatabaseUrl());
  }
  return cached;
}

export function resetDbCacheForTests(): void {
  cached = undefined;
}
