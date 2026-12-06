import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { pointsLedger } from "@onsite/db";
import { getRewardConfig } from "@onsite/config";
import { getDb } from "../lib/db.js";
import {
  LedgerError,
  applyLedgerEntry,
  listLedgerForUser,
  toLedgerDto,
} from "../services/ledger.js";
import {
  gateVerifiedMember,
} from "../services/auth.js";
import type { LedgerReason } from "@onsite/shared";

const LEDGER_REASONS = new Set<LedgerReason>([
  "ask_question",
  "answer_reward",
  "confirm_reward",
  "question_expire_refund",
  "purchase",
  "ad_reward",
  "welcome",
  "adjust",
]);

/**
 * S2: points ledger with idempotency_key.
 * GET /users/me/ledger — list entries (X-User-Id)
 * POST /ledger/entries — apply credit/debit (for S3–S6 + smoke; body.idempotencyKey)
 */
export const ledgerRoutes = new Hono();

ledgerRoutes.get("/users/me/ledger", (c) => {
  const gate = gateVerifiedMember(c);
  if (!gate.ok) {
    return c.json(gate.body, gate.status);
  }
  const member = gate.user;
  const userId = member.id;

  const limitRaw = Number(c.req.query("limit") ?? "50");
  const limit = Number.isFinite(limitRaw) ? limitRaw : 50;
  const db = getDb();
  const entries = listLedgerForUser(db, userId, limit);
  return c.json({
    userId,
    entries: entries.map(toLedgerDto),
  });
});

ledgerRoutes.post("/ledger/entries", async (c) => {
  let body: {
    userId?: string;
    delta?: number;
    reason?: string;
    idempotencyKey?: string;
    refType?: string | null;
    refId?: string | null;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const gate = gateVerifiedMember(c);
  if (!gate.ok) {
    return c.json(gate.body, gate.status);
  }
  const member = gate.user;
  // Member may only write their own ledger via this debug endpoint.
  const userId = member.id;
  if (body.userId?.trim() && body.userId.trim() !== userId) {
    return c.json({ error: "forbidden", message: "cannot write other user ledger" }, 403);
  }

  const reason = body.reason as LedgerReason | undefined;
  if (!reason || !LEDGER_REASONS.has(reason)) {
    return c.json(
      {
        error: "invalid_reason",
        message: `reason must be one of: ${[...LEDGER_REASONS].join(", ")}`,
      },
      400,
    );
  }

  try {
    const result = applyLedgerEntry(getDb(), {
      userId,
      delta: Number(body.delta),
      reason,
      idempotencyKey: String(body.idempotencyKey ?? ""),
      refType: body.refType ?? null,
      refId: body.refId ?? null,
    });
    return c.json(
      {
        created: result.created,
        balance: result.balance,
        entry: toLedgerDto(result.entry),
      },
      result.created ? 201 : 200,
    );
  } catch (err) {
    if (err instanceof LedgerError) {
      const status =
        err.code === "user_not_found"
          ? 404
          : err.code === "insufficient_points"
            ? 409
            : 400;
      return c.json({ error: err.code, message: err.message }, status);
    }
    throw err;
  }
});

/** Demo ad reward: +N points, daily cap. Not a real ad network. */
ledgerRoutes.post("/rewards/ad", (c) => {
  const gate = gateVerifiedMember(c);
  if (!gate.ok) {
    return c.json(gate.body, gate.status);
  }
  const member = gate.user;
  const userId = member.id;
  const rewards = getRewardConfig();
  const db = getDb();
  const day = new Date().toISOString().slice(0, 10);
  const prefix = `ad_reward:${userId}:${day}:`;
  const todayRows = db
    .select()
    .from(pointsLedger)
    .where(eq(pointsLedger.userId, userId))
    .all()
    .filter((row) => row.reason === "ad_reward" && row.idempotencyKey.startsWith(prefix));
  if (todayRows.length >= rewards.adRewardDailyCap) {
    return c.json(
      {
        error: "ad_daily_cap",
        message: "daily ad reward cap reached",
        cap: rewards.adRewardDailyCap,
        earnedToday: todayRows.length * rewards.adRewardPoints,
      },
      409,
    );
  }
  const slot = todayRows.length + 1;
  try {
    const result = applyLedgerEntry(db, {
      userId,
      delta: rewards.adRewardPoints,
      reason: "ad_reward",
      idempotencyKey: `${prefix}${slot}`,
      refType: "ad",
      refId: `${day}:${slot}`,
    });
    return c.json(
      {
        created: result.created,
        demo: true,
        slot,
        cap: rewards.adRewardDailyCap,
        points: rewards.adRewardPoints,
        balance: result.balance,
        entry: toLedgerDto(result.entry),
      },
      result.created ? 201 : 200,
    );
  } catch (err) {
    if (err instanceof LedgerError) {
      const status =
        err.code === "user_not_found"
          ? 404
          : err.code === "insufficient_points"
            ? 409
            : 400;
      return c.json({ error: err.code, message: err.message }, status);
    }
    throw err;
  }
});

/** IAP not connected this round. */
ledgerRoutes.post("/purchases", (c) => {
  const packs = getRewardConfig().iapPacks;
  return c.json(
    {
      error: "purchases_not_available",
      message: "真實收款尚未接通。下一階段建議用 Stripe 或商店內購。",
      packs,
    },
    501,
  );
});
