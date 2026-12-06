"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  apiFetch,
  clearStoredUserId,
  friendlyApiError,
  type MeDto,
} from "../lib/api";
import {
  colors,
  fieldStyle,
  primaryBtnDisabledStyle,
  primaryBtnStyle,
  secondaryBtnStyle,
} from "../lib/ui";

const PROVIDER_ZH: Record<string, string> = {
  password: "電郵密碼",
  google: "Google",
  apple: "Apple",
  facebook: "Facebook",
};

export function ProfilePanel({
  me,
  onChange,
}: {
  me: MeDto | null;
  onChange: (me: MeDto | null) => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(me?.displayName ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  if (!me) {
    return (
      <section
        style={{
          padding: "16px 18px",
          borderRadius: 16,
          border: `1px solid ${colors.borderSoft}`,
          background: colors.panel,
          boxShadow: colors.shadowSoft,
        }}
      >
        <h2 style={{ margin: "0 0 8px", fontSize: 18, fontWeight: 700 }}>帳戶</h2>
        <p style={{ margin: "0 0 12px", fontSize: 14, color: colors.textMuted, lineHeight: 1.6 }}>
          登入後可查看個人資料、點數，並使用 Request／View 等會員功能。
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href="/login?returnTo=%2Fpoints" style={primaryBtnStyle}>
            登入
          </Link>
          <Link href="/register?returnTo=%2Fpoints" style={secondaryBtnStyle}>
            註冊
          </Link>
        </div>
      </section>
    );
  }

  async function saveName(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const data = await apiFetch<{ user: MeDto }>("/v1/auth/me", {
        method: "PATCH",
        body: { displayName: name.trim() },
      });
      onChange(data.user);
      setEditing(false);
      setMsg("已更新顯示名稱");
    } catch (err) {
      setError(friendlyApiError(err));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    try {
      await apiFetch("/v1/auth/logout", { method: "POST", body: {} });
    } catch {
      /* ignore */
    }
    clearStoredUserId();
    onChange(null);
    setBusy(false);
    router.refresh();
  }

  const linked = me.linkedProviders?.length
    ? me.linkedProviders.map((p) => PROVIDER_ZH[p] ?? p).join("、")
    : me.email
      ? "電郵密碼"
      : "—";

  return (
    <section
      style={{
        padding: "16px 18px",
        borderRadius: 16,
        border: `1px solid ${colors.borderSoft}`,
        background: colors.panel,
        boxShadow: colors.shadowSoft,
      }}
    >
      <h2 style={{ margin: "0 0 12px", fontSize: 18, fontWeight: 700 }}>個人資料</h2>
      {me.emailVerified === false && (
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
          尚未驗證電郵。請至{" "}
          <Link href="/verify-email" style={{ color: colors.text, fontWeight: 600 }}>
            驗證電郵
          </Link>{" "}
          輸入驗證碼後，才能使用發問、回答等會員功能。
        </p>
      )}
      <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
        <div
          aria-hidden
          style={{
            width: 56,
            height: 56,
            borderRadius: "50%",
            background: me.avatarUrl
              ? `center / cover url(${me.avatarUrl})`
              : "linear-gradient(135deg,#FF385C,#FFB4C2)",
            color: "#fff",
            display: "grid",
            placeItems: "center",
            fontWeight: 700,
            fontSize: 20,
            flexShrink: 0,
          }}
        >
          {!me.avatarUrl && (me.displayName?.slice(0, 1) || "L")}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>{me.displayName}</div>
          <div style={{ fontSize: 13, color: colors.textMuted, wordBreak: "break-all" }}>
            {me.email || "未綁定電郵"}
          </div>
          <div style={{ fontSize: 12, color: colors.textDim, marginTop: 4 }}>
            登入方式：{linked}
            {me.trustScore != null ? ` · 評分 ${me.trustScore}` : ""}
            {me.canAnswer === false ? " · 作答受限" : ""}
          </div>
        </div>
      </div>

      {editing ? (
        <form onSubmit={saveName} style={{ marginTop: 14, display: "grid", gap: 8 }}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={24}
            required
            style={fieldStyle}
            placeholder="顯示名稱"
          />
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="submit"
              disabled={busy}
              style={busy ? primaryBtnDisabledStyle : primaryBtnStyle}
            >
              儲存
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setName(me.displayName);
              }}
              style={secondaryBtnStyle}
            >
              取消
            </button>
          </div>
        </form>
      ) : (
        <div style={{ marginTop: 14, display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => {
              setName(me.displayName);
              setEditing(true);
            }}
            style={secondaryBtnStyle}
          >
            編輯顯示名稱
          </button>
          <button type="button" disabled={busy} onClick={logout} style={secondaryBtnStyle}>
            登出
          </button>
        </div>
      )}

      {msg && <p style={{ color: colors.success, fontSize: 13, margin: "10px 0 0" }}>{msg}</p>}
      {error && (
        <p style={{ color: colors.dangerSoft, fontSize: 13, margin: "10px 0 0" }}>{error}</p>
      )}
    </section>
  );
}
