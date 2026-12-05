process.env.AUTH_ALLOW_X_USER_ID = process.env.AUTH_ALLOW_X_USER_ID ?? "1";
/**
 * S10 smoke: unanswered expire → full question_expire_refund; answered expire → no refund.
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
import { priceForUrgency } from "@onsite/config";
import { app } from "../app.js";
import { getDb, resolveDatabaseUrl } from "../lib/db.js";

const ASKER = "user_ask_a";
const ANSWERER = "user_ans_b";
const PREFIX = `s10_smoke_${Date.now()}_`;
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
  const price = priceForUrgency("normal");

  const asker = db.select().from(users).where(eq(users.id, ASKER)).get();
  const answerer = db.select().from(users).where(eq(users.id, ANSWERER)).get();
  assert(asker && answerer, "seed users missing — run pnpm db:setup");
  const askerStart = asker.pointsBalance;
  const answererStart = answerer.pointsBalance;

  const createdIds: string[] = [];
  const answerIds: string[] = [];

  try {
    const health = await app.request("/health");
    const healthBody = await jsonOf<{ stage: string }>(health);
    assert(healthBody.stage === "S10", `stage want S10 got ${healthBody.stage}`);

    // A) Unanswered expire → full refund
    const bal0 = db.select().from(users).where(eq(users.id, ASKER)).get()!.pointsBalance;
    const createUnans = await app.request("/v1/questions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-user-id": ASKER,
      },
      body: JSON.stringify({
        venue: "hk_disneyland",
        topic: "crowd_level",
        urgency: "normal",
        expiresAt: new Date(Date.now() - 30_000).toISOString(),
        idempotencyKey: `${PREFIX}unans`,
      }),
    });
    const unansBody = await jsonOf<{ question: { id: string }; error?: string }>(
      createUnans,
    );
    assert(createUnans.status === 201, `unans create ${createUnans.status}`);
    const qUnans = unansBody.question.id;
    createdIds.push(qUnans);

    const get1 = await app.request(`/v1/questions/${qUnans}`);
    const get1Body = await jsonOf<{ question: { status: string } }>(get1);
    assert(get1Body.question.status === "expired", "unans expired");
    const bal1 = db.select().from(users).where(eq(users.id, ASKER)).get()!.pointsBalance;
    assert(bal1 === bal0, `unans refund net-zero want ${bal0} got ${bal1}`);
    const refund = db
      .select()
      .from(pointsLedger)
      .where(eq(pointsLedger.idempotencyKey, `question_expire_refund:${qUnans}`))
      .get();
    assert(!!refund && refund.delta === price, "refund ledger");

    await app.request(`/v1/questions/${qUnans}`);
    const bal1b = db.select().from(users).where(eq(users.id, ASKER)).get()!.pointsBalance;
    assert(bal1b === bal0, "refund idempotent");

    // B) Answered then past TTL: status already answered → no expire refund path
    const bal2 = db.select().from(users).where(eq(users.id, ASKER)).get()!.pointsBalance;
    const createAns = await app.request("/v1/questions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-user-id": ASKER,
      },
      body: JSON.stringify({
        venue: "hk_disneyland",
        topic: "crowd_level",
        urgency: "normal",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        idempotencyKey: `${PREFIX}ans`,
      }),
    });
    const ansQBody = await jsonOf<{ question: { id: string } }>(createAns);
    assert(createAns.status === 201, "ans create");
    const qAns = ansQBody.question.id;
    createdIds.push(qAns);

    const ansRes = await app.request("/v1/answers", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-user-id": ANSWERER,
      },
      body: JSON.stringify(answerBody(qAns, "answered before expire")),
    });
    const ansBody = await jsonOf<{ answer?: { id: string }; error?: string }>(ansRes);
    assert(ansRes.status === 201, `answer want 201 got ${ansRes.status}`);
    answerIds.push(ansBody.answer!.id);

    // Force expiresAt into the past while status remains answered
    db.update(questions)
      .set({ expiresAt: new Date(Date.now() - 5_000).toISOString() })
      .where(eq(questions.id, qAns))
      .run();

    const getAns = await app.request(`/v1/questions/${qAns}`);
    const getAnsBody = await jsonOf<{ question: { status: string } }>(getAns);
    assert(
      getAnsBody.question.status === "answered",
      `answered stay answered got ${getAnsBody.question.status}`,
    );
    const noRefund = db
      .select()
      .from(pointsLedger)
      .where(eq(pointsLedger.idempotencyKey, `question_expire_refund:${qAns}`))
      .get();
    assert(!noRefund, "no refund when answered");
    const bal3 = db.select().from(users).where(eq(users.id, ASKER)).get()!.pointsBalance;
    assert(bal3 === bal2 - price, `answered keep debit want ${bal2 - price} got ${bal3}`);

    console.log(
      JSON.stringify(
        {
          ok: true,
          stage: "S10",
          checks: [
            "unanswered_expire_full_refund",
            "refund_idempotent",
            "answered_no_refund",
            "health_s10",
          ],
        },
        null,
        2,
      ),
    );
  } finally {
    for (const aid of answerIds) {
      db.delete(confirmations).where(eq(confirmations.answerId, aid)).run();
      db.delete(verificationPayloads)
        .where(eq(verificationPayloads.answerId, aid))
        .run();
      db.delete(answers).where(eq(answers.id, aid)).run();
      db.delete(pointsLedger)
        .where(eq(pointsLedger.idempotencyKey, `answer_reward:${aid}`))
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
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
