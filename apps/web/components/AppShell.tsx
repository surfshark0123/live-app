"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  DEMO_USERS,
  apiFetch,
  clearStoredUserId,
  getStoredUserId,
  setStoredUserId,
  type MeDto,
} from "../lib/api";
import { colors, fieldStyle, primaryBtnStyle, secondaryBtnStyle } from "../lib/ui";
import { PointsChip } from "./PointsChip";

const NAV = [
  { href: "/", label: "首頁" },
  { href: "/ask", label: "發 Request" },
  { href: "/questions", label: "公海" },
  { href: "/confirm", label: "待確認" },
  { href: "/ledger", label: "帳本" },
  { href: "/points", label: "領點" },
];

export function AppShell({
  children,
  title,
}: {
  children: ReactNode;
  title?: string;
}) {
  const [userId, setUserId] = useState("");
  const [me, setMe] = useState<MeDto | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [showDemo, setShowDemo] = useState(false);

  useEffect(() => {
    setUserId(getStoredUserId());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!userId) {
      setMe(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch<MeDto>("/v1/users/me", { userId });
        if (!cancelled) {
          setMe(data);
          setError(null);
        }
      } catch {
        if (!cancelled) setMe(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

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
      setUserId(data.user.id);
      setMe(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function pickUser(id: string) {
    setStoredUserId(id);
    setUserId(id);
  }

  return (
    <div
      style={{
        maxWidth: 640,
        margin: "0 auto",
        padding: "1.25rem 1rem 3rem",
        paddingBottom: "calc(3rem + env(safe-area-inset-bottom, 0px))",
      }}
    >
      <header style={{ marginBottom: "1.25rem" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            marginBottom: 4,
          }}
        >
          <p
            style={{
              fontSize: 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: colors.textDim,
              margin: 0,
            }}
          >
            Live · 香港
          </p>
          {me && (
            <PointsChip points={me.pointsBalance} label="餘額" size="sm" />
          )}
        </div>
        <h1 style={{ fontSize: "1.35rem", margin: "0 0 0.75rem", fontWeight: 700 }}>
          {title ?? "Live"}
        </h1>
        <nav
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            marginBottom: 12,
          }}
        >
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              style={{
                fontSize: 13,
                color: colors.link,
                textDecoration: "none",
                padding: "8px 12px",
                minHeight: 44,
                display: "inline-flex",
                alignItems: "center",
                borderRadius: 999,
                border: `1px solid ${colors.border}`,
                background: colors.panel,
              }}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        {hydrated && !userId && (
          <section
            style={{
              padding: "12px 14px",
              borderRadius: 12,
              border: `1px solid ${colors.border}`,
              background: colors.panel,
              marginBottom: 8,
            }}
          >
            <p style={{ margin: "0 0 8px", fontSize: 14, color: colors.textMuted }}>
              先建立身分，即可發出 Request 或在現場 Response。無需密碼；本輪身分存在這部裝置的瀏覽器。
            </p>
            <form onSubmit={createIdentity} style={{ display: "grid", gap: 8 }}>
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
              <p style={{ color: colors.dangerSoft, fontSize: 13, margin: "8px 0 0" }}>
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowDemo((v) => !v)}
              style={{ ...secondaryBtnStyle, marginTop: 10 }}
            >
              {showDemo ? "收起演示身分" : "使用演示身分（走完確認流程）"}
            </button>
            {showDemo && (
              <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                {DEMO_USERS.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => pickUser(u.id)}
                    style={secondaryBtnStyle}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
        {hydrated && userId && (
          <div style={{ fontSize: 13, color: colors.textMuted }}>
            <div>
              目前身分：
              <strong style={{ color: colors.text }}>
                {me?.displayName ?? "載入中…"}
              </strong>
              {me?.trustScore != null && (
                <span style={{ marginLeft: 8, color: colors.textDim }}>
                  評分 {me.trustScore}
                </span>
              )}
              {me?.canAnswer === false && (
                <span style={{ marginLeft: 8, color: colors.dangerSoft }}>
                  作答受限
                </span>
              )}
            </div>
            <div style={{ marginTop: 6, display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => {
                  clearStoredUserId();
                  setUserId("");
                  setMe(null);
                }}
                style={secondaryBtnStyle}
              >
                切換身分
              </button>
            </div>
          </div>
        )}
      </header>
      {children}
    </div>
  );
}
