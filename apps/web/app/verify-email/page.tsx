"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import {
  apiFetch,
  fetchMe,
  friendlyApiError,
  setStoredUserId,
} from "../../lib/api";
import {
  colors,
  fieldStyle,
  primaryBtnDisabledStyle,
  primaryBtnStyle,
  secondaryBtnStyle,
} from "../../lib/ui";

function VerifyEmailInner() {
  const router = useRouter();
  const params = useSearchParams();
  const returnTo = params.get("returnTo") || "/";
  const [email, setEmail] = useState(params.get("email") || "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [mailConfigured, setMailConfigured] = useState(true);

  useEffect(() => {
    void (async () => {
      const me = await fetchMe();
      if (!me) {
        router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
        return;
      }
      if (me.emailVerified) {
        router.replace(returnTo.startsWith("/") ? returnTo : "/");
        return;
      }
      if (me.email) setEmail(me.email);
    })();
  }, [returnTo, router]);

  async function onVerify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{ user: { id: string } }>("/v1/auth/verify-email", {
        method: "POST",
        body: { code: code.trim() },
      });
      if (data.user?.id) setStoredUserId(data.user.id);
      router.replace(returnTo.startsWith("/") ? returnTo : "/");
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
      }>("/v1/auth/resend-otp", { method: "POST", body: {} });
      if (typeof data.mailConfigured === "boolean") {
        setMailConfigured(data.mailConfigured);
      }
      setHint(data.message ?? "已處理重發請求");
    } catch (err) {
      setError(friendlyApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ padding: "24px 16px", maxWidth: 480, margin: "0 auto" }}>
      <section
        style={{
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
        <p style={{ margin: "0 0 16px", fontSize: 14, color: colors.textMuted, lineHeight: 1.6 }}>
          請輸入寄至 <strong style={{ color: colors.text }}>{email || "你的電郵"}</strong>{" "}
          的 6 位驗證碼。完成驗證後即可使用 Request 全文、發問、回答、確認、帳本與點數。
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
            伺服器尚未設定電郵寄送（需 RESEND_API_KEY）。驗證流程已就緒，但目前收不到信。
          </p>
        )}
        {hint && (
          <p style={{ margin: "0 0 12px", fontSize: 13, color: colors.textMuted }}>
            {hint}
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
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              style={fieldStyle}
              autoComplete="one-time-code"
            />
          </label>
          <button
            type="submit"
            disabled={busy || code.length !== 6}
            style={
              busy || code.length !== 6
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
          style={{ ...secondaryBtnStyle, width: "100%", marginTop: 10 }}
        >
          重發驗證碼
        </button>
        {error && (
          <p style={{ color: colors.dangerSoft, fontSize: 13, margin: "12px 0 0" }}>
            {error}
          </p>
        )}
      </section>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <p style={{ padding: 24, color: "#717171", fontSize: 14 }}>載入中…</p>
      }
    >
      <VerifyEmailInner />
    </Suspense>
  );
}
