/**
 * OAuth 2 / OIDC helpers for Google, Facebook, Apple.
 * Returns null start URLs when credentials are missing (UI shows 尚未設定).
 */
import { createSign, randomBytes } from "node:crypto";
import { publicOrigin, oauthConfigured } from "./auth.js";

export type OAuthStart = {
  url: string;
  state: string;
};

function callbackUrl(provider: string): string {
  return `${publicOrigin()}/v1/auth/oauth/${provider}/callback`;
}

export function newOAuthState(payload: Record<string, string>): string {
  const body = Buffer.from(
    JSON.stringify({ ...payload, n: randomBytes(8).toString("hex") }),
    "utf8",
  ).toString("base64url");
  return body;
}

export function parseOAuthState(state: string | undefined): Record<string, string> {
  if (!state) return {};
  try {
    const json = JSON.parse(Buffer.from(state, "base64url").toString("utf8"));
    if (json && typeof json === "object") return json as Record<string, string>;
  } catch {
    /* ignore */
  }
  return {};
}

export function buildOAuthStart(
  provider: "google" | "apple" | "facebook",
  returnTo: string,
  linkUserId?: string,
): OAuthStart | { error: "not_configured" } {
  if (!oauthConfigured(provider)) return { error: "not_configured" };
  const state = newOAuthState({
    returnTo: returnTo || "/",
    linkUserId: linkUserId || "",
    provider,
  });

  if (provider === "google") {
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      redirect_uri: callbackUrl("google"),
      response_type: "code",
      scope: "openid email profile",
      state,
      access_type: "online",
      prompt: "select_account",
    });
    return {
      state,
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
    };
  }

  if (provider === "facebook") {
    const params = new URLSearchParams({
      client_id: process.env.FACEBOOK_APP_ID!,
      redirect_uri: callbackUrl("facebook"),
      state,
      scope: "email,public_profile",
    });
    return {
      state,
      url: `https://www.facebook.com/v19.0/dialog/oauth?${params}`,
    };
  }

  // Apple
  const params = new URLSearchParams({
    client_id: process.env.APPLE_CLIENT_ID!,
    redirect_uri: callbackUrl("apple"),
    response_type: "code id_token",
    response_mode: "form_post",
    scope: "name email",
    state,
  });
  return {
    state,
    url: `https://appleid.apple.com/auth/authorize?${params}`,
  };
}

/** Apple client_secret is a short-lived JWT signed with the .p8 key. */
export function appleClientSecret(): string {
  const teamId = process.env.APPLE_TEAM_ID!;
  const clientId = process.env.APPLE_CLIENT_ID!;
  const keyId = process.env.APPLE_KEY_ID!;
  let key = process.env.APPLE_PRIVATE_KEY!;
  // Allow escaped newlines in Fly secrets
  key = key.replace(/\\n/g, "\n");
  if (!key.includes("BEGIN")) {
    key = `-----BEGIN PRIVATE KEY-----\n${key}\n-----END PRIVATE KEY-----`;
  }
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: "ES256", kid: keyId }),
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iss: teamId,
      iat: now,
      exp: now + 60 * 15,
      aud: "https://appleid.apple.com",
      sub: clientId,
    }),
  ).toString("base64url");
  const data = `${header}.${payload}`;
  const s2 = createSign("SHA256");
  s2.update(data);
  s2.end();
  const ieee = s2.sign({ key, dsaEncoding: "ieee-p1363" });
  return `${data}.${ieee.toString("base64url")}`;
}

export type OAuthProfile = {
  providerUserId: string;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
  emailVerified: boolean;
};

export async function exchangeGoogleCode(code: string): Promise<OAuthProfile> {
  const body = new URLSearchParams({
    code,
    client_id: process.env.GOOGLE_CLIENT_ID!,
    client_secret: process.env.GOOGLE_CLIENT_SECRET!,
    redirect_uri: callbackUrl("google"),
    grant_type: "authorization_code",
  });
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!tokenRes.ok) {
    throw new Error(`google_token_${tokenRes.status}`);
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) throw new Error("google_no_access_token");
  const meRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  if (!meRes.ok) throw new Error(`google_userinfo_${meRes.status}`);
  const me = (await meRes.json()) as {
    sub: string;
    email?: string;
    email_verified?: boolean | string;
    name?: string;
    picture?: string;
  };
  return {
    providerUserId: me.sub,
    email: me.email ?? null,
    displayName: (me.name || me.email || "Google 用戶").slice(0, 24),
    avatarUrl: me.picture ?? null,
    emailVerified: me.email_verified === true || me.email_verified === "true",
  };
}

export async function exchangeFacebookCode(code: string): Promise<OAuthProfile> {
  const tokenParams = new URLSearchParams({
    client_id: process.env.FACEBOOK_APP_ID!,
    client_secret: process.env.FACEBOOK_APP_SECRET!,
    redirect_uri: callbackUrl("facebook"),
    code,
  });
  const tokenRes = await fetch(
    `https://graph.facebook.com/v19.0/oauth/access_token?${tokenParams}`,
  );
  if (!tokenRes.ok) throw new Error(`facebook_token_${tokenRes.status}`);
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) throw new Error("facebook_no_access_token");
  const meRes = await fetch(
    `https://graph.facebook.com/me?fields=id,name,email,picture.type(large)&access_token=${encodeURIComponent(tokenJson.access_token)}`,
  );
  if (!meRes.ok) throw new Error(`facebook_me_${meRes.status}`);
  const me = (await meRes.json()) as {
    id: string;
    name?: string;
    email?: string;
    picture?: { data?: { url?: string } };
  };
  return {
    providerUserId: me.id,
    email: me.email ?? null,
    displayName: (me.name || me.email || "Facebook 用戶").slice(0, 24),
    avatarUrl: me.picture?.data?.url ?? null,
    emailVerified: Boolean(me.email),
  };
}

export async function exchangeAppleCode(
  code: string,
  idToken?: string | null,
  userJson?: string | null,
): Promise<OAuthProfile> {
  const body = new URLSearchParams({
    code,
    client_id: process.env.APPLE_CLIENT_ID!,
    client_secret: appleClientSecret(),
    grant_type: "authorization_code",
    redirect_uri: callbackUrl("apple"),
  });
  const tokenRes = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!tokenRes.ok) {
    const t = await tokenRes.text();
    throw new Error(`apple_token_${tokenRes.status}:${t.slice(0, 200)}`);
  }
  const tokenJson = (await tokenRes.json()) as { id_token?: string };
  const jwt = idToken || tokenJson.id_token;
  if (!jwt) throw new Error("apple_no_id_token");
  const payloadB64 = jwt.split(".")[1];
  const payload = JSON.parse(
    Buffer.from(payloadB64, "base64url").toString("utf8"),
  ) as {
    sub: string;
    email?: string;
    email_verified?: boolean | string;
  };
  let displayName = "Apple 用戶";
  if (userJson) {
    try {
      const u = JSON.parse(userJson) as {
        name?: { firstName?: string; lastName?: string };
      };
      const n = [u.name?.firstName, u.name?.lastName].filter(Boolean).join(" ");
      if (n) displayName = n.slice(0, 24);
    } catch {
      /* ignore */
    }
  }
  return {
    providerUserId: payload.sub,
    email: payload.email ?? null,
    displayName,
    avatarUrl: null,
    emailVerified:
      payload.email_verified === true || payload.email_verified === "true",
  };
}
