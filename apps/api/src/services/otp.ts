/**
 * Email OTP: hashed storage, short TTL, send rate limits.
 * Never log plaintext codes.
 */
import { createHash, randomInt, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { emailOtps, type Db } from "@onsite/db";
import { mailConfigured, sendOtpEmail } from "./mail.js";

const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_SENDS_PER_HOUR = 5;
const MAX_ATTEMPTS = 8;
const CODE_LEN = 6;

function pepper(): string {
  return (
    process.env.OTP_PEPPER?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    "live-otp-dev-pepper"
  );
}

export function hashOtpCode(code: string, email: string): string {
  return createHash("sha256")
    .update(`${pepper()}|${email.trim().toLowerCase()}|${code}`)
    .digest("hex");
}

function generateCode(): string {
  // cryptographically decent 6-digit; avoid leading-zero loss by string pad
  const n = randomInt(0, 1_000_000);
  return String(n).padStart(CODE_LEN, "0");
}

export type IssueOtpResult =
  | {
      ok: true;
      emailSent: boolean;
      mailConfigured: boolean;
      expiresAt: string;
      cooldownSeconds: number;
    }
  | {
      ok: false;
      error: "cooldown" | "rate_limited" | "no_email";
      message: string;
      retryAfterSeconds?: number;
    };

export async function issueEmailOtp(
  db: Db,
  input: { userId: string; email: string },
): Promise<IssueOtpResult> {
  const email = input.email.trim().toLowerCase();
  if (!email) {
    return { ok: false, error: "no_email", message: "缺少電郵" };
  }
  const now = Date.now();
  const latest = db
    .select()
    .from(emailOtps)
    .where(and(eq(emailOtps.userId, input.userId), isNull(emailOtps.consumedAt)))
    .orderBy(desc(emailOtps.createdAt))
    .get();

  if (latest) {
    const lastSent = Date.parse(latest.lastSentAt);
    const wait = RESEND_COOLDOWN_MS - (now - lastSent);
    if (Number.isFinite(lastSent) && wait > 0) {
      return {
        ok: false,
        error: "cooldown",
        message: "請稍候再重發驗證碼",
        retryAfterSeconds: Math.ceil(wait / 1000),
      };
    }
  }

  const hourAgo = new Date(now - 60 * 60 * 1000).toISOString();
  const recent = db
    .select()
    .from(emailOtps)
    .where(and(eq(emailOtps.email, email), gt(emailOtps.createdAt, hourAgo)))
    .all();
  if (recent.length >= MAX_SENDS_PER_HOUR) {
    return {
      ok: false,
      error: "rate_limited",
      message: "驗證碼發送次數過多，請稍後再試",
      retryAfterSeconds: 3600,
    };
  }

  const code = generateCode();
  const expiresAt = new Date(now + OTP_TTL_MS).toISOString();
  const createdAt = new Date(now).toISOString();
  const id = `otp_${randomBytes(12).toString("hex")}`;

  // Invalidate previous unused codes for this user
  const open = db
    .select()
    .from(emailOtps)
    .where(and(eq(emailOtps.userId, input.userId), isNull(emailOtps.consumedAt)))
    .all();
  for (const row of open) {
    db.update(emailOtps)
      .set({ consumedAt: createdAt })
      .where(eq(emailOtps.id, row.id))
      .run();
  }

  db.insert(emailOtps)
    .values({
      id,
      userId: input.userId,
      email,
      codeHash: hashOtpCode(code, email),
      expiresAt,
      createdAt,
      consumedAt: null,
      attemptCount: 0,
      lastSentAt: createdAt,
    })
    .run();

  const configured = mailConfigured();
  let emailSent = false;
  if (configured) {
    const sent = await sendOtpEmail(email, code);
    emailSent = sent.ok;
    if (!sent.ok) {
      console.error("otp mail delivery failed", { reason: sent.reason });
    }
  }

  // Dev-only fixed override for automated tests (never in production).
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.AUTH_OTP_DEBUG === "1"
  ) {
    // Intentionally no console of the code; tests use AUTH_OTP_DEBUG_CODE via verify path.
  }

  return {
    ok: true,
    emailSent,
    mailConfigured: configured,
    expiresAt,
    cooldownSeconds: Math.floor(RESEND_COOLDOWN_MS / 1000),
  };
}

/**
 * When AUTH_OTP_DEBUG=1 and non-production, accept AUTH_OTP_DEBUG_CODE as the live code
 * by rewriting the latest hash — used only by local smoke scripts.
 */
export function applyDebugOtpIfEnabled(db: Db, userId: string, email: string) {
  if (process.env.NODE_ENV === "production") return;
  if (process.env.AUTH_OTP_DEBUG !== "1") return;
  const debugCode = process.env.AUTH_OTP_DEBUG_CODE?.trim();
  if (!debugCode || !/^\d{6}$/.test(debugCode)) return;
  const latest = db
    .select()
    .from(emailOtps)
    .where(and(eq(emailOtps.userId, userId), isNull(emailOtps.consumedAt)))
    .orderBy(desc(emailOtps.createdAt))
    .get();
  if (!latest) return;
  db.update(emailOtps)
    .set({ codeHash: hashOtpCode(debugCode, email.trim().toLowerCase()) })
    .where(eq(emailOtps.id, latest.id))
    .run();
}

export type VerifyOtpResult =
  | { ok: true }
  | {
      ok: false;
      error: "invalid_code" | "expired" | "too_many_attempts" | "not_found";
      message: string;
    };

export function verifyEmailOtp(
  db: Db,
  input: { userId: string; email: string; code: string },
): VerifyOtpResult {
  const email = input.email.trim().toLowerCase();
  const code = input.code.trim();
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: "invalid_code", message: "驗證碼格式不正確" };
  }
  const latest = db
    .select()
    .from(emailOtps)
    .where(and(eq(emailOtps.userId, input.userId), isNull(emailOtps.consumedAt)))
    .orderBy(desc(emailOtps.createdAt))
    .get();
  if (!latest) {
    return { ok: false, error: "not_found", message: "請先取得驗證碼" };
  }
  if (latest.attemptCount >= MAX_ATTEMPTS) {
    return {
      ok: false,
      error: "too_many_attempts",
      message: "嘗試驗證次數過多，請重發驗證碼",
    };
  }
  if (Date.parse(latest.expiresAt) <= Date.now()) {
    return { ok: false, error: "expired", message: "驗證碼已過期，請重發" };
  }

  const expected = latest.codeHash;
  const actual = hashOtpCode(code, email);
  const match =
    expected.length === actual.length &&
    // timing-safe-ish compare via hash equality (same length hex)
    expected === actual;

  db.update(emailOtps)
    .set({ attemptCount: latest.attemptCount + 1 })
    .where(eq(emailOtps.id, latest.id))
    .run();

  if (!match) {
    return { ok: false, error: "invalid_code", message: "驗證碼不正確" };
  }

  db.update(emailOtps)
    .set({ consumedAt: new Date().toISOString() })
    .where(eq(emailOtps.id, latest.id))
    .run();
  return { ok: true };
}
