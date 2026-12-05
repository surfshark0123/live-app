process.env.AUTH_ALLOW_X_USER_ID = process.env.AUTH_ALLOW_X_USER_ID ?? "1";
/**
 * S6 HTTP smoke: exercises POST /v1/answers/:id/confirmations via Hono app.request.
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
import { app } from "../app.js";
import { getDb, resolveDatabaseUrl } from "../lib/db.js";
import { applyLedgerEntry } from "../services/ledger.js";
import { applyFaceBlurStub } from "../services/face-blur.js";

const ASKER = "user_ask_a";
const ANSWERER = "user_ans_b";
const CONFIRMER = "user_cfm_c";
const PREFIX = `s6_http_${Date.now()}_`;
const IN_LAT = 22.313;
const IN_LNG = 114.0413;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function main() {
  console.log("db:", resolveDatabaseUrl());
  const db = getDb();
  const points = getPointsConfig();
  const price = priceForUrgency("normal", points);
  const expectedAnswerReward = answerRewardForPrice(price, points);
  const questionId = `q_${PREFIX}1`;
  const answerId = `a_${PREFIX}1`;
  const now = new Date().toISOString();

  const asker = db.select().from(users).where(eq(users.id, ASKER)).get();
  const answerer = db.select().from(users).where(eq(users.id, ANSWERER)).get();
  const confirmer = db.select().from(users).where(eq(users.id, CONFIRMER)).get();
  assert(asker && answerer && confirmer, "seed users missing — run pnpm db:setup");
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
      status: "answered",
      createdAt: now,
      expiresAt: null,
    })
    .run();

  const blur = applyFaceBlurStub({
    photoUrl: `file:///tmp/${PREFIX}photo.jpg`,
    photoContentType: "image/jpeg",
  });
  db.insert(answers)
    .values({
      id: answerId,
      questionId,
      responderId: ANSWERER,
      crowdLevel: "medium",
      note: "s6 http",
      status: "pending_confirmation",
      faceBlurApplied: blur.faceBlurApplied,
      captureClient: "mobile_camera",
      createdAt: now,
      confirmedAt: null,
    })
    .run();
  db.insert(verificationPayloads)
    .values({
      answerId,
      photoUrl: blur.photoUrl,
      photoOriginalUrl: blur.photoUrl,
      photoContentType: "image/jpeg",
      latitude: IN_LAT,
      longitude: IN_LNG,
      locationAccuracyM: 8,
      capturedAt: now,
      capturedAtSource: "client",
      captureDevice: "mobile",
      clientReportedAt: now,
      serverReceivedAt: now,
    })
    .run();

  const selfRes = await app.request(`/v1/answers/${answerId}/confirmations`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-user-id": ANSWERER,
    },
    body: JSON.stringify({ verdict: "agree" }),
  });
  assert(selfRes.status === 403, `self-confirm expected 403 got ${selfRes.status}`);

  const askerConfirm = await app.request(`/v1/answers/${answerId}/confirmations`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-user-id": ASKER,
    },
    body: JSON.stringify({ verdict: "agree" }),
  });
  assert(
    askerConfirm.status === 403,
    `asker-confirm expected 403 got ${askerConfirm.status}`,
  );
  const askerConfirmBody = (await askerConfirm.json()) as { error?: string };
  assert(
    askerConfirmBody.error === "cannot_confirm_as_asker",
    `asker-confirm code got ${askerConfirmBody.error}`,
  );

  const okRes = await app.request(`/v1/answers/${answerId}/confirmations`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-user-id": CONFIRMER,
    },
    body: JSON.stringify({ verdict: "agree" }),
  });
  const okBody = (await okRes.json()) as {
    created: boolean;
    reachedThreshold: boolean;
    answer?: { status: string };
    rewards?: {
      answerReward?: { delta: number } | null;
      confirmReward?: { delta: number } | null;
    } | null;
  };
  assert(okRes.status === 201, `confirm expected 201 got ${okRes.status}: ${JSON.stringify(okBody)}`);
  assert(okBody.created === true, "created");
  assert(okBody.reachedThreshold === true, "reachedThreshold");
  assert(okBody.answer?.status === "confirmed", "answer confirmed");
  assert(okBody.rewards?.answerReward?.delta === expectedAnswerReward, "answer reward delta");
  assert(okBody.rewards?.confirmReward?.delta === points.confirmReward, "confirm reward delta");

  const againRes = await app.request(`/v1/answers/${answerId}/confirmations`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-user-id": CONFIRMER,
    },
    body: JSON.stringify({ verdict: "agree" }),
  });
  const againBody = (await againRes.json()) as { created: boolean };
  assert(againRes.status === 200, `idempotent confirm expected 200 got ${againRes.status}`);
  assert(againBody.created === false, "idempotent created=false");

  const health = await app.request("/health");
  const healthBody = (await health.json()) as { stage: string };
  // Health stage tracks product milestone (now S7+); S6 suite still valid at or after S6.
  assert(
    typeof healthBody.stage === "string" &&
      /^S([6-9]|\d{2,})$/.test(healthBody.stage) &&
      Number(healthBody.stage.slice(1)) >= 6,
    `health stage expected >= S6 got ${healthBody.stage}`,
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
          "http_self_confirm_403",
          "http_asker_confirm_403",
          "http_confirm_201",
          "http_rewards",
          "http_idempotent_200",
          "health_stage_at_least_s6",
        ],
        expectedAnswerReward,
        confirmReward: points.confirmReward,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
