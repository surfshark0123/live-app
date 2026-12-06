"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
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

/** Official multicolor Google "G" mark (simple paths; not a trademark wordmark). */
function GoogleLogo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.5-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 16 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 16.1 4 9.3 8.5 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.2C29.3 35.3 26.8 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.2 39.5 16 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.2-4.2 5.6l.1.1 6.3 5.2C39.2 36.3 44 31 44 24c0-1.3-.1-2.5-.4-3.5z"
      />
    </svg>
  );
}

/** Meta Facebook "f" glyph on brand blue square. */
function FacebookLogo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="4" fill="#1877F2" />
      <path
        fill="#fff"
        d="M16.5 12.4h-2.1v7.1h-2.9v-7.1H9.7v-2.5h1.8V8.4c0-1.8 1.1-2.9 2.8-2.9.8 0 1.5.1 1.7.1v2.1h-1.2c-.9 0-1.1.4-1.1 1.1v1.1h2.3l-.3 2.5z"
      />
    </svg>
  );
}

function ProviderIcon({
  provider,
}: {
  provider: "google" | "apple" | "facebook";
}): ReactNode {
  if (provider === "google") return <GoogleLogo />;
  if (provider === "facebook") return <FacebookLogo />;
  return null;
}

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
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpHint, setOtpHint] = useState<string | null>(null);
  const [mailConfigured, setMailConfigured] = useState(true);

  useEffect(() => {
    void fetchAuthProviders().then(setProviders);
  }, []);

  function goAfterAuth(user: MeDto, requiresVerify?: boolean) {
    if (user?.id) setStoredUserId(user.id);
    if (requiresVerify || user.emailVerified === false) {
      setOtpStep(true);
      return;
    }
    const dest =
      returnTo && returnTo.startsWith("/") && !returnTo.startsWith("//")
        ? returnTo
        : "/";
    router.replace(dest);
    router.refresh();
  }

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
      const data = await apiFetch<{
        user: MeDto;
        requiresEmailVerification?: boolean;
        emailVerification?: {
          emailSent?: boolean;
          mailConfigured?: boolean;
          message?: string;
        };
      }>(path, {
        method: "POST",
        body,
        userId: "",
      });
      if (data.emailVerification?.message) {
        setOtpHint(data.emailVerification.message);
      }
      if (typeof data.emailVerification?.mailConfigured === "boolean") {
        setMailConfigured(data.emailVerification.mailConfigured);
      }
      goAfterAuth(
        data.user,
        Boolean(data.requiresEmailVerification) ||
          data.user?.emailVerified === false,
      );
    } catch (err) {
      setError(friendlyApiError(err));
    } finally {
      setBusy(false);
    }
  }

  async function onVerify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{ user: MeDto }>("/v1/auth/verify-email", {
        method: "POST",
        body: { code: otpCode.trim() },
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

  async function onResend() {
    setBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{
        message?: string;
        mailConfigured?: boolean;
        emailSent?: boolean;
      }>("/v1/auth/resend-otp", {
        method: "POST",
        body: {},
      });
      if (typeof data.mailConfigured === "boolean") {
        setMailConfigured(data.mailConfigured);
      }
      setOtpHint(data.message ?? "已處理重發請求");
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
      returnTo: returnTo && returnTo.startsWith("/") ? returnTo : "/",
      linkUserId,
    });
    window.location.href = `${API_BASE}/v1/auth/oauth/${provider}/start?${qs}`;
  }

  if (otpStep) {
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
          驗證電郵
        </h1>
        <p
          style={{
            margin: "0 0 16px",
            fontSize: 14,
            color: colors.textMuted,
            lineHeight: 1.6,
          }}
        >
          我們已向 <strong style={{ color: colors.text }}>{email || "你的電郵"}</strong>{" "}
          寄出一次性驗證碼。請在約 10 分鐘內輸入，完成後才可使用發問、回答、確認、帳本與點數等會員功能。
        </p>
        {!mailConfigured && (
          <p
            style={{
              margin: "0 0 12px",
              padding: "10px 12px",
              borderRadius: 10,
              background: colors.amberBg,
              border: `1px solid ${colors.amberBorder}`,
              color: colors.amber,
              fontSize: 13,
              lineHeight: 1.5,
            }}
          >
            目前伺服器尚未設定電郵寄送（需 RESEND_API_KEY）。驗證流程已就緒，但信箱收不到驗證碼，請聯絡管理員。
          </p>
        )}
        {otpHint && (
          <p style={{ margin: "0 0 12px", fontSize: 13, color: colors.textMuted }}>
            {otpHint}
          </p>
        )}
        <form onSubmit={onVerify} style={{ display: "grid", gap: 10 }}>
          <label style={{ fontSize: 13, color: colors.textMuted }}>
            6 位驗證碼
            <input
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              style={fieldStyle}
              autoComplete="one-time-code"
              placeholder="例如 123456"
            />
          </label>
          <button
            type="submit"
            disabled={busy || otpCode.length !== 6}
            style={
              busy || otpCode.length !== 6
                ? primaryBtnDisabledStyle
                : { ...primaryBtnStyle, width: "100%" }
            }
          >
            {busy ? "驗證中…" : "確認驗證碼"}
          </button>
        </form>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onResend()}
          style={{
            ...secondaryBtnStyle,
            width: "100%",
            marginTop: 10,
          }}
        >
          重發驗證碼
        </button>
        {error && (
          <p style={{ color: colors.dangerSoft, fontSize: 13, margin: "12px 0 0" }}>
            {error}
          </p>
        )}
      </section>
    );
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
        {mode === "register" && (
          <>
            {" "}
            以電郵註冊後須輸入寄至信箱的驗證碼，完成驗證才可使用會員功能。
          </>
        )}
      </p>

      <div style={{ display: "grid", gap: 8, marginBottom: 16 }}>
        {(["google", "apple", "facebook"] as const).map((p) => {
          const ready = Boolean(providers?.[p]);
          const icon = <ProviderIcon provider={p} />;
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
                gap: 10,
                justifyContent: "center",
              }}
              title={ready ? undefined : "尚未設定（見 OWNER-AUTH.md）"}
            >
              {icon}
              <span>{PROVIDER_LABEL[p]}</span>
              {!ready && (
                <span style={{ marginLeft: 4, fontSize: 12, color: colors.textDim }}>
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
