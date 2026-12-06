/**
 * Member auth: email/password + OAuth stubs/callbacks + httpOnly sessions.
 * Production gated APIs require a member session (cookie).
 * Smoke/dev may set AUTH_ALLOW_X_USER_ID=1 to accept X-User-Id for existing members.
 */
import {
  createHash,
  randomBytes,
  scrypt as scryptCb,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { and, eq } from "drizzle-orm";
import { authIdentities, sessions, users, type Db } from "@onsite/db";
import { canAnswerWithTrust, getRewardConfig } from "@onsite/config";
import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { getDb } from "../lib/db.js";
import { applyLedgerEntry } from "./ledger.js";

const scrypt = promisify(scryptCb);

export const SESSION_COOKIE = "live_sid";
const SESSION_DAYS = 30;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type AuthProvider = "password" | "google" | "apple" | "facebook";

export type UserRow = typeof users.$inferSelect;

export type ProfileDto = {
  id: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  pointsBalance: number;
  trustScore: number;
  canAnswer: boolean;
  accountKind: string;
  emailVerified: boolean;
  linkedProviders: AuthProvider[];
  createdAt: string;
};

export function isEmailValid(email: string): boolean {
  return EMAIL_RE.test(email) && email.length <= 254;
}

export function isPasswordValid(password: string): boolean {
  return password.length >= MIN_PASSWORD && password.length <= MAX_PASSWORD;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  const expected = Buffer.from(hashHex, "hex");
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(expected, derived);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function sessionExpiryIso(from = new Date()): string {
  return new Date(from.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function publicOrigin(): string {
  return (
    process.env.PUBLIC_WEB_ORIGIN?.trim() ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}

export function oauthConfigured(provider: "google" | "apple" | "facebook"): boolean {
  if (provider === "google") {
    return Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() &&
        process.env.GOOGLE_CLIENT_SECRET?.trim(),
    );
  }
  if (provider === "facebook") {
    return Boolean(
      process.env.FACEBOOK_APP_ID?.trim() &&
        process.env.FACEBOOK_APP_SECRET?.trim(),
    );
  }
  // Apple: Services ID + team + key + private key PEM
  return Boolean(
    process.env.APPLE_CLIENT_ID?.trim() &&
      process.env.APPLE_TEAM_ID?.trim() &&
      process.env.APPLE_KEY_ID?.trim() &&
      process.env.APPLE_PRIVATE_KEY?.trim(),
  );
}

export function providerStatus() {
  return {
    password: true,
    google: oauthConfigured("google"),
    apple: oauthConfigured("apple"),
    facebook: oauthConfigured("facebook"),
  };
}

export function toProfileDto(
  row: UserRow,
  linked: AuthProvider[],
): ProfileDto {
  const min = getRewardConfig().trustAnswerMinScore;
  return {
    id: row.id,
    displayName: row.displayName,
    email: row.email,
    avatarUrl: row.avatarUrl,
    pointsBalance: row.pointsBalance,
    trustScore: row.trustScore,
    canAnswer: canAnswerWithTrust(row.trustScore, min),
    accountKind: row.accountKind,
    emailVerified: Boolean(row.emailVerified),
    linkedProviders: linked,
    createdAt: row.createdAt,
  };
}

export function listLinkedProviders(db: Db, userId: string): AuthProvider[] {
  const rows = db
    .select()
    .from(authIdentities)
    .where(eq(authIdentities.userId, userId))
    .all();
  const set = new Set<AuthProvider>();
  for (const r of rows) set.add(r.provider as AuthProvider);
  const user = db.select().from(users).where(eq(users.id, userId)).get();
  if (user?.passwordHash) set.add("password");
  return [...set];
}

export function setSessionCookie(c: Context, rawToken: string) {
  const secure =
    process.env.NODE_ENV === "production" ||
    publicOrigin().startsWith("https://");
  setCookie(c, SESSION_COOKIE, rawToken, {
    httpOnly: true,
    secure,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export function clearSessionCookie(c: Context) {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

export function createSession(
  db: Db,
  userId: string,
  userAgent?: string | null,
): { rawToken: string; expiresAt: string } {
  const rawToken = randomBytes(32).toString("base64url");
  const now = new Date().toISOString();
  const expiresAt = sessionExpiryIso();
  db.insert(sessions)
    .values({
      id: `sess_${randomBytes(12).toString("hex")}`,
      userId,
      tokenHash: hashToken(rawToken),
      expiresAt,
      createdAt: now,
      userAgent: userAgent ?? null,
    })
    .run();
  return { rawToken, expiresAt };
}

export function destroySessionByToken(db: Db, rawToken: string | undefined) {
  if (!rawToken) return;
  db.delete(sessions).where(eq(sessions.tokenHash, hashToken(rawToken))).run();
}

export function userFromSessionToken(
  db: Db,
  rawToken: string | undefined,
): UserRow | null {
  if (!rawToken) return null;
  const row = db
    .select()
    .from(sessions)
    .where(eq(sessions.tokenHash, hashToken(rawToken)))
    .get();
  if (!row) return null;
  if (Date.parse(row.expiresAt) <= Date.now()) {
    db.delete(sessions).where(eq(sessions.id, row.id)).run();
    return null;
  }
  return db.select().from(users).where(eq(users.id, row.userId)).get() ?? null;
}

export function allowDevHeaderAuth(): boolean {
  return (
    process.env.AUTH_ALLOW_X_USER_ID === "1" ||
    process.env.NODE_ENV !== "production"
  );
}

/**
 * Resolve the acting user.
 * 1) Session cookie (preferred)
 * 2) Dev/smoke: X-User-Id for an existing member when AUTH_ALLOW_X_USER_ID or non-production
 */
export function resolveUser(c: Context): UserRow | null {
  const db = getDb();
  const cookie = getCookie(c, SESSION_COOKIE);
  const fromSession = userFromSessionToken(db, cookie);
  if (fromSession) return fromSession;

  if (!allowDevHeaderAuth()) return null;
  const headerId = c.req.header("x-user-id")?.trim();
  if (!headerId) return null;
  const row = db.select().from(users).where(eq(users.id, headerId)).get();
  if (!row) return null;
  if (row.accountKind !== "member") return null;
  return row;
}

/** Member required — gated product actions. */
export function requireMember(c: Context): UserRow | null {
  const user = resolveUser(c);
  if (!user || user.accountKind !== "member") return null;
  return user;
}

export function unauthorizedMember() {
  return {
    error: "unauthorized",
    message: "請先註冊或登入會員",
  } as const;
}

export function unauthorizedUnverified() {
  return {
    error: "email_unverified",
    message: "請先完成電郵驗證碼確認，才能使用會員功能",
  } as const;
}

/** Member session that has completed email verification (or OAuth). */
export function requireVerifiedMember(c: Context): UserRow | null {
  const user = requireMember(c);
  if (!user) return null;
  if (!user.emailVerified) return null;
  return user;
}

export type VerifiedGate =
  | { ok: true; user: UserRow }
  | {
      ok: false;
      status: 401 | 403;
      body:
        | ReturnType<typeof unauthorizedMember>
        | ReturnType<typeof unauthorizedUnverified>;
    };

/** Prefer this for gated product APIs so unverified members get 403, not 401. */
export function gateVerifiedMember(c: Context): VerifiedGate {
  const user = resolveUser(c);
  if (!user || user.accountKind !== "member") {
    return { ok: false, status: 401, body: unauthorizedMember() };
  }
  if (!user.emailVerified) {
    return { ok: false, status: 403, body: unauthorizedUnverified() };
  }
  return { ok: true, user };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Upgrade anonymous device identity in place (keeps asker/responder/confirmer ids),
 * or return null if link target is missing / already a different member.
 */
export function tryLinkAnonymous(
  db: Db,
  linkUserId: string | undefined | null,
): UserRow | null {
  const id = linkUserId?.trim();
  if (!id) return null;
  const row = db.select().from(users).where(eq(users.id, id)).get();
  if (!row) return null;
  if (row.accountKind === "member" && (row.email || row.passwordHash)) {
    // Already a credentialed member — do not hijack.
    return null;
  }
  return row;
}

export function ensureWelcomePoints(db: Db, userId: string) {
  const rewards = getRewardConfig();
  if (rewards.welcomePoints <= 0) return;
  try {
    applyLedgerEntry(db, {
      userId,
      delta: rewards.welcomePoints,
      reason: "welcome",
      idempotencyKey: `welcome:${userId}`,
      refType: "user",
      refId: userId,
    });
  } catch {
    // idempotent / already granted
  }
}

export function upsertPasswordIdentity(db: Db, userId: string, email: string) {
  const existing = db
    .select()
    .from(authIdentities)
    .where(
      and(
        eq(authIdentities.userId, userId),
        eq(authIdentities.provider, "password"),
      ),
    )
    .get();
  if (existing) return;
  db.insert(authIdentities)
    .values({
      id: `id_pw_${randomBytes(10).toString("hex")}`,
      userId,
      provider: "password",
      providerUserId: email,
      createdAt: new Date().toISOString(),
    })
    .run();
}

export function findOrCreateOAuthUser(
  db: Db,
  input: {
    provider: "google" | "apple" | "facebook";
    providerUserId: string;
    email: string | null;
    displayName: string;
    avatarUrl: string | null;
    emailVerified: boolean;
    linkUserId?: string | null;
  },
): { user: UserRow; created: boolean } {
  const linked = db
    .select()
    .from(authIdentities)
    .where(
      and(
        eq(authIdentities.provider, input.provider),
        eq(authIdentities.providerUserId, input.providerUserId),
      ),
    )
    .get();
  if (linked) {
    const user = db.select().from(users).where(eq(users.id, linked.userId)).get();
    if (!user) throw new Error("oauth_identity_orphan");
    return { user, created: false };
  }

  if (input.email) {
    const byEmail = db
      .select()
      .from(users)
      .where(eq(users.email, normalizeEmail(input.email)))
      .get();
    if (byEmail) {
      db.insert(authIdentities)
        .values({
          id: `id_${input.provider}_${randomBytes(8).toString("hex")}`,
          userId: byEmail.id,
          provider: input.provider,
          providerUserId: input.providerUserId,
          createdAt: new Date().toISOString(),
        })
        .run();
      db.update(users)
        .set({
          accountKind: "member",
          emailVerified: true,
        })
        .where(eq(users.id, byEmail.id))
        .run();
      const refreshed =
        db.select().from(users).where(eq(users.id, byEmail.id)).get()!;
      return { user: refreshed, created: false };
    }
  }

  const anon = tryLinkAnonymous(db, input.linkUserId);
  const now = new Date().toISOString();
  const rewards = getRewardConfig();
  if (anon) {
    db.update(users)
      .set({
        accountKind: "member",
        email: input.email ? normalizeEmail(input.email) : anon.email,
        avatarUrl: input.avatarUrl ?? anon.avatarUrl,
        emailVerified: true,
        displayName: anon.displayName || input.displayName,
      })
      .where(eq(users.id, anon.id))
      .run();
    db.insert(authIdentities)
      .values({
        id: `id_${input.provider}_${randomBytes(8).toString("hex")}`,
        userId: anon.id,
        provider: input.provider,
        providerUserId: input.providerUserId,
        createdAt: now,
      })
      .run();
    ensureWelcomePoints(db, anon.id);
    const user = db.select().from(users).where(eq(users.id, anon.id)).get()!;
    return { user, created: false };
  }

  const id = `user_${randomBytes(16).toString("hex")}`;
  db.insert(users)
    .values({
      id,
      displayName: input.displayName.slice(0, 24) || "會員",
      pointsBalance: 0,
      trustScore: rewards.trustDefault,
      accountKind: "member",
      email: input.email ? normalizeEmail(input.email) : null,
      passwordHash: null,
      avatarUrl: input.avatarUrl,
      emailVerified: true,
      createdAt: now,
    })
    .run();
  db.insert(authIdentities)
    .values({
      id: `id_${input.provider}_${randomBytes(8).toString("hex")}`,
      userId: id,
      provider: input.provider,
      providerUserId: input.providerUserId,
      createdAt: now,
    })
    .run();
  ensureWelcomePoints(db, id);
  const user = db.select().from(users).where(eq(users.id, id)).get()!;
  return { user, created: true };
}
