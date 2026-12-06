/**
 * Local OTP register → gate → verify smoke.
 * Run: AUTH_OTP_DEBUG=1 AUTH_OTP_DEBUG_CODE=123456 DATABASE_URL=file:./tmp-otp-smoke.db tsx src/scripts/otp-auth-smoke.ts
 */
import fs from "node:fs";
import { app } from "../app.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function jsonOf<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

async function main() {
  process.env.AUTH_OTP_DEBUG = "1";
  process.env.AUTH_OTP_DEBUG_CODE = "123456";
  process.env.AUTH_ALLOW_X_USER_ID = "1";
  // keep NODE_ENV as provided by runner

  const email = `otp_smoke_${Date.now()}@example.com`;
  const password = "password123";

  const reg = await app.request("/v1/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, displayName: "OTP測" }),
  });
  const regBody = await jsonOf<{
    requiresEmailVerification?: boolean;
    user: { id: string; emailVerified: boolean; pointsBalance: number };
    emailVerification?: { mailConfigured?: boolean };
  }>(reg);
  assert(reg.status === 201 || reg.status === 200, `register ${reg.status}`);
  assert(regBody.requiresEmailVerification === true, "needs verification flag");
  assert(regBody.user.emailVerified === false, "not verified yet");
  assert(regBody.user.pointsBalance === 40, `welcome want 40 got ${regBody.user.pointsBalance}`);
  const cookie = reg.headers.get("set-cookie") ?? "";
  assert(cookie.includes("live_sid="), "session cookie");

  const ask = await app.request("/v1/questions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie.split(";")[0]!,
    },
    body: JSON.stringify({
      venue: "香港機場",
      topic: "入境排隊？",
      urgency: "low",
    }),
  });
  const askBody = await jsonOf<{ error?: string }>(ask);
  assert(ask.status === 403, `unverified ask want 403 got ${ask.status}`);
  assert(askBody.error === "email_unverified", `want email_unverified got ${askBody.error}`);

  const ver = await app.request("/v1/auth/verify-email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie.split(";")[0]!,
    },
    body: JSON.stringify({ code: "123456" }),
  });
  const verBody = await jsonOf<{ user: { emailVerified: boolean } }>(ver);
  assert(ver.status === 200, `verify ${ver.status}`);
  assert(verBody.user.emailVerified === true, "verified");

  const ask2 = await app.request("/v1/questions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie.split(";")[0]!,
    },
    body: JSON.stringify({
      venue: "香港機場",
      topic: "入境排隊？",
      urgency: "low",
    }),
  });
  assert(ask2.status === 201 || ask2.status === 200, `ask after verify ${ask2.status}`);

  console.log(
    JSON.stringify({
      ok: true,
      email,
      welcomePoints: regBody.user.pointsBalance,
      mailConfigured: regBody.emailVerification?.mailConfigured ?? false,
    }),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
