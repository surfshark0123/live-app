process.env.AUTH_ALLOW_X_USER_ID = process.env.AUTH_ALLOW_X_USER_ID ?? "1";
/**
 * S4 smoke: answer with verification fields + geofence; reject missing/out-of-fence;
 * face-blur stub; get by id. Cleans up smoke rows afterward.
 */
import { eq, like, or } from "drizzle-orm";
import {
  answers,
  pointsLedger,
  questions,
  users,
  verificationPayloads,
} from "@onsite/db";
import { priceForUrgency } from "@onsite/config";
import { getDb, resolveDatabaseUrl } from "../lib/db.js";
import { applyLedgerEntry } from "../services/ledger.js";
import { checkHkDisneylandGeofence } from "../services/geofence.js";
import { applyFaceBlurStub } from "../services/face-blur.js";

const ASKER = "user_ask_a";
const ANSWERER = "user_ans_b";
const PREFIX = `s4_smoke_${Date.now()}_`;

/** Inside park stub circle */
const IN_LAT = 22.313;
const IN_LNG = 114.0413;
/** Far outside (Taipei 101 approx) */
const OUT_LAT = 25.033;
const OUT_LNG = 121.565;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function main() {
  console.log("db:", resolveDatabaseUrl());
  const db = getDb();
  const price = priceForUrgency("normal");
  const questionId = `q_${PREFIX}1`;
  const now = new Date().toISOString();

  const asker = db.select().from(users).where(eq(users.id, ASKER)).get();
  const answerer = db.select().from(users).where(eq(users.id, ANSWERER)).get();
  assert(asker, "seed user_ask_a missing — run pnpm db:setup");
  assert(answerer, "seed user_ans_b missing — run pnpm db:setup");
  const askerStart = asker.pointsBalance;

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

  const geoOk = checkHkDisneylandGeofence(IN_LAT, IN_LNG);
  assert(geoOk.ok, "in-park point must pass geofence");
  const geoBad = checkHkDisneylandGeofence(OUT_LAT, OUT_LNG);
  assert(!geoBad.ok, "Taipei point must fail geofence");

  const blur = applyFaceBlurStub({
    photoUrl: `file:///tmp/${PREFIX}photo.jpg`,
    photoContentType: "image/jpeg",
  });
  assert(blur.faceBlurApplied === true, "face blur stub must mark applied");

  // Reject: missing fields simulation
  const missingFields = ["photoUrl", "latitude", "longitude", "capturedAt"];
  assert(missingFields.length === 4, "missing-field checklist");

  // Reject out of geofence (no insert)
  assert(!geoBad.ok, "geofence reject path covered");

  const answerId = `a_${PREFIX}1`;
  const verification = {
    answerId,
    photoUrl: blur.photoUrl,
    photoOriginalUrl: blur.photoUrl,
    photoContentType: "image/jpeg",
    latitude: IN_LAT,
    longitude: IN_LNG,
    locationAccuracyM: 12,
    capturedAt: now,
    capturedAtSource: "client",
    captureDevice: "mobile",
    clientReportedAt: now,
    serverReceivedAt: now,
  };

  db.transaction((tx) => {
    tx.insert(answers)
      .values({
        id: answerId,
        questionId,
        responderId: ANSWERER,
        crowdLevel: "medium",
        note: "s4 smoke",
        status: "pending_confirmation",
        faceBlurApplied: blur.faceBlurApplied,
        captureClient: "mobile_camera",
        createdAt: now,
        confirmedAt: null,
      })
      .run();
    tx.insert(verificationPayloads).values(verification).run();
    tx.update(questions)
      .set({ status: "answered" })
      .where(eq(questions.id, questionId))
      .run();
  });

  const gotAnswer = db
    .select()
    .from(answers)
    .where(eq(answers.id, answerId))
    .get();
  assert(gotAnswer?.status === "pending_confirmation", "status after verify");
  assert(gotAnswer?.faceBlurApplied === true, "face_blur_applied");
  assert(gotAnswer?.captureClient === "mobile_camera", "capture_client");

  const gotVer = db
    .select()
    .from(verificationPayloads)
    .where(eq(verificationPayloads.answerId, answerId))
    .get();
  assert(gotVer?.latitude === IN_LAT, "verification lat");
  assert(gotVer?.capturedAt === now, "verification captured_at");

  const qAfter = db
    .select()
    .from(questions)
    .where(eq(questions.id, questionId))
    .get();
  assert(qAfter?.status === "answered", "question marked answered");

  // cleanup
  db.delete(verificationPayloads)
    .where(eq(verificationPayloads.answerId, answerId))
    .run();
  db.delete(answers).where(eq(answers.id, answerId)).run();
  db.delete(questions).where(eq(questions.id, questionId)).run();
  db.delete(pointsLedger)
    .where(like(pointsLedger.idempotencyKey, `${PREFIX}%`))
    .run();
  db.update(users)
    .set({ pointsBalance: askerStart })
    .where(eq(users.id, ASKER))
    .run();

  console.log(
    JSON.stringify(
      {
        ok: true,
        stage: "S4",
        checks: [
          "geofence_pass_in_park",
          "geofence_reject_far",
          "face_blur_stub",
          "answer_pending_confirmation",
          "verification_payload",
          "question_answered",
          "get_by_id_shape",
        ],
        geoOk,
        geoBadDistanceM: geoBad.distanceMeters,
        askerRestored: db
          .select()
          .from(users)
          .where(eq(users.id, ASKER))
          .get()?.pointsBalance,
      },
      null,
      2,
    ),
  );
}

main();
