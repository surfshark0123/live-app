#!/bin/sh
set -e
mkdir -p /data
export DATABASE_URL="${DATABASE_URL:-file:/data/live.db}"
export SERVE_WEB="${SERVE_WEB:-1}"
export NODE_ENV="${NODE_ENV:-production}"
# Seed demo users if missing; never overwrite balances.
pnpm db:setup
exec pnpm start:prod
