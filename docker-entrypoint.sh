#!/bin/sh
set -e
mkdir -p /data
export DATABASE_URL="${DATABASE_URL:-file:/data/live.db}"
export SERVE_WEB="${SERVE_WEB:-1}"
export NODE_ENV="${NODE_ENV:-production}"

DB_PATH="${DATABASE_URL#file:}"

# drizzle-kit push on an existing volume can fail with
# SQLITE_CONSTRAINT_FOREIGNKEY when it tries to rebuild referenced tables.
# If the database already exists, only add missing columns/tables, then seed
# (seed never overwrites balances unless SEED_RESET=1).
if [ -f "$DB_PATH" ]; then
  echo "database exists at $DB_PATH; skipping drizzle-kit push"
  pnpm --filter @onsite/db db:ensure
  pnpm db:seed
else
  pnpm db:setup
  pnpm --filter @onsite/db db:ensure
fi
exec pnpm start:prod
