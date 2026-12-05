import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { users } from "@onsite/db";
import { canAnswerWithTrust, getRewardConfig } from "@onsite/config";
import { getDb } from "../lib/db.js";
import { applyLedgerEntry } from "../services/ledger.js";
import {
  listLinkedProviders,
  requireMember,
  resolveUser,
  toProfileDto,
  unauthorizedMember,
} from "../services/auth.js";

export const usersRoutes = new Hono();

function toUserDto(row: typeof users.$inferSelect, minScore?: number) {
  const min = minScore ?? getRewardConfig().trustAnswerMinScore;
  return {
    id: row.id,
    displayName: row.displayName,
    pointsBalance: row.pointsBalance,
    trustScore: row.trustScore,
    canAnswer: canAnswerWithTrust(row.trustScore, min),
    accountKind: row.accountKind,
    email: row.email,
    avatarUrl: row.avatarUrl,
    createdAt: row.createdAt,
  };
}

/**
 * Legacy anonymous identity create (device-local).
 * New clients should use /v1/auth/register. Kept so old links do not 404;
 * anonymous accounts cannot access gated member APIs.
 */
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
      accountKind: "anonymous",
      email: null,
      passwordHash: null,
      avatarUrl: null,
      emailVerified: false,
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
      user: {
        ...toUserDto(row, rewards.trustAnswerMinScore),
        pointsBalance: balance || row.pointsBalance,
      },
    },
    201,
  );
});

usersRoutes.get("/users/me", (c) => {
  const user = resolveUser(c);
  if (!user) {
    return c.json(unauthorizedMember(), 401);
  }
  const linked = listLinkedProviders(getDb(), user.id);
  return c.json({
    ...toUserDto(user),
    linkedProviders: linked,
  });
});
