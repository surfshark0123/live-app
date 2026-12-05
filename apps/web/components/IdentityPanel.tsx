"use client";

import { useState, type FormEvent } from "react";
import {
  DEMO_USERS,
  apiFetch,
  clearStoredUserId,
  setStoredUserId,
  type MeDto,
} from "../lib/api";
import { colors, fieldStyle, primaryBtnStyle, secondaryBtnStyle } from "../lib/ui";

export function IdentityPanel({
  userId,
  me,
  onUserChange,
}: {
  userId: string;
  me: MeDto | null;
  onUserChange: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDemo, setShowDemo] = useState(false);

  async function createIdentity(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{ user: MeDto }>("/v1/users", {
        method: "POST",
        body: { displayName: name.trim() },
        userId: "",
      });
      setStoredUserId(data.user.id);
      onUserChange(data.user.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function pickUser(id: string) {
    setStoredUserId(id);
    onUserChange(id);
  }

  if (!userId) {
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
        <h2 style={{ margin: "0 0 8px", fontSize: 18, fontWeight: 700 }}>建立身分</h2>
        <p style={{ margin: "0 0 12px", fontSize: 14, color: colors.textMuted, lineHeight: 1.6 }}>
          先建立身分，即可發出 Request 或在現場 Response。無需密碼；本輪身分存在這部裝置的瀏覽器。
        </p>
        <form onSubmit={createIdentity} style={{ display: "grid", gap: 10 }}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="顯示名稱"
            maxLength={24}
            required
            style={fieldStyle}
          />
          <button type="submit" disabled={busy} style={primaryBtnStyle}>
            {busy ? "建立中…" : "開始使用"}
          </button>
        </form>
        {error && (
          <p style={{ color: colors.dangerSoft, fontSize: 13, margin: "10px 0 0" }}>{error}</p>
        )}
        <button
          type="button"
          onClick={() => setShowDemo((v) => !v)}
          style={{ ...secondaryBtnStyle, marginTop: 12, width: "100%" }}
        >
          {showDemo ? "收起演示身分" : "使用演示身分（走完確認流程）"}
        </button>
        {showDemo && (
          <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
            {DEMO_USERS.map((u) => (
              <button key={u.id} type="button" onClick={() => pickUser(u.id)} style={secondaryBtnStyle}>
                {u.label}
              </button>
            ))}
          </div>
        )}
      </section>
    );
  }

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
      <div style={{ fontSize: 14, color: colors.textMuted, lineHeight: 1.6 }}>
        目前身分：
        <strong style={{ color: colors.text }}> {me?.displayName ?? "載入中…"}</strong>
        {me?.trustScore != null && (
          <span style={{ marginLeft: 8, color: colors.textDim }}>評分 {me.trustScore}</span>
        )}
        {me?.canAnswer === false && (
          <span style={{ marginLeft: 8, color: colors.dangerSoft }}>作答受限</span>
        )}
      </div>
      <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={() => {
            clearStoredUserId();
            onUserChange("");
          }}
          style={secondaryBtnStyle}
        >
          切換身分
        </button>
        <button type="button" onClick={() => setShowDemo((v) => !v)} style={secondaryBtnStyle}>
          {showDemo ? "收起演示身分" : "演示身分 A／B／C"}
        </button>
      </div>
      {showDemo && (
        <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
          {DEMO_USERS.map((u) => (
            <button key={u.id} type="button" onClick={() => pickUser(u.id)} style={secondaryBtnStyle}>
              {u.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
