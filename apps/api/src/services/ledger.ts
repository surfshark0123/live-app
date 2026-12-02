import { randomUUID } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { pointsLedger, users, type Db } from "@onsite/db";
import type { LedgerReason } from "@onsite/shared";

export type ApplyLedgerInput = {
  userId: string;
  delta: number;
  reason: LedgerReason;
  idempotencyKey: string;
  refType?: string | null;
  refId?: string | null;
};

export type LedgerEntryRow = typeof pointsLedger.$inferSelect;

export type ApplyLedgerResult = {
  entry: LedgerEntryRow;
  created: boolean;
  balance: number;
};

export class LedgerError extends Error {
  constructor(
    message: string,
    readonly code:
      | "user_not_found"
      | "insufficient_points"
      | "invalid_delta"
      | "invalid_idempotency_key",
  ) {
    super(message);
    this.name = "LedgerError";
  }
}

/**
 * Idempotent credit/debit. Same idempotency_key returns the original row
 * without changing balance again. users.points_balance stays in sync.
 */
export function applyLedgerEntry(
  db: Db,
  input: ApplyLedgerInput,
): ApplyLedgerResult {
  const key = input.idempotencyKey?.trim();
  if (!key) {
    throw new LedgerError("idempotency_key required", "invalid_idempotency_key");
  }
  if (!Number.isInteger(input.delta) || input.delta === 0) {
    throw new LedgerError("delta must be a non-zero integer", "invalid_delta");
  }

  const existing = db
    .select()
    .from(pointsLedger)
    .where(eq(pointsLedger.idempotencyKey, key))
    .get();

  if (existing) {
    const user = db
      .select()
      .from(users)
      .where(eq(users.id, existing.userId))
      .get();
    return {
      entry: existing,
      created: false,
      balance: user?.pointsBalance ?? 0,
    };
  }

  return db.transaction((tx) => {
    const user = tx
      .select()
      .from(users)
      .where(eq(users.id, input.userId))
      .get();
    if (!user) {
      throw new LedgerError(`user ${input.userId} not found`, "user_not_found");
    }

    const nextBalance = user.pointsBalance + input.delta;
    if (nextBalance < 0) {
      throw new LedgerError("insufficient points", "insufficient_points");
    }

    const now = new Date().toISOString();
    const entry: LedgerEntryRow = {
      id: randomUUID(),
      userId: input.userId,
      delta: input.delta,
      reason: input.reason,
      refType: input.refType ?? null,
      refId: input.refId ?? null,
      idempotencyKey: key,
      createdAt: now,
    };

    tx.insert(pointsLedger).values(entry).run();
    tx.update(users)
      .set({ pointsBalance: nextBalance })
      .where(eq(users.id, input.userId))
      .run();

    return { entry, created: true, balance: nextBalance };
  });
}

export function listLedgerForUser(
  db: Db,
  userId: string,
  limit = 50,
): LedgerEntryRow[] {
  const safeLimit = Math.min(Math.max(limit, 1), 200);
  return db
    .select()
    .from(pointsLedger)
    .where(eq(pointsLedger.userId, userId))
    .orderBy(desc(pointsLedger.createdAt))
    .limit(safeLimit)
    .all();
}

export function getUserBalance(db: Db, userId: string): number | null {
  const row = db.select().from(users).where(eq(users.id, userId)).get();
  return row?.pointsBalance ?? null;
}

/** Dev/M1 helper: require X-User-Id (seed ids user_ask_a / user_ans_b). */
export function requireUserId(headerValue: string | undefined): string | null {
  const id = headerValue?.trim();
  return id && id.length > 0 ? id : null;
}

export function toLedgerDto(entry: LedgerEntryRow) {
  return {
    id: entry.id,
    userId: entry.userId,
    delta: entry.delta,
    reason: entry.reason as LedgerReason,
    refType: entry.refType,
    refId: entry.refId,
    idempotencyKey: entry.idempotencyKey,
    createdAt: entry.createdAt,
  };
}
