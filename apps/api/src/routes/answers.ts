import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import {
  answers,
  answerReports,
  confirmations,
  questions,
  users,
  verificationPayloads,
} from "@onsite/db";
import {
  answerRewardForPrice,
  canAnswerWithTrust,
  getPointsConfig,
  getRewardConfig,
} from "@onsite/config";
import type {
  AnswerDto,
  AnswerStatus,
  CaptureClient,
  CaptureDevice,
  CapturedAtSource,
  ConfirmationDto,
  CrowdLevel,
  VerificationPayloadDto,
} from "@onsite/shared";
import { getDb } from "../lib/db.js";
import {
  effectiveQuestionStatus,
  ensureQuestionNotStale,
} from "./questions.js";
import {
  applyLedgerEntry,
  LedgerError,
  toLedgerDto,
} from "../services/ledger.js";
import {
  gateVerifiedMember,
} from "../services/auth.js";
import { checkHongKongBounds } from "../services/geofence.js";
import { applyFaceBlurStub } from "../services/face-blur.js";

const CROWD_LEVELS = new Set<CrowdLevel>([
  "low",
  "medium",
  "high",
  "very_high",
]);
const CAPTURED_AT_SOURCES = new Set<CapturedAtSource>([
  "exif",
  "client",
  "server_receive",
]);

function toAnswerDto(
  row: typeof answers.$inferSelect,
  extras?: { questionAskerId?: string },
): AnswerDto {
  return {
    id: row.id,
    questionId: row.questionId,
    responderId: row.responderId,
    crowdLevel: row.crowdLevel as CrowdLevel,
    note: row.note,
    status: row.status as AnswerStatus,
    faceBlurApplied: row.faceBlurApplied,
    captureClient: row.captureClient as CaptureClient,
    createdAt: row.createdAt,
    confirmedAt: row.confirmedAt,
    ...(extras?.questionAskerId
      ? { questionAskerId: extras.questionAskerId }
      : {}),
  };
}

function toVerificationDto(
  row: typeof verificationPayloads.$inferSelect,
): VerificationPayloadDto {
  return {
    answerId: row.answerId,
    photoUrl: row.photoUrl,
    photoOriginalUrl: row.photoOriginalUrl,
    photoContentType: row.photoContentType,
    latitude: row.latitude,
    longitude: row.longitude,
    locationAccuracyM: row.locationAccuracyM,
    capturedAt: row.capturedAt,
    capturedAtSource: row.capturedAtSource as CapturedAtSource,
    captureDevice: row.captureDevice as CaptureDevice,
    clientReportedAt: row.clientReportedAt,
    serverReceivedAt: row.serverReceivedAt,
  };
}


function toConfirmationDto(
  row: typeof confirmations.$inferSelect,
): ConfirmationDto {
  return {
    id: row.id,
    answerId: row.answerId,
    confirmerId: row.confirmerId,
    verdict: row.verdict as ConfirmationDto["verdict"],
    createdAt: row.createdAt,
  };
}

function isFiniteNumber(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/**
 * S4: Answers API + verification (required fields; geofence constant circle).
 * S5 hook: face-blur stub marks face_blur_applied.
 * S6: confirmations (confirmer ≠ responder ≠ asker; threshold stub; rewards + idempotency).
 * S9: reject self-answer + expired.
 * POST /answers · GET /answers · GET /answers/:id · POST /answers/:id/confirmations
 */
export const answersRoutes = new Hono();

answersRoutes.post("/answers", async (c) => {
  const gate = gateVerifiedMember(c);
  if (!gate.ok) {
    return c.json(gate.body, gate.status);
  }
  const member = gate.user;
  const userId = member.id;

  let body: {
    questionId?: string;
    crowdLevel?: string;
    note?: string | null;
    photoUrl?: string;
    photoOriginalUrl?: string | null;
    photoContentType?: string;
    latitude?: number;
    longitude?: number;
    locationAccuracyM?: number | null;
    capturedAt?: string;
    capturedAtSource?: string;
    captureClient?: string;
    captureDevice?: string;
    clientReportedAt?: string;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const questionId = body.questionId?.trim();
  const crowdLevel = body.crowdLevel?.trim() as CrowdLevel | undefined;
  const photoUrl = body.photoUrl?.trim();
  const photoContentType =
    body.photoContentType?.trim() || "image/jpeg";
  const capturedAt = body.capturedAt?.trim();
  const capturedAtSource = (body.capturedAtSource?.trim() ||
    "client") as CapturedAtSource;
  const captureClient = (body.captureClient?.trim() ||
    "mobile_camera") as CaptureClient;
  const captureDevice = (body.captureDevice?.trim() ||
    "mobile") as CaptureDevice;
  const clientReportedAt =
    body.clientReportedAt?.trim() || new Date().toISOString();
  const latitude = body.latitude;
  const longitude = body.longitude;

  const missing: string[] = [];
  if (!questionId) missing.push("questionId");
  if (!crowdLevel) missing.push("crowdLevel");
  if (!photoUrl) missing.push("photoUrl");
  if (!isFiniteNumber(latitude)) missing.push("latitude");
  if (!isFiniteNumber(longitude)) missing.push("longitude");
  if (!capturedAt) missing.push("capturedAt");
  if (missing.length > 0) {
    return c.json(
      {
        error: "missing_fields",
        message: `required: ${missing.join(", ")}`,
        missing,
      },
      400,
    );
  }

  if (!CROWD_LEVELS.has(crowdLevel!)) {
    return c.json(
      {
        error: "invalid_crowd_level",
        message: `crowdLevel must be one of: ${[...CROWD_LEVELS].join(", ")}`,
      },
      400,
    );
  }
  if (!CAPTURED_AT_SOURCES.has(capturedAtSource)) {
    return c.json(
      {
        error: "invalid_captured_at_source",
        message: `capturedAtSource must be one of: ${[...CAPTURED_AT_SOURCES].join(", ")}`,
      },
      400,
    );
  }
  if (captureClient !== "mobile_camera") {
    return c.json(
      {
        error: "invalid_capture_client",
        message: "v1 accepts captureClient=mobile_camera only",
      },
      400,
    );
  }
  if (captureDevice !== "mobile") {
    return c.json(
      {
        error: "invalid_capture_device",
        message: "v1 accepts captureDevice=mobile only",
      },
      400,
    );
  }
  if (Number.isNaN(Date.parse(capturedAt!))) {
    return c.json(
      {
        error: "invalid_captured_at",
        message: "capturedAt must be an ISO-8601 datetime",
      },
      400,
    );
  }

  const geo = checkHongKongBounds(latitude!, longitude!);
  if (!geo.ok) {
    return c.json(
      {
        error: "geofence_rejected",
        message: "定位須在香港範圍內才能送出 Response",
        geofence: geo,
      },
      422,
    );
  }

  const MAX_PHOTO_CHARS = 1_500_000;
  if (photoUrl!.length > MAX_PHOTO_CHARS) {
    return c.json(
      {
        error: "photo_too_large",
        message: "photo is too large; please use a smaller photo",
      },
      413,
    );
  }

  const db = getDb();
  const responder = db.select().from(users).where(eq(users.id, userId)).get();
  if (!responder) {
    return c.json(
      { error: "user_not_found", message: `user ${userId} not found` },
      404,
    );
  }
  const rewards = getRewardConfig();
  if (!canAnswerWithTrust(responder.trustScore, rewards.trustAnswerMinScore)) {
    return c.json(
      {
        error: "trust_restricted",
        message: "trust score too low to submit a new Response",
        trustScore: responder.trustScore,
        minScore: rewards.trustAnswerMinScore,
      },
      403,
    );
  }

  const question = db
    .select()
    .from(questions)
    .where(eq(questions.id, questionId!))
    .get();
  if (!question) {
    return c.json(
      {
        error: "question_not_found",
        message: `question ${questionId} not found`,
      },
      404,
    );
  }
  const freshQuestion = ensureQuestionNotStale(question);
  const effStatus = effectiveQuestionStatus(freshQuestion);

  if (freshQuestion.askerId === userId) {
    return c.json(
      {
        error: "cannot_answer_own_question",
        message: "asker cannot answer their own question",
      },
      403,
    );
  }

  if (effStatus === "expired") {
    return c.json(
      {
        error: "question_expired",
        message: "question TTL elapsed; answering is blocked (expired = free read)",
      },
      403,
    );
  }

  if (effStatus !== "open") {
    return c.json(
      {
        error: "question_not_open",
        message: `question status is ${effStatus}`,
      },
      409,
    );
  }

  const blur = applyFaceBlurStub({
    photoUrl: photoUrl!,
    photoContentType,
  });
  const answerId = randomUUID();
  const now = new Date().toISOString();
  const answerRow = {
    id: answerId,
    questionId: questionId!,
    responderId: userId,
    crowdLevel: crowdLevel!,
    note: body.note?.trim() || null,
    status: "pending_confirmation" as const,
    faceBlurApplied: blur.faceBlurApplied,
    captureClient,
    createdAt: now,
    confirmedAt: null as string | null,
  };
  const verificationRow = {
    answerId,
    photoUrl: blur.photoUrl,
    photoOriginalUrl: body.photoOriginalUrl?.trim() || photoUrl!,
    photoContentType,
    latitude: latitude!,
    longitude: longitude!,
    locationAccuracyM: isFiniteNumber(body.locationAccuracyM)
      ? body.locationAccuracyM
      : null,
    capturedAt: capturedAt!,
    capturedAtSource,
    captureDevice,
    clientReportedAt,
    serverReceivedAt: now,
  };

  db.transaction((tx) => {
    tx.insert(answers).values(answerRow).run();
    tx.insert(verificationPayloads).values(verificationRow).run();
    tx.update(questions)
      .set({ status: "answered" })
      .where(eq(questions.id, questionId!))
      .run();
  });

  return c.json(
    {
      created: true,
      answer: toAnswerDto(answerRow),
      verification: toVerificationDto(verificationRow),
      geofence: geo,
      faceBlur: { applied: blur.faceBlurApplied, stub: true },
    },
    201,
  );
});

answersRoutes.get("/answers", (c) => {
  {
    const gate = gateVerifiedMember(c);
    if (!gate.ok) {
      return c.json(gate.body, gate.status);
    }
  }
  const statusFilter = (c.req.query("status") ?? "pending_confirmation").trim();
  const questionId = c.req.query("questionId")?.trim();
  const db = getDb();

  const conditions = [];
  if (statusFilter !== "all") {
    conditions.push(eq(answers.status, statusFilter));
  }
  if (questionId) {
    conditions.push(eq(answers.questionId, questionId));
  }

  const rows =
    conditions.length === 0
      ? db.select().from(answers).orderBy(desc(answers.createdAt)).all()
      : conditions.length === 1
        ? db
            .select()
            .from(answers)
            .where(conditions[0]!)
            .orderBy(desc(answers.createdAt))
            .all()
        : db
            .select()
            .from(answers)
            .where(and(...conditions))
            .orderBy(desc(answers.createdAt))
            .all();

  const askerByQuestion = new Map<string, string>();
  for (const row of rows) {
    if (askerByQuestion.has(row.questionId)) continue;
    const q = db
      .select()
      .from(questions)
      .where(eq(questions.id, row.questionId))
      .get();
    if (q) askerByQuestion.set(row.questionId, q.askerId);
  }

  return c.json({
    status: statusFilter,
    questionId: questionId ?? null,
    answers: rows.map((row) =>
      toAnswerDto(row, {
        questionAskerId: askerByQuestion.get(row.questionId),
      }),
    ),
  });
});

answersRoutes.get("/answers/:id", (c) => {
  {
    const gate = gateVerifiedMember(c);
    if (!gate.ok) {
      return c.json(gate.body, gate.status);
    }
  }
  const id = c.req.param("id");
  const db = getDb();
  const row = db.select().from(answers).where(eq(answers.id, id)).get();
  if (!row) {
    return c.json(
      { error: "not_found", message: `answer ${id} not found` },
      404,
    );
  }
  const verification = db
    .select()
    .from(verificationPayloads)
    .where(eq(verificationPayloads.answerId, id))
    .get();
  const qRow = db
    .select()
    .from(questions)
    .where(eq(questions.id, row.questionId))
    .get();
  return c.json({
    answer: toAnswerDto(row, {
      questionAskerId: qRow?.askerId,
    }),
    verification: verification ? toVerificationDto(verification) : null,
  });
});

answersRoutes.post("/answers/:id/confirmations", async (c) => {
  const gate = gateVerifiedMember(c);
  if (!gate.ok) {
    return c.json(gate.body, gate.status);
  }
  const member = gate.user;
  const userId = member.id;

  const answerId = c.req.param("id");
  let body: { verdict?: string } = {};
  try {
    const raw = await c.req.text();
    if (raw.trim()) body = JSON.parse(raw);
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const verdict = (body.verdict?.trim() || "agree") as ConfirmationDto["verdict"];
  if (verdict !== "agree") {
    return c.json(
      {
        error: "invalid_verdict",
        message: "v1 accepts verdict=agree only",
      },
      400,
    );
  }

  const db = getDb();
  const confirmer = db.select().from(users).where(eq(users.id, userId)).get();
  if (!confirmer) {
    return c.json(
      { error: "user_not_found", message: `user ${userId} not found` },
      404,
    );
  }

  const answer = db.select().from(answers).where(eq(answers.id, answerId)).get();
  if (!answer) {
    return c.json(
      { error: "not_found", message: `answer ${answerId} not found` },
      404,
    );
  }

  if (answer.responderId === userId) {
    return c.json(
      {
        error: "cannot_confirm_own_answer",
        message: "confirmer must not be the responder",
      },
      403,
    );
  }

  const existingSame = db
    .select()
    .from(confirmations)
    .where(eq(confirmations.answerId, answerId))
    .all()
    .find((row) => row.confirmerId === userId);

  if (existingSame) {
    const refreshed = db
      .select()
      .from(answers)
      .where(eq(answers.id, answerId))
      .get()!;
    const agreeCount = db
      .select()
      .from(confirmations)
      .where(eq(confirmations.answerId, answerId))
      .all().length;
    return c.json({
      created: false,
      reachedThreshold: refreshed.status === "confirmed",
      agreeCount,
      confirmation: toConfirmationDto(existingSame),
      answer: toAnswerDto(refreshed),
      rewards: null,
    });
  }

  if (answer.status === "confirmed") {
    return c.json(
      {
        error: "already_confirmed",
        message: "answer already reached confirmation threshold",
      },
      409,
    );
  }

  if (answer.status !== "pending_confirmation") {
    return c.json(
      {
        error: "answer_not_confirmable",
        message: `answer status is ${answer.status}`,
      },
      409,
    );
  }

  const question = db
    .select()
    .from(questions)
    .where(eq(questions.id, answer.questionId))
    .get();
  if (!question) {
    return c.json(
      {
        error: "question_not_found",
        message: `question ${answer.questionId} not found`,
      },
      404,
    );
  }

  if (question.askerId === userId) {
    return c.json(
      {
        error: "cannot_confirm_as_asker",
        message: "asker cannot confirm answers on their own question",
      },
      403,
    );
  }

  const points = getPointsConfig();
  const confirmationId = randomUUID();
  const now = new Date().toISOString();
  const confirmationRow = {
    id: confirmationId,
    answerId,
    confirmerId: userId,
    verdict,
    createdAt: now,
  };

  db.insert(confirmations).values(confirmationRow).run();

  const agreeCount = db
    .select()
    .from(confirmations)
    .where(eq(confirmations.answerId, answerId))
    .all().length;

  let reachedThreshold = false;
  let rewards: {
    answerReward: ReturnType<typeof toLedgerDto> | null;
    confirmReward: ReturnType<typeof toLedgerDto> | null;
    answererBalance: number | null;
    confirmerBalance: number | null;
  } | null = null;

  if (agreeCount >= points.confirmationThreshold) {
    reachedThreshold = true;
    const answerRewardAmount = answerRewardForPrice(question.pointsPrice, points);
    const confirmRewardAmount = points.confirmReward;

    try {
      db.update(answers)
        .set({ status: "confirmed", confirmedAt: now })
        .where(eq(answers.id, answerId))
        .run();

      const answerAward =
        answerRewardAmount > 0
          ? applyLedgerEntry(db, {
              userId: answer.responderId,
              delta: answerRewardAmount,
              reason: "answer_reward",
              idempotencyKey: `answer_reward:${answerId}`,
              refType: "answer",
              refId: answerId,
            })
          : null;

      const confirmAward =
        confirmRewardAmount > 0
          ? applyLedgerEntry(db, {
              userId: userId,
              delta: confirmRewardAmount,
              reason: "confirm_reward",
              idempotencyKey: `confirm_reward:${answerId}:${userId}`,
              refType: "confirmation",
              refId: confirmationId,
            })
          : null;

      rewards = {
        answerReward: answerAward ? toLedgerDto(answerAward.entry) : null,
        confirmReward: confirmAward ? toLedgerDto(confirmAward.entry) : null,
        answererBalance: answerAward?.balance ?? null,
        confirmerBalance: confirmAward?.balance ?? null,
      };
    } catch (err) {
      if (err instanceof LedgerError) {
        return c.json(
          { error: err.code, message: err.message },
          err.code === "insufficient_points" ? 409 : 400,
        );
      }
      throw err;
    }
  }

  const refreshed = db
    .select()
    .from(answers)
    .where(eq(answers.id, answerId))
    .get()!;

  return c.json(
    {
      created: true,
      reachedThreshold,
      agreeCount,
      confirmation: toConfirmationDto(confirmationRow),
      answer: toAnswerDto(refreshed),
      rewards,
    },
    201,
  );
});

answersRoutes.post("/answers/:id/reports", async (c) => {
  const gate = gateVerifiedMember(c);
  if (!gate.ok) {
    return c.json(gate.body, gate.status);
  }
  const member = gate.user;
  const userId = member.id;

  const answerId = c.req.param("id");
  let body: { verdict?: string } = {};
  try {
    const raw = await c.req.text();
    if (raw.trim()) body = JSON.parse(raw);
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const verdict = (body.verdict?.trim() || "false").toLowerCase();
  if (verdict !== "false") {
    return c.json(
      { error: "invalid_verdict", message: "v1 accepts verdict=false only" },
      400,
    );
  }

  const db = getDb();
  const reporter = db.select().from(users).where(eq(users.id, userId)).get();
  if (!reporter) {
    return c.json({ error: "user_not_found", message: `user ${userId} not found` }, 404);
  }

  const answer = db.select().from(answers).where(eq(answers.id, answerId)).get();
  if (!answer) {
    return c.json({ error: "not_found", message: `answer ${answerId} not found` }, 404);
  }
  if (answer.responderId === userId) {
    return c.json(
      {
        error: "cannot_report_own_answer",
        message: "cannot mark your own Response as false",
      },
      403,
    );
  }

  const existing = db
    .select()
    .from(answerReports)
    .where(eq(answerReports.answerId, answerId))
    .all()
    .find((row) => row.reporterId === userId);
  if (existing) {
    const reportCount = db
      .select()
      .from(answerReports)
      .where(eq(answerReports.answerId, answerId))
      .all().length;
    const responder = db
      .select()
      .from(users)
      .where(eq(users.id, answer.responderId))
      .get();
    return c.json({
      created: false,
      appliedPenalty: answer.status === "rejected",
      reportCount,
      answer: toAnswerDto(answer),
      responderTrustScore: responder?.trustScore ?? null,
    });
  }

  const now = new Date().toISOString();
  db.insert(answerReports)
    .values({
      id: randomUUID(),
      answerId,
      reporterId: userId,
      verdict: "false",
      createdAt: now,
    })
    .run();

  const reports = db
    .select()
    .from(answerReports)
    .where(eq(answerReports.answerId, answerId))
    .all();
  const reportCount = reports.length;
  const rewards = getRewardConfig();
  const THRESHOLD = 1; // 與確認門檻一致；濫用風險列為下一刀
  let appliedPenalty = false;
  let responderTrustScore: number | null = null;

  if (reportCount >= THRESHOLD) {
    const responder = db
      .select()
      .from(users)
      .where(eq(users.id, answer.responderId))
      .get();
    if (responder) {
      const nextScore = Math.max(0, responder.trustScore - rewards.trustFalsePenalty);
      // Idempotent: only deduct once per answer (when first transitioning to rejected)
      if (answer.status !== "rejected") {
        db.update(users)
          .set({ trustScore: nextScore })
          .where(eq(users.id, answer.responderId))
          .run();
        db.update(answers)
          .set({ status: "rejected" })
          .where(eq(answers.id, answerId))
          .run();
        appliedPenalty = true;
        responderTrustScore = nextScore;
      } else {
        responderTrustScore = responder.trustScore;
      }
    }
  } else {
    const responder = db
      .select()
      .from(users)
      .where(eq(users.id, answer.responderId))
      .get();
    responderTrustScore = responder?.trustScore ?? null;
  }

  const refreshed = db.select().from(answers).where(eq(answers.id, answerId)).get()!;
  return c.json(
    {
      created: true,
      appliedPenalty,
      reportCount,
      threshold: THRESHOLD,
      penalty: rewards.trustFalsePenalty,
      answer: toAnswerDto(refreshed),
      responderTrustScore,
      pointsClawback: false,
    },
    201,
  );
});
