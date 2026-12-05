process.env.AUTH_ALLOW_X_USER_ID = process.env.AUTH_ALLOW_X_USER_ID ?? "1";
/**
 * S2 smoke: idempotent debit/credit + list ledger against local seed DB.
 * Restores asker balance afterward.
 */
import { eq, like } from "drizzle-orm";
import { pointsLedger, users } from "@onsite/db";
import { getDb, resolveDatabaseUrl } from "../lib/db.js";
import {
  LedgerError,
  applyLedgerEntry,
  listLedgerForUser,
} from "../services/ledger.js";

const USER = "user_ask_a";
const PREFIX = `s2_smoke_${Date.now()}_`;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function main() {
  console.log("db:", resolveDatabaseUrl());
  const db = getDb();

  const before = db.select().from(users).where(eq(users.id, USER)).get();
  assert(before, "seed user_ask_a missing — run pnpm db:setup");
  const startBalance = before.pointsBalance;

  const debitKey = `${PREFIX}ask`;
  const r1 = applyLedgerEntry(db, {
    userId: USER,
    delta: -10,
    reason: "ask_question",
    idempotencyKey: debitKey,
    refType: "question",
    refId: "q_smoke",
  });
  assert(r1.created === true, "first debit should create");
  assert(r1.balance === startBalance - 10, `balance after debit want ${startBalance - 10} got ${r1.balance}`);

  const r2 = applyLedgerEntry(db, {
    userId: USER,
    delta: -10,
    reason: "ask_question",
    idempotencyKey: debitKey,
    refType: "question",
    refId: "q_smoke",
  });
  assert(r2.created === false, "replay must be idempotent");
  assert(r2.balance === r1.balance, "replay must not change balance");
  assert(r2.entry.id === r1.entry.id, "replay must return same entry");

  let insufficientOk = false;
  try {
    applyLedgerEntry(db, {
      userId: USER,
      delta: -(r1.balance + 1),
      reason: "ask_question",
      idempotencyKey: `${PREFIX}overdraw`,
    });
  } catch (e) {
    insufficientOk = e instanceof LedgerError && e.code === "insufficient_points";
  }
  assert(insufficientOk, "overdraw must raise insufficient_points");

  const credit = applyLedgerEntry(db, {
    userId: USER,
    delta: 10,
    reason: "adjust",
    idempotencyKey: `${PREFIX}restore`,
  });
  assert(credit.created && credit.balance === startBalance, "restore balance");

  const listed = listLedgerForUser(db, USER, 20);
  assert(
    listed.some((e) => e.idempotencyKey === debitKey),
    "list should include smoke debit",
  );

  // cleanup smoke rows
  db.delete(pointsLedger)
    .where(like(pointsLedger.idempotencyKey, `${PREFIX}%`))
    .run();
  db.update(users)
    .set({ pointsBalance: startBalance })
    .where(eq(users.id, USER))
    .run();

  console.log(
    JSON.stringify(
      {
        ok: true,
        stage: "S2",
        checks: [
          "debit_create",
          "idempotent_replay",
          "insufficient_points",
          "restore",
          "list",
        ],
        startBalance,
        endBalance: getDb()
          .select()
          .from(users)
          .where(eq(users.id, USER))
          .get()?.pointsBalance,
      },
      null,
      2,
    ),
  );
}

main();
