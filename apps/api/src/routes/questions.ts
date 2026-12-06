import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { count, desc, eq } from "drizzle-orm";
import {
  getPointsConfig,
  getQuestionTtlMs,
  priceForUrgency,
} from "@onsite/config";
import { answers, questions, users } from "@onsite/db";
import type {
  AnswerDto,
  AnswerStatus,
  CaptureClient,
  CrowdLevel,
  QuestionDto,
  QuestionStatus,
  Topic,
  Urgency,
  Venue,
} from "@onsite/shared";
import { getDb } from "../lib/db.js";
import {
  LedgerError,
  applyLedgerEntry,
} from "../services/ledger.js";
import {
  gateVerifiedMember,
} from "../services/auth.js";

const URGENCIES = new Set<Urgency>(["low", "normal", "high", "critical"]);
const MAX_VENUE_LEN = 80;
const MAX_TOPIC_LEN = 200;

function msRemainingFor(expiresAt: string | null, nowMs = Date.now()): number {
  if (!expiresAt) return 0;
  const t = Date.parse(expiresAt);
  if (Number.isNaN(t)) return 0;
  return Math.max(0, t - nowMs);
}

function toQuestionDto(
  row: typeof questions.$inferSelect,
  nowMs = Date.now(),
): QuestionDto {
  return {
    id: row.id,
    askerId: row.askerId,
    venue: row.venue as Venue,
    topic: row.topic as Topic,
    urgency: row.urgency as Urgency,
    pointsPrice: row.pointsPrice,
    status: row.status as QuestionStatus,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    msRemaining: msRemainingFor(row.expiresAt, nowMs),
  };
}

function toAnswerDto(row: typeof answers.$inferSelect): AnswerDto {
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
  };
}

/**
 * Lazy-expire: if status is open and now > expiresAt, persist status=expired.
 * S10: unanswered expire → full question_expire_refund (idempotent).
 * Returns the (possibly updated) row.
 */
export function ensureQuestionNotStale(
  row: typeof questions.$inferSelect,
  nowMs = Date.now(),
): typeof questions.$inferSelect {
  if (
    row.status === "open" &&
    row.expiresAt &&
    !Number.isNaN(Date.parse(row.expiresAt)) &&
    nowMs > Date.parse(row.expiresAt)
  ) {
    const db = getDb();
    db.update(questions)
      .set({ status: "expired" })
      .where(eq(questions.id, row.id))
      .run();

    const answerCountRow = db
      .select({ n: count() })
      .from(answers)
      .where(eq(answers.questionId, row.id))
      .get();
    const answerCount = Number(answerCountRow?.n ?? 0);
    if (answerCount === 0 && row.pointsPrice > 0) {
      try {
        applyLedgerEntry(db, {
          userId: row.askerId,
          delta: row.pointsPrice,
          reason: "question_expire_refund",
          idempotencyKey: `question_expire_refund:${row.id}`,
          refType: "question",
          refId: row.id,
        });
      } catch (err) {
        // Do not block expire persistence if refund ledger fails (rare).
        console.error(
          "question_expire_refund failed",
          row.id,
          err instanceof Error ? err.message : err,
        );
      }
    }

    return { ...row, status: "expired" };
  }
  return row;
}

/** Effective status without requiring a write (for answer guards). */
export function effectiveQuestionStatus(
  row: typeof questions.$inferSelect,
  nowMs = Date.now(),
): QuestionStatus {
  if (
    row.status === "open" &&
    row.expiresAt &&
    !Number.isNaN(Date.parse(row.expiresAt)) &&
    nowMs > Date.parse(row.expiresAt)
  ) {
    return "expired";
  }
  return row.status as QuestionStatus;
}

/**
 * S3: Questions API + urgency pricing stub; create debits ask_question via ledger.
 * S9: default expiresAt = createdAt + QUESTION_TTL; lazy expire on read/list.
 * S10: unanswered expire refunds ask points (question_expire_refund).
 * POST /questions · GET /questions · GET /questions/:id · GET /questions/:id/answers
 */
export const questionsRoutes = new Hono();

questionsRoutes.post("/questions", async (c) => {
  const gate = gateVerifiedMember(c);
  if (!gate.ok) {
    return c.json(gate.body, gate.status);
  }
  const member = gate.user;
  const userId = member.id;

  let body: {
    venue?: string;
    topic?: string;
    urgency?: string;
    expiresAt?: string | null;
    idempotencyKey?: string;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const venue = (body.venue?.trim() || "hk_disneyland") as Venue;
  const topic = (body.topic?.trim() || "crowd_level") as Topic;
  const urgency = body.urgency?.trim() as Urgency | undefined;

  if (!urgency || !URGENCIES.has(urgency)) {
    return c.json(
      {
        error: "invalid_urgency",
        message: `urgency must be one of: ${[...URGENCIES].join(", ")}`,
      },
      400,
    );
  }
  if (!venue || venue.length > MAX_VENUE_LEN) {
    return c.json(
      {
        error: "invalid_venue",
        message: `venue (地點) is required and must be at most ${MAX_VENUE_LEN} characters`,
      },
      400,
    );
  }
  if (!topic || topic.length > MAX_TOPIC_LEN) {
    return c.json(
      {
        error: "invalid_topic",
        message: `topic (Request 內容) is required and must be at most ${MAX_TOPIC_LEN} characters`,
      },
      400,
    );
  }

  const db = getDb();
  const asker = db.select().from(users).where(eq(users.id, userId)).get();
  if (!asker) {
    return c.json(
      { error: "user_not_found", message: `user ${userId} not found` },
      404,
    );
  }

  const config = getPointsConfig();
  const pointsPrice = priceForUrgency(urgency, config);
  const questionId = randomUUID();
  const now = new Date();
  const nowIso = now.toISOString();
  const ttlMs = getQuestionTtlMs();
  const defaultExpires = new Date(now.getTime() + ttlMs).toISOString();
  const expiresAt =
    body.expiresAt === undefined ? defaultExpires : body.expiresAt;
  const idempotencyKey =
    body.idempotencyKey?.trim() || `ask_question:${questionId}`;

  try {
    const ledger = applyLedgerEntry(db, {
      userId,
      delta: -pointsPrice,
      reason: "ask_question",
      idempotencyKey,
      refType: "question",
      refId: questionId,
    });

    if (!ledger.created) {
      const refId = ledger.entry.refId;
      if (refId) {
        const existing = db
          .select()
          .from(questions)
          .where(eq(questions.id, refId))
          .get();
        if (existing) {
          const fresh = ensureQuestionNotStale(existing);
          return c.json(
            {
              created: false,
              balance: ledger.balance,
              question: toQuestionDto(fresh),
            },
            200,
          );
        }
      }
      return c.json(
        {
          error: "idempotency_conflict",
          message:
            "idempotency_key already used but question row missing; use a new key",
        },
        409,
      );
    }

    const row = {
      id: questionId,
      askerId: userId,
      venue,
      topic,
      urgency,
      pointsPrice,
      status: "open" as const,
      createdAt: nowIso,
      expiresAt,
    };
    db.insert(questions).values(row).run();

    return c.json(
      {
        created: true,
        balance: ledger.balance,
        question: toQuestionDto(row),
      },
      201,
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

questionsRoutes.get("/questions", (c) => {
  const statusFilter = (c.req.query("status") ?? "open").trim();
  const db = getDb();
  const nowMs = Date.now();
  const allRows = db
    .select()
    .from(questions)
    .orderBy(desc(questions.createdAt))
    .all();

  const refreshed = allRows.map((row) => ensureQuestionNotStale(row, nowMs));
  const filtered =
    statusFilter === "all"
      ? refreshed
      : refreshed.filter((row) => row.status === statusFilter);

  return c.json({
    questions: filtered.map((row) => toQuestionDto(row, nowMs)),
    ttlMs: getQuestionTtlMs(),
  });
});

questionsRoutes.get("/questions/:id/answers", (c) => {
  {
    const gate = gateVerifiedMember(c);
    if (!gate.ok) {
      return c.json(gate.body, gate.status);
    }
  }
  const id = c.req.param("id");
  const db = getDb();
  const row = db.select().from(questions).where(eq(questions.id, id)).get();
  if (!row) {
    return c.json(
      { error: "not_found", message: `question ${id} not found` },
      404,
    );
  }
  const answerRows = db
    .select()
    .from(answers)
    .where(eq(answers.questionId, id))
    .orderBy(desc(answers.createdAt))
    .all();
  return c.json({
    questionId: id,
    answers: answerRows.map(toAnswerDto),
  });
});

questionsRoutes.get("/questions/:id", (c) => {
  {
    const gate = gateVerifiedMember(c);
    if (!gate.ok) {
      return c.json(gate.body, gate.status);
    }
  }
  const id = c.req.param("id");
  const nowMs = Date.now();
  const row = getDb()
    .select()
    .from(questions)
    .where(eq(questions.id, id))
    .get();
  if (!row) {
    return c.json(
      { error: "not_found", message: `question ${id} not found` },
      404,
    );
  }
  const fresh = ensureQuestionNotStale(row, nowMs);
  const answerRows = getDb()
    .select()
    .from(answers)
    .where(eq(answers.questionId, id))
    .orderBy(desc(answers.createdAt))
    .all();
  return c.json({
    question: toQuestionDto(fresh, nowMs),
    answers: answerRows.map(toAnswerDto),
  });
});
