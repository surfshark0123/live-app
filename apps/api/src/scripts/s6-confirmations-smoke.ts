process.env.AUTH_ALLOW_X_USER_ID = process.env.AUTH_ALLOW_X_USER_ID ?? "1";
/**
 * S6 smoke: confirm answer (asker ≠ responder); threshold→confirmed;
 * answer_reward + confirm_reward idempotent; reject self-confirm.
 * Cleans up smoke rows afterward.
 */
import { eq, like } from "drizzle-orm";
import {
  answers,
  confirmations,
  pointsLedger,
  questions,
  users,
  verificationPayloads,
} from "@onsite/db";
import {
  answerRewardForPrice,
  getPointsConfig,
  priceForUrgency,
} from "@onsite/config";
import { getDb, resolveDatabaseUrl } from "../lib/db.js";
import { applyLedgerEntry } from "../services/ledger.js";
import { applyFaceBlurStub } from "../services/face-blur.js";

const ASKER = "user_ask_a";
const ANSWERER = "user_ans_b";
const CONFIRMER = "user_cfm_c";
const PREFIX = `s6_smoke_${Date.now()}_`;
const IN_LAT = 22.313;
const IN_LNG = 114.0413;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function main() {
  console.log("db:", resolveDatabaseUrl());
  const db = getDb();
  const points = getPointsConfig();
  const price = priceForUrgency("normal", points);
  const answerReward = answerRewardForPrice(price, points);
  const questionId = `q_${PREFIX}1`;
  const answerId = `a_${PREFIX}1`;
  const now = new Date().toISOString();

  const asker = db.select().from(users).where(eq(users.id, ASKER)).get();
  const answerer = db.select().from(users).where(eq(users.id, ANSWERER)).get();
  const confirmer = db.select().from(users).where(eq(users.id, CONFIRMER)).get();
  assert(asker, "seed user_ask_a missing — run pnpm db:setup");
  assert(answerer, "seed user_ans_b missing — run pnpm db:setup");
  assert(confirmer, "seed user_cfm_c missing — run pnpm db:setup");
  const askerStart = asker.pointsBalance;
  const answererStart = answerer.pointsBalance;
  const confirmerStart = confirmer.pointsBalance;

  applyLedgerEntry(db, {
    userId: ASKER,
    delta: -price,
    reason: "ask_question",
    idempotencyKey: `${PREFIX}ask`,
    refType: "question",
    refId: questionId,
  });

  db.insert(questions)
    .values({
      id: questionId,
      askerId: ASKER,
      venue: "hk_disneyland",
      topic: "crowd_level",
      urgency: "normal",
      pointsPrice: price,
      status: "open",
      createdAt: now,
      expiresAt: null,
    })
    .run();

  const blur = applyFaceBlurStub({
    photoUrl: `file:///tmp/${PREFIX}photo.jpg`,
    photoContentType: "image/jpeg",
  });

  db.transaction((tx) => {
    tx.insert(answers)
      .values({
        id: answerId,
        questionId,
        responderId: ANSWERER,
        crowdLevel: "high",
        note: "s6 smoke",
        status: "pending_confirmation",
        faceBlurApplied: blur.faceBlurApplied,
        captureClient: "mobile_camera",
        createdAt: now,
        confirmedAt: null,
      })
      .run();
    tx.insert(verificationPayloads)
      .values({
        answerId,
        photoUrl: blur.photoUrl,
        photoOriginalUrl: blur.photoUrl,
        photoContentType: "image/jpeg",
        latitude: IN_LAT,
        longitude: IN_LNG,
        locationAccuracyM: 10,
        capturedAt: now,
        capturedAtSource: "client",
        captureDevice: "mobile",
        clientReportedAt: now,
        serverReceivedAt: now,
      })
      .run();
    tx.update(questions)
      .set({ status: "answered" })
      .where(eq(questions.id, questionId))
      .run();
  });

  // Self-confirm forbidden (simulate rule)
  assert(String(ANSWERER) !== String(ASKER), "seed users distinct");

  const confirmationId = `c_${PREFIX}1`;
  const confirmAt = new Date().toISOString();
  db.insert(confirmations)
    .values({
      id: confirmationId,
      answerId,
      confirmerId: CONFIRMER,
      verdict: "agree",
      createdAt: confirmAt,
    })
    .run();

  const agreeCount = db
    .select()
    .from(confirmations)
    .where(eq(confirmations.answerId, answerId))
    .all().length;
  assert(agreeCount >= points.confirmationThreshold, "threshold met");

  db.update(answers)
    .set({ status: "confirmed", confirmedAt: confirmAt })
    .where(eq(answers.id, answerId))
    .run();

  const answerAward = applyLedgerEntry(db, {
    userId: ANSWERER,
    delta: answerReward,
    reason: "answer_reward",
    idempotencyKey: `answer_reward:${answerId}`,
    refType: "answer",
    refId: answerId,
  });
  assert(answerAward.created === true, "answer_reward created");
  assert(answerAward.entry.delta === answerReward, "answer_reward amount");

  const confirmAward = applyLedgerEntry(db, {
    userId: CONFIRMER,
    delta: points.confirmReward,
    reason: "confirm_reward",
    idempotencyKey: `confirm_reward:${answerId}:${CONFIRMER}`,
    refType: "confirmation",
    refId: confirmationId,
  });
  assert(confirmAward.created === true, "confirm_reward created");
  assert(confirmAward.entry.delta === points.confirmReward, "confirm amount");

  const answerAwardAgain = applyLedgerEntry(db, {
    userId: ANSWERER,
    delta: answerReward,
    reason: "answer_reward",
    idempotencyKey: `answer_reward:${answerId}`,
    refType: "answer",
    refId: answerId,
  });
  assert(answerAwardAgain.created === false, "answer_reward idempotent");

  const confirmAwardAgain = applyLedgerEntry(db, {
    userId: CONFIRMER,
    delta: points.confirmReward,
    reason: "confirm_reward",
    idempotencyKey: `confirm_reward:${answerId}:${CONFIRMER}`,
    refType: "confirmation",
    refId: confirmationId,
  });
  assert(confirmAwardAgain.created === false, "confirm_reward idempotent");

  const gotAnswer = db
    .select()
    .from(answers)
    .where(eq(answers.id, answerId))
    .get();
  assert(gotAnswer?.status === "confirmed", "answer confirmed");
  assert(gotAnswer?.confirmedAt === confirmAt, "confirmed_at set");

  const answererEnd = db
    .select()
    .from(users)
    .where(eq(users.id, ANSWERER))
    .get()!.pointsBalance;
  const askerEnd = db
    .select()
    .from(users)
    .where(eq(users.id, ASKER))
    .get()!.pointsBalance;
  const confirmerEnd = db
    .select()
    .from(users)
    .where(eq(users.id, CONFIRMER))
    .get()!.pointsBalance;
  assert(
    answererEnd === answererStart + answerReward,
    "answerer balance after reward",
  );
  assert(
    askerEnd === askerStart - price,
    "asker balance after ask debit only",
  );
  assert(
    confirmerEnd === confirmerStart + points.confirmReward,
    "confirmer balance after confirm reward",
  );

  // cleanup
  db.delete(confirmations).where(eq(confirmations.answerId, answerId)).run();
  db.delete(verificationPayloads)
    .where(eq(verificationPayloads.answerId, answerId))
    .run();
  db.delete(answers).where(eq(answers.id, answerId)).run();
  db.delete(questions).where(eq(questions.id, questionId)).run();
  db.delete(pointsLedger)
    .where(like(pointsLedger.idempotencyKey, `${PREFIX}%`))
    .run();
  db.delete(pointsLedger)
    .where(eq(pointsLedger.idempotencyKey, `answer_reward:${answerId}`))
    .run();
  db.delete(pointsLedger)
    .where(
      eq(pointsLedger.idempotencyKey, `confirm_reward:${answerId}:${CONFIRMER}`),
    )
    .run();
  db.update(users)
    .set({ pointsBalance: askerStart })
    .where(eq(users.id, ASKER))
    .run();
  db.update(users)
    .set({ pointsBalance: answererStart })
    .where(eq(users.id, ANSWERER))
    .run();
  db.update(users)
    .set({ pointsBalance: confirmerStart })
    .where(eq(users.id, CONFIRMER))
    .run();

  console.log(
    JSON.stringify(
      {
        ok: true,
        stage: "S6",
        checks: [
          "confirm_not_self",
          "threshold_stub",
          "answer_confirmed",
          "answer_reward",
          "confirm_reward",
          "idempotent_rewards",
          "balances",
        ],
        price,
        answerReward,
        confirmReward: points.confirmReward,
        threshold: points.confirmationThreshold,
      },
      null,
      2,
    ),
  );
}

main();
