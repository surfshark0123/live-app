process.env.AUTH_ALLOW_X_USER_ID = process.env.AUTH_ALLOW_X_USER_ID ?? "1";
/**
 * S9 smoke (HTTP via Hono app.request):
 * 1) A creates question → expiresAt ~1h
 * 2) A cannot answer own → 403 cannot_answer_own_question
 * 3) B can answer
 * 4) B cannot confirm own; A can confirm
 * 5) Past expiresAt → status expired / unanswered full refund / answer 403 question_expired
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
import { getQuestionTtlMs, priceForUrgency } from "@onsite/config";
import { app } from "../app.js";
import { getDb, resolveDatabaseUrl } from "../lib/db.js";

const ASKER = "user_ask_a";
const ANSWERER = "user_ans_b";
const CONFIRMER = "user_cfm_c";
const PREFIX = `s9_smoke_${Date.now()}_`;
const IN_LAT = 22.313;
const IN_LNG = 114.0413;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function jsonOf<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

function answerBody(questionId: string, note: string) {
  const now = new Date().toISOString();
  return {
    questionId,
    crowdLevel: "medium",
    note,
    photoUrl: `https://placehold.co/400x300/png?text=${PREFIX}`,
    photoContentType: "image/jpeg",
    latitude: IN_LAT,
    longitude: IN_LNG,
    locationAccuracyM: 12,
    capturedAt: now,
    capturedAtSource: "client",
    captureClient: "mobile_camera",
    captureDevice: "mobile",
    clientReportedAt: now,
  };
}

async function main() {
  console.log("db:", resolveDatabaseUrl());
  const db = getDb();
  const ttlMs = getQuestionTtlMs();
  const price = priceForUrgency("low");

  const asker = db.select().from(users).where(eq(users.id, ASKER)).get();
  const answerer = db.select().from(users).where(eq(users.id, ANSWERER)).get();
  const confirmer = db.select().from(users).where(eq(users.id, CONFIRMER)).get();
  assert(asker && answerer && confirmer, "seed users missing — run pnpm db:setup");
  const askerStart = asker.pointsBalance;
  const answererStart = answerer.pointsBalance;
  const confirmerStart = confirmer.pointsBalance;

  const createdIds: string[] = [];
  const answerIds: string[] = [];

  try {
    // 1) Create question as A
    const createRes = await app.request("/v1/questions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-user-id": ASKER,
      },
      body: JSON.stringify({
        venue: "hk_disneyland",
        topic: "crowd_level",
        urgency: "low",
        idempotencyKey: `${PREFIX}ask1`,
      }),
    });
    const createBody = await jsonOf<{
      created: boolean;
      question: {
        id: string;
        askerId: string;
        status: string;
        expiresAt: string | null;
        createdAt: string;
        msRemaining?: number;
      };
      error?: string;
    }>(createRes);
    assert(
      createRes.status === 201,
      `create want 201 got ${createRes.status}: ${JSON.stringify(createBody)}`,
    );
    assert(createBody.created === true, "created");
    assert(createBody.question.askerId === ASKER, "askerId");
    assert(!!createBody.question.expiresAt, "expiresAt set");
    const expiresAtMs = Date.parse(createBody.question.expiresAt!);
    const createdAtMs = Date.parse(createBody.question.createdAt);
    const delta = expiresAtMs - createdAtMs;
    assert(
      Math.abs(delta - ttlMs) < 5000,
      `expiresAt delta want ~${ttlMs} got ${delta}`,
    );
    assert(
      (createBody.question.msRemaining ?? 0) > ttlMs - 60_000,
      "msRemaining roughly within 1h",
    );
    const q1 = createBody.question.id;
    createdIds.push(q1);

    // 2) A cannot answer own
    const selfAns = await app.request("/v1/answers", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-user-id": ASKER,
      },
      body: JSON.stringify(answerBody(q1, "self")),
    });
    const selfBody = await jsonOf<{ error?: string }>(selfAns);
    assert(selfAns.status === 403, `self-answer want 403 got ${selfAns.status}`);
    assert(
      selfBody.error === "cannot_answer_own_question",
      `self-answer code want cannot_answer_own_question got ${selfBody.error}`,
    );

    // 3) B can answer
    const bAns = await app.request("/v1/answers", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-user-id": ANSWERER,
      },
      body: JSON.stringify(answerBody(q1, "s9 b")),
    });
    const bBody = await jsonOf<{
      created?: boolean;
      answer?: { id: string; status: string };
      error?: string;
    }>(bAns);
    assert(
      bAns.status === 201,
      `B answer want 201 got ${bAns.status}: ${JSON.stringify(bBody)}`,
    );
    assert(bBody.answer?.id, "answer id");
    const a1 = bBody.answer!.id;
    answerIds.push(a1);

    // 4) B cannot confirm own; A (asker) cannot confirm; C can confirm
    const selfConfirm = await app.request(`/v1/answers/${a1}/confirmations`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-user-id": ANSWERER,
      },
      body: JSON.stringify({ verdict: "agree" }),
    });
    const selfConfirmBody = await jsonOf<{ error?: string }>(selfConfirm);
    assert(
      selfConfirm.status === 403,
      `self-confirm want 403 got ${selfConfirm.status}`,
    );
    assert(
      selfConfirmBody.error === "cannot_confirm_own_answer",
      `self-confirm code got ${selfConfirmBody.error}`,
    );

    const askerConfirm = await app.request(`/v1/answers/${a1}/confirmations`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-user-id": ASKER,
      },
      body: JSON.stringify({ verdict: "agree" }),
    });
    const askerConfirmBody = await jsonOf<{ error?: string }>(askerConfirm);
    assert(
      askerConfirm.status === 403,
      `asker-confirm want 403 got ${askerConfirm.status}`,
    );
    assert(
      askerConfirmBody.error === "cannot_confirm_as_asker",
      `asker-confirm code got ${askerConfirmBody.error}`,
    );

    const okConfirm = await app.request(`/v1/answers/${a1}/confirmations`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-user-id": CONFIRMER,
      },
      body: JSON.stringify({ verdict: "agree" }),
    });
    const okConfirmBody = await jsonOf<{
      created?: boolean;
      reachedThreshold?: boolean;
      answer?: { status: string };
    }>(okConfirm);
    assert(
      okConfirm.status === 201,
      `C confirm want 201 got ${okConfirm.status}: ${JSON.stringify(okConfirmBody)}`,
    );
    assert(okConfirmBody.created === true, "confirm created");
    assert(okConfirmBody.answer?.status === "confirmed", "answer confirmed");

    // 5) Expired question: create with past expiresAt via body override
    const balBeforeExpAsk = db
      .select()
      .from(users)
      .where(eq(users.id, ASKER))
      .get()!.pointsBalance;
    const expRes = await app.request("/v1/questions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-user-id": ASKER,
      },
      body: JSON.stringify({
        venue: "hk_disneyland",
        topic: "crowd_level",
        urgency: "low",
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
        idempotencyKey: `${PREFIX}ask_expired`,
      }),
    });
    const expBody = await jsonOf<{
      question: { id: string; status: string; expiresAt: string | null };
      error?: string;
    }>(expRes);
    assert(
      expRes.status === 201,
      `expired create want 201 got ${expRes.status}: ${JSON.stringify(expBody)}`,
    );
    const qExp = expBody.question.id;
    createdIds.push(qExp);

    const getExp = await app.request(`/v1/questions/${qExp}`);
    const getExpBody = await jsonOf<{
      question: { status: string; msRemaining?: number };
    }>(getExp);
    assert(getExp.status === 200, "get expired");
    assert(
      getExpBody.question.status === "expired",
      `lazy expire want expired got ${getExpBody.question.status}`,
    );
    assert(
      (getExpBody.question.msRemaining ?? 0) === 0,
      "msRemaining 0 when expired",
    );

    // S10: unanswered expire → full refund (idempotent on re-GET)
    const balAfterExpire = db
      .select()
      .from(users)
      .where(eq(users.id, ASKER))
      .get()?.pointsBalance;
    assert(
      balAfterExpire === balBeforeExpAsk,
      `expire refund want balance ${balBeforeExpAsk} got ${balAfterExpire}`,
    );
    const refundEntry = db
      .select()
      .from(pointsLedger)
      .where(eq(pointsLedger.idempotencyKey, `question_expire_refund:${qExp}`))
      .get();
    assert(!!refundEntry, "question_expire_refund ledger row");
    assert(refundEntry!.delta === price, `refund delta want ${price}`);
    const getExp2 = await app.request(`/v1/questions/${qExp}`);
    assert(getExp2.status === 200, "re-get expired");
    const balReplay = db
      .select()
      .from(users)
      .where(eq(users.id, ASKER))
      .get()?.pointsBalance;
    assert(
      balReplay === balBeforeExpAsk,
      "expire refund idempotent on re-get",
    );

    const ansExp = await app.request("/v1/answers", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-user-id": ANSWERER,
      },
      body: JSON.stringify(answerBody(qExp, "too late")),
    });
    const ansExpBody = await jsonOf<{ error?: string }>(ansExp);
    assert(
      ansExp.status === 403,
      `answer expired want 403 got ${ansExp.status}`,
    );
    assert(
      ansExpBody.error === "question_expired",
      `expired code want question_expired got ${ansExpBody.error}`,
    );

    const health = await app.request("/health");
    const healthBody = await jsonOf<{ stage: string }>(health);
    assert(healthBody.stage === "S10", `health stage want S10 got ${healthBody.stage}`);

    console.log(
      JSON.stringify(
        {
          ok: true,
          stage: "S9",
          ttlMs,
          checks: [
            "create_expiresAt_1h",
            "cannot_answer_own_question_403",
            "other_can_answer",
            "cannot_confirm_own_answer_403",
            "cannot_confirm_as_asker_403",
            "confirmer_can_confirm",
            "lazy_expire_on_get",
            "question_expired_403",
            "health_s10",
            "expire_refund_full",
            "expire_refund_idempotent",
          ],
        },
        null,
        2,
      ),
    );
  } finally {
    // cleanup smoke rows + restore balances
    for (const aid of answerIds) {
      db.delete(confirmations).where(eq(confirmations.answerId, aid)).run();
      db.delete(verificationPayloads)
        .where(eq(verificationPayloads.answerId, aid))
        .run();
      db.delete(answers).where(eq(answers.id, aid)).run();
      db.delete(pointsLedger)
        .where(eq(pointsLedger.idempotencyKey, `answer_reward:${aid}`))
        .run();
      db.delete(pointsLedger)
        .where(
          eq(pointsLedger.idempotencyKey, `confirm_reward:${aid}:${CONFIRMER}`),
        )
        .run();
    }
    for (const qid of createdIds) {
      const leftover = db
        .select()
        .from(answers)
        .where(eq(answers.questionId, qid))
        .all();
      for (const a of leftover) {
        db.delete(confirmations).where(eq(confirmations.answerId, a.id)).run();
        db.delete(verificationPayloads)
          .where(eq(verificationPayloads.answerId, a.id))
          .run();
        db.delete(answers).where(eq(answers.id, a.id)).run();
      }
      db.delete(pointsLedger)
        .where(eq(pointsLedger.idempotencyKey, `question_expire_refund:${qid}`))
        .run();
      db.delete(questions).where(eq(questions.id, qid)).run();
    }
    db.delete(pointsLedger)
      .where(like(pointsLedger.idempotencyKey, `${PREFIX}%`))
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
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
