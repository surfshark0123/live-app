import { Hono } from "hono";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { users } from "@onsite/db";
import { getRewardConfig } from "@onsite/config";
import { getCookie } from "hono/cookie";
import type { Context } from "hono";
import { getDb } from "../lib/db.js";
import {
  SESSION_COOKIE,
  clearSessionCookie,
  createSession,
  destroySessionByToken,
  ensureWelcomePoints,
  findOrCreateOAuthUser,
  hashPassword,
  isEmailValid,
  isPasswordValid,
  listLinkedProviders,
  normalizeEmail,
  providerStatus,
  requireMember,
  resolveUser,
  setSessionCookie,
  toProfileDto,
  tryLinkAnonymous,
  unauthorizedMember,
  upsertPasswordIdentity,
  verifyPassword,
} from "../services/auth.js";
import {
  applyDebugOtpIfEnabled,
  issueEmailOtp,
  verifyEmailOtp,
} from "../services/otp.js";
import { mailConfigured } from "../services/mail.js";
import {
  buildOAuthStart,
  exchangeAppleCode,
  exchangeFacebookCode,
  exchangeGoogleCode,
  parseOAuthState,
  type OAuthProfile,
} from "../services/oauth.js";

export const authRoutes = new Hono();

function safeReturnTo(raw: string | undefined): string {
  if (!raw) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

async function finishOAuth(
  c: Context,
  provider: "google" | "apple" | "facebook",
  profile: OAuthProfile,
  stateRaw: string | undefined,
) {
  const state = parseOAuthState(stateRaw);
  const db = getDb();
  const { user } = findOrCreateOAuthUser(db, {
    provider,
    providerUserId: profile.providerUserId,
    email: profile.email,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    emailVerified: profile.emailVerified,
    linkUserId: state.linkUserId,
  });
  const session = createSession(db, user.id, c.req.header("user-agent"));
  setSessionCookie(c, session.rawToken);
  const returnTo = safeReturnTo(state.returnTo);
  return c.redirect(returnTo, 302);
}

authRoutes.get("/auth/providers", (c) => c.json({ providers: providerStatus() }));

authRoutes.get("/auth/me", (c) => {
  const user = resolveUser(c);
  if (!user) {
    return c.json(unauthorizedMember(), 401);
  }
  const linked = listLinkedProviders(getDb(), user.id);
  return c.json({ user: toProfileDto(user, linked) });
});

authRoutes.patch("/auth/me", async (c) => {
  const user = requireMember(c);
  if (!user) return c.json(unauthorizedMember(), 401);
  let body: { displayName?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const displayName = (body.displayName ?? "").trim();
  if (displayName.length < 1 || displayName.length > 24) {
    return c.json(
      {
        error: "invalid_display_name",
        message: "displayName must be 1–24 characters",
      },
      400,
    );
  }
  const db = getDb();
  db.update(users)
    .set({ displayName })
    .where(eq(users.id, user.id))
    .run();
  const refreshed = db.select().from(users).where(eq(users.id, user.id)).get()!;
  return c.json({
    user: toProfileDto(refreshed, listLinkedProviders(db, refreshed.id)),
  });
});

authRoutes.post("/auth/register", async (c) => {
  let body: {
    email?: string;
    password?: string;
    displayName?: string;
    linkUserId?: string;
  } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const email = normalizeEmail(body.email ?? "");
  const password = body.password ?? "";
  const displayName =
    (body.displayName ?? "").trim() || email.split("@")[0].slice(0, 24);
  if (!isEmailValid(email)) {
    return c.json({ error: "invalid_email", message: "電郵格式不正確" }, 400);
  }
  if (!isPasswordValid(password)) {
    return c.json(
      { error: "invalid_password", message: "密碼須為 8 至 128 個字元" },
      400,
    );
  }
  if (displayName.length < 1 || displayName.length > 24) {
    return c.json(
      { error: "invalid_display_name", message: "顯示名稱須為 1 至 24 個字" },
      400,
    );
  }

  const db = getDb();
  const existing = db.select().from(users).where(eq(users.email, email)).get();
  if (existing) {
    return c.json(
      { error: "email_taken", message: "此電郵已註冊，請改為登入" },
      409,
    );
  }

  const passwordHash = await hashPassword(password);
  const rewards = getRewardConfig();
  const now = new Date().toISOString();
  const anon = tryLinkAnonymous(db, body.linkUserId);
  let userId: string;
  let created = true;

  if (anon) {
    userId = anon.id;
    created = false;
    db.update(users)
      .set({
        accountKind: "member",
        email,
        passwordHash,
        displayName: anon.displayName?.trim() ? anon.displayName : displayName,
        emailVerified: false,
      })
      .where(eq(users.id, anon.id))
      .run();
  } else {
    userId = `user_${randomBytes(16).toString("hex")}`;
    db.insert(users)
      .values({
        id: userId,
        displayName,
        pointsBalance: 0,
        trustScore: rewards.trustDefault,
        accountKind: "member",
        email,
        passwordHash,
        avatarUrl: null,
        emailVerified: false,
        createdAt: now,
      })
      .run();
  }

  upsertPasswordIdentity(db, userId, email);
  ensureWelcomePoints(db, userId);
  const session = createSession(db, userId, c.req.header("user-agent"));
  setSessionCookie(c, session.rawToken);

  const otp = await issueEmailOtp(db, { userId, email });
  applyDebugOtpIfEnabled(db, userId, email);

  const row = db.select().from(users).where(eq(users.id, userId)).get()!;
  return c.json(
    {
      created,
      linkedAnonymous: Boolean(anon),
      requiresEmailVerification: true,
      emailVerification: {
        emailSent: otp.ok ? otp.emailSent : false,
        mailConfigured: mailConfigured(),
        expiresAt: otp.ok ? otp.expiresAt : null,
        message: otp.ok
          ? otp.emailSent
            ? "驗證碼已寄出，請查收電郵並輸入驗證碼"
            : mailConfigured()
              ? "驗證碼寄送失敗，請稍後重試"
              : "電郵寄送尚未設定，請聯絡管理員完成信箱設定後再重發"
          : otp.message,
      },
      user: toProfileDto(row, listLinkedProviders(db, userId)),
    },
    created ? 201 : 200,
  );
});

authRoutes.post("/auth/login", async (c) => {
  let body: { email?: string; password?: string; linkUserId?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const email = normalizeEmail(body.email ?? "");
  const password = body.password ?? "";
  if (!isEmailValid(email) || !password) {
    return c.json(
      { error: "invalid_credentials", message: "電郵或密碼不正確" },
      400,
    );
  }
  const db = getDb();
  const row = db.select().from(users).where(eq(users.email, email)).get();
  if (!row?.passwordHash) {
    return c.json(
      { error: "invalid_credentials", message: "電郵或密碼不正確" },
      401,
    );
  }
  const ok = await verifyPassword(password, row.passwordHash);
  if (!ok) {
    return c.json(
      { error: "invalid_credentials", message: "電郵或密碼不正確" },
      401,
    );
  }
  if (row.accountKind !== "member") {
    db.update(users)
      .set({ accountKind: "member" })
      .where(eq(users.id, row.id))
      .run();
  }

  const session = createSession(db, row.id, c.req.header("user-agent"));
  setSessionCookie(c, session.rawToken);
  const refreshed = db.select().from(users).where(eq(users.id, row.id)).get()!;
  const needsVerify = !refreshed.emailVerified;
  return c.json({
    requiresEmailVerification: needsVerify,
    user: toProfileDto(refreshed, listLinkedProviders(db, refreshed.id)),
  });
});

authRoutes.post("/auth/verify-email", async (c) => {
  const user = requireMember(c);
  if (!user) return c.json(unauthorizedMember(), 401);
  let body: { code?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  if (user.emailVerified) {
    const linked = listLinkedProviders(getDb(), user.id);
    return c.json({ alreadyVerified: true, user: toProfileDto(user, linked) });
  }
  if (!user.email) {
    return c.json(
      { error: "no_email", message: "此帳戶沒有電郵，無法驗證" },
      400,
    );
  }
  const db = getDb();
  const result = verifyEmailOtp(db, {
    userId: user.id,
    email: user.email,
    code: String(body.code ?? ""),
  });
  if (!result.ok) {
    return c.json({ error: result.error, message: result.message }, 400);
  }
  db.update(users)
    .set({ emailVerified: true })
    .where(eq(users.id, user.id))
    .run();
  const refreshed = db.select().from(users).where(eq(users.id, user.id)).get()!;
  return c.json({
    verified: true,
    user: toProfileDto(refreshed, listLinkedProviders(db, refreshed.id)),
  });
});

authRoutes.post("/auth/resend-otp", async (c) => {
  const user = requireMember(c);
  if (!user) return c.json(unauthorizedMember(), 401);
  if (user.emailVerified) {
    return c.json({ alreadyVerified: true });
  }
  if (!user.email) {
    return c.json(
      { error: "no_email", message: "此帳戶沒有電郵，無法寄送驗證碼" },
      400,
    );
  }
  const db = getDb();
  const otp = await issueEmailOtp(db, { userId: user.id, email: user.email });
  applyDebugOtpIfEnabled(db, user.id, user.email);
  if (!otp.ok) {
    return c.json(
      {
        error: otp.error,
        message: otp.message,
        retryAfterSeconds: otp.retryAfterSeconds,
      },
      otp.error === "cooldown" ? 429 : 400,
    );
  }
  return c.json({
    emailSent: otp.emailSent,
    mailConfigured: otp.mailConfigured,
    expiresAt: otp.expiresAt,
    cooldownSeconds: otp.cooldownSeconds,
    message: otp.emailSent
      ? "驗證碼已重新寄出"
      : otp.mailConfigured
        ? "驗證碼寄送失敗，請稍後再試"
        : "電郵寄送尚未設定（需 RESEND_API_KEY）",
  });
});

authRoutes.post("/auth/logout", (c) => {
  const db = getDb();
  const raw = getCookie(c, SESSION_COOKIE);
  destroySessionByToken(db, raw);
  clearSessionCookie(c);
  return c.json({ ok: true });
});

authRoutes.get("/auth/oauth/:provider/start", (c) => {
  const provider = c.req.param("provider");
  if (provider !== "google" && provider !== "apple" && provider !== "facebook") {
    return c.json({ error: "unknown_provider" }, 404);
  }
  const returnTo = safeReturnTo(c.req.query("returnTo") ?? "/");
  const linkUserId = c.req.query("linkUserId") ?? "";
  const start = buildOAuthStart(provider, returnTo, linkUserId);
  if ("error" in start) {
    return c.json(
      {
        error: "oauth_not_configured",
        message: `${provider} 登入尚未設定。請見 OWNER-AUTH.md。`,
        provider,
      },
      501,
    );
  }
  return c.redirect(start.url, 302);
});

authRoutes.get("/auth/oauth/:provider/callback", async (c) => {
  const provider = c.req.param("provider");
  if (provider !== "google" && provider !== "facebook" && provider !== "apple") {
    return c.json({ error: "unknown_provider" }, 404);
  }
  const err = c.req.query("error");
  if (err) return c.redirect(`/login?error=oauth_${err}`, 302);
  const code = c.req.query("code");
  const state = c.req.query("state") ?? undefined;
  if (!code) return c.redirect("/login?error=oauth_missing_code", 302);
  if (provider === "apple") {
    // Apple normally POSTs; if we got a GET with code, try anyway.
  }
  try {
    let profile: OAuthProfile;
    if (provider === "google") profile = await exchangeGoogleCode(code);
    else if (provider === "facebook") profile = await exchangeFacebookCode(code);
    else profile = await exchangeAppleCode(code, c.req.query("id_token"), null);
    return await finishOAuth(c, provider, profile, state);
  } catch (e) {
    console.error("oauth callback failed", provider, e);
    return c.redirect(`/login?error=oauth_failed`, 302);
  }
});

authRoutes.post("/auth/oauth/apple/callback", async (c) => {
  let code = "";
  let state: string | undefined;
  let idToken: string | undefined;
  let userJson: string | undefined;
  try {
    const body = await c.req.parseBody();
    code = String(body.code ?? "");
    state = body.state ? String(body.state) : undefined;
    idToken = body.id_token ? String(body.id_token) : undefined;
    userJson = body.user ? String(body.user) : undefined;
    if (body.error) {
      return c.redirect(`/login?error=oauth_${String(body.error)}`, 302);
    }
  } catch {
    return c.redirect("/login?error=oauth_bad_body", 302);
  }
  if (!code) return c.redirect("/login?error=oauth_missing_code", 302);
  try {
    const profile = await exchangeAppleCode(code, idToken, userJson);
    return await finishOAuth(c, "apple", profile, state);
  } catch (e) {
    console.error("apple oauth failed", e);
    return c.redirect("/login?error=oauth_failed", 302);
  }
});


authRoutes.post("/auth/oauth/:provider/callback", async (c) => {
  const provider = c.req.param("provider");
  if (provider !== "apple") {
    return c.json({ error: "method_not_allowed" }, 405);
  }
  let code = "";
  let state: string | undefined;
  let idToken: string | undefined;
  let userJson: string | undefined;
  try {
    const body = await c.req.parseBody();
    code = String(body.code ?? "");
    state = body.state ? String(body.state) : undefined;
    idToken = body.id_token ? String(body.id_token) : undefined;
    userJson = body.user ? String(body.user) : undefined;
    if (body.error) {
      return c.redirect(`/login?error=oauth_${String(body.error)}`, 302);
    }
  } catch {
    return c.redirect("/login?error=oauth_bad_body", 302);
  }
  if (!code) return c.redirect("/login?error=oauth_missing_code", 302);
  try {
    const profile = await exchangeAppleCode(code, idToken, userJson);
    return await finishOAuth(c, "apple", profile, state);
  } catch (e) {
    console.error("apple oauth failed", e);
    return c.redirect("/login?error=oauth_failed", 302);
  }
});
