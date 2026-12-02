import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { users } from "@onsite/db";
import { canAnswerWithTrust, getRewardConfig } from "@onsite/config";
import { getDb } from "../lib/db.js";
import { applyLedgerEntry, requireUserId } from "../services/ledger.js";

export const usersRoutes = new Hono();

function toUserDto(row: typeof users.$inferSelect, minScore?: number) {
  const min = minScore ?? getRewardConfig().trustAnswerMinScore;
  return {
    id: row.id,
    displayName: row.displayName,
    pointsBalance: row.pointsBalance,
    trustScore: row.trustScore,
    canAnswer: canAnswerWithTrust(row.trustScore, min),
    createdAt: row.createdAt,
  };
}

/** Create a lightweight identity (no password). v1 stub auth is still X-User-Id. */
usersRoutes.post("/users", async (c) => {
  let body: { displayName?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const displayName = (body.displayName ?? "").trim();
  if (displayName.length < 1 || displayName.length > 24) {
    return c.json(
      {
        error: "invalid_display_name",
        message: "displayName must be 1–24 characters",
      },
      400,
    );
  }

  const db = getDb();
  const rewards = getRewardConfig();
  const now = new Date().toISOString();
  const id = `user_${randomUUID()}`;
  db.insert(users)
    .values({
      id,
      displayName,
      pointsBalance: 0,
      trustScore: rewards.trustDefault,
      createdAt: now,
    })
    .run();

  let balance = 0;
  if (rewards.welcomePoints > 0) {
    const ledger = applyLedgerEntry(db, {
      userId: id,
      delta: rewards.welcomePoints,
      reason: "welcome",
      idempotencyKey: `welcome:${id}`,
      refType: "user",
      refId: id,
    });
    balance = ledger.balance;
  }
  const row = db.select().from(users).where(eq(users.id, id)).get()!;
  return c.json(
    {
      created: true,
      user: { ...toUserDto(row, rewards.trustAnswerMinScore), pointsBalance: balance || row.pointsBalance },
    },
    201,
  );
});

usersRoutes.get("/users/me", (c) => {
  const userId = requireUserId(c.req.header("x-user-id"));
  if (!userId) {
    return c.json(
      { error: "unauthorized", message: "Missing X-User-Id header" },
      401,
    );
  }

  const row = getDb().select().from(users).where(eq(users.id, userId)).get();
  if (!row) {
    return c.json({ error: "user_not_found", message: `user ${userId} not found` }, 404);
  }

  return c.json(toUserDto(row));
});
