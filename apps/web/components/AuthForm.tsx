"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  API_BASE,
  apiFetch,
  fetchAuthProviders,
  friendlyApiError,
  getStoredUserId,
  setStoredUserId,
  type AuthProvidersDto,
  type MeDto,
} from "../lib/api";
import {
  colors,
  fieldStyle,
  primaryBtnDisabledStyle,
  primaryBtnStyle,
  secondaryBtnStyle,
} from "../lib/ui";

const PROVIDER_LABEL: Record<string, string> = {
  google: "使用 Google 繼續",
  apple: "使用 Apple 繼續",
  facebook: "使用 Facebook 繼續",
};

export function AuthForm({
  mode,
  returnTo = "/",
}: {
  mode: "login" | "register";
  returnTo?: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<AuthProvidersDto | null>(null);

  useEffect(() => {
    void fetchAuthProviders().then(setProviders);
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const path = mode === "login" ? "/v1/auth/login" : "/v1/auth/register";
      const body: Record<string, string> = {
        email: email.trim(),
        password,
        linkUserId: getStoredUserId(),
      };
      if (mode === "register" && displayName.trim()) {
        body.displayName = displayName.trim();
      }
      const data = await apiFetch<{ user: MeDto }>(path, {
        method: "POST",
        body,
        userId: "",
      });
      if (data.user?.id) setStoredUserId(data.user.id);
      const dest =
        returnTo && returnTo.startsWith("/") && !returnTo.startsWith("//")
          ? returnTo
          : "/";
      router.replace(dest);
      router.refresh();
    } catch (err) {
      setError(friendlyApiError(err));
    } finally {
      setBusy(false);
    }
  }

  function startOAuth(provider: "google" | "apple" | "facebook") {
    const configured = providers?.[provider];
    if (!configured) return;
    const linkUserId = getStoredUserId();
    const qs = new URLSearchParams({
      returnTo:
        returnTo && returnTo.startsWith("/") ? returnTo : "/",
      linkUserId,
    });
    window.location.href = `${API_BASE}/v1/auth/oauth/${provider}/start?${qs}`;
  }

  return (
    <section
      style={{
        maxWidth: 420,
        margin: "0 auto",
        padding: "20px 18px",
        borderRadius: 16,
        border: `1px solid ${colors.borderSoft}`,
        background: colors.panel,
        boxShadow: colors.shadowSoft,
      }}
    >
      <h1 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 800 }}>
        {mode === "login" ? "登入 Live" : "註冊 Live 會員"}
      </h1>
      <p style={{ margin: "0 0 16px", fontSize: 14, color: colors.textMuted, lineHeight: 1.6 }}>
        Request／View、發問、回答、確認、帳本與點數僅開放給註冊會員。探索列表仍可公開預覽。
      </p>

      <div style={{ display: "grid", gap: 8, marginBottom: 16 }}>
        {(["google", "apple", "facebook"] as const).map((p) => {
          const ready = Boolean(providers?.[p]);
          return (
            <button
              key={p}
              type="button"
              disabled={!ready}
              onClick={() => startOAuth(p)}
              style={{
                ...secondaryBtnStyle,
                width: "100%",
                opacity: ready ? 1 : 0.7,
                cursor: ready ? "pointer" : "not-allowed",
              }}
              title={ready ? undefined : "尚未設定（見 OWNER-AUTH.md）"}
            >
              {PROVIDER_LABEL[p]}
              {!ready && (
                <span style={{ marginLeft: 8, fontSize: 12, color: colors.textDim }}>
                  尚未設定
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          margin: "4px 0 14px",
          color: colors.textDim,
          fontSize: 12,
        }}
      >
        <div style={{ flex: 1, height: 1, background: colors.borderSoft }} />
        或以電郵繼續
        <div style={{ flex: 1, height: 1, background: colors.borderSoft }} />
      </div>

      <form onSubmit={onSubmit} style={{ display: "grid", gap: 10 }}>
        {mode === "register" && (
          <label style={{ fontSize: 13, color: colors.textMuted }}>
            顯示名稱（可選）
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={24}
              placeholder="例如：阿明"
              style={fieldStyle}
            />
          </label>
        )}
        <label style={{ fontSize: 13, color: colors.textMuted }}>
          電郵
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={fieldStyle}
          />
        </label>
        <label style={{ fontSize: 13, color: colors.textMuted }}>
          密碼{mode === "register" ? "（至少 8 字元）" : ""}
          <input
            type="password"
            required
            minLength={mode === "register" ? 8 : undefined}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={fieldStyle}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          style={busy ? primaryBtnDisabledStyle : { ...primaryBtnStyle, width: "100%" }}
        >
          {busy ? "處理中…" : mode === "login" ? "登入" : "註冊"}
        </button>
      </form>

      {error && (
        <p style={{ color: colors.dangerSoft, fontSize: 13, margin: "12px 0 0" }}>
          {error}
        </p>
      )}

      <p style={{ margin: "16px 0 0", fontSize: 13, color: colors.textMuted }}>
        {mode === "login" ? (
          <>
            尚未有帳戶？{" "}
            <Link
              href={`/register?returnTo=${encodeURIComponent(returnTo)}`}
              style={{ color: colors.text, fontWeight: 600 }}
            >
              註冊
            </Link>
          </>
        ) : (
          <>
            已有帳戶？{" "}
            <Link
              href={`/login?returnTo=${encodeURIComponent(returnTo)}`}
              style={{ color: colors.text, fontWeight: 600 }}
            >
              登入
            </Link>
          </>
        )}
      </p>
    </section>
  );
}
