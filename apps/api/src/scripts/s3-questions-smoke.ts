process.env.AUTH_ALLOW_X_USER_ID = process.env.AUTH_ALLOW_X_USER_ID ?? "1";
/**
 * S3 smoke: create question with urgency pricing + ledger debit; list/get; idempotent replay.
 * Restores asker balance and deletes smoke rows afterward.
 */
import { eq, like, or } from "drizzle-orm";
import { pointsLedger, questions, users } from "@onsite/db";
import { priceForUrgency } from "@onsite/config";
import { getDb, resolveDatabaseUrl } from "../lib/db.js";
import { applyLedgerEntry, LedgerError } from "../services/ledger.js";

const USER = "user_ask_a";
const PREFIX = `s3_smoke_${Date.now()}_`;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function main() {
  console.log("db:", resolveDatabaseUrl());
  const db = getDb();
  const priceLow = priceForUrgency("low");
  const priceHigh = priceForUrgency("high");

  const before = db.select().from(users).where(eq(users.id, USER)).get();
  assert(before, "seed user_ask_a missing — run pnpm db:setup");
  const startBalance = before.pointsBalance;

  const idem = `${PREFIX}ask_low`;
  const questionId = `q_${PREFIX}1`;

  // Simulate route: debit then insert (same as POST /questions)
  const debit = applyLedgerEntry(db, {
    userId: USER,
    delta: -priceLow,
    reason: "ask_question",
    idempotencyKey: idem,
    refType: "question",
    refId: questionId,
  });
  assert(debit.created === true, "first ask debit should create");
  assert(
    debit.balance === startBalance - priceLow,
    `balance after ask want ${startBalance - priceLow} got ${debit.balance}`,
  );

  const now = new Date().toISOString();
  db.insert(questions)
    .values({
      id: questionId,
      askerId: USER,
      venue: "hk_disneyland",
      topic: "crowd_level",
      urgency: "low",
      pointsPrice: priceLow,
      status: "open",
      createdAt: now,
      expiresAt: null,
    })
    .run();

  const replay = applyLedgerEntry(db, {
    userId: USER,
    delta: -priceLow,
    reason: "ask_question",
    idempotencyKey: idem,
    refType: "question",
    refId: questionId,
  });
  assert(replay.created === false, "replay debit must be idempotent");
  assert(replay.balance === debit.balance, "replay must not change balance");

  const listed = db
    .select()
    .from(questions)
    .where(eq(questions.status, "open"))
    .all();
  assert(
    listed.some((q) => q.id === questionId),
    "open list should include smoke question",
  );

  const got = db
    .select()
    .from(questions)
    .where(eq(questions.id, questionId))
    .get();
  assert(got?.pointsPrice === priceLow, "get by id price");
  assert(got?.urgency === "low", "get by id urgency");

  // high urgency different price
  const highId = `q_${PREFIX}2`;
  const highDebit = applyLedgerEntry(db, {
    userId: USER,
    delta: -priceHigh,
    reason: "ask_question",
    idempotencyKey: `${PREFIX}ask_high`,
    refType: "question",
    refId: highId,
  });
  assert(highDebit.created, "high ask debit");
  assert(
    highDebit.balance === startBalance - priceLow - priceHigh,
    "cumulative debit",
  );
  db.insert(questions)
    .values({
      id: highId,
      askerId: USER,
      venue: "hk_disneyland",
      topic: "crowd_level",
      urgency: "high",
      pointsPrice: priceHigh,
      status: "open",
      createdAt: now,
      expiresAt: null,
    })
    .run();

  let insufficientOk = false;
  try {
    applyLedgerEntry(db, {
      userId: USER,
      delta: -(highDebit.balance + 1),
      reason: "ask_question",
      idempotencyKey: `${PREFIX}overdraw`,
      refType: "question",
      refId: `q_${PREFIX}x`,
    });
  } catch (e) {
    insufficientOk = e instanceof LedgerError && e.code === "insufficient_points";
  }
  assert(insufficientOk, "overdraw must raise insufficient_points");

  // cleanup
  db.delete(questions)
    .where(
      or(eq(questions.id, questionId), eq(questions.id, highId)),
    )
    .run();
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
        stage: "S3",
        checks: [
          "ask_debit_create",
          "idempotent_replay",
          "list_open",
          "get_by_id",
          "urgency_price_high",
          "insufficient_points",
        ],
        priceLow,
        priceHigh,
        startBalance,
        endBalance: db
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
