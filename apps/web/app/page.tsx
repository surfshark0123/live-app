"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "../components/AppShell";
import { EmptyState } from "../components/EmptyState";
import { QuestionCard } from "../components/QuestionCard";
import { SearchCapsule } from "../components/SearchCapsule";
import {
  apiFetch,
  friendlyApiError,
  getStoredUserId,
  msUntil,
} from "../lib/api";
import { colors, primaryBtnStyle } from "../lib/ui";

type Question = {
  id: string;
  askerId: string;
  venue?: string;
  topic?: string;
  urgency: string;
  pointsPrice: number;
  status: string;
  createdAt: string;
  expiresAt: string | null;
};

const FILTERS = [
  { key: "open", label: "開放" },
  { key: "answered", label: "已回答" },
  { key: "expired", label: "已過期" },
  { key: "all", label: "全部" },
] as const;

export default function HomePage() {
  const [status, setStatus] = useState("open");
  const [items, setItems] = useState<Question[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [userId, setUserId] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    setUserId(getStoredUserId());
    const tick = window.setInterval(() => {
      setNow(Date.now());
      setUserId(getStoredUserId());
    }, 1000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<{ questions: Question[] }>(
          `/v1/questions?status=${encodeURIComponent(status)}`,
        );
        if (!cancelled) setItems(data.questions ?? []);
      } catch (err) {
        if (!cancelled) setError(friendlyApiError(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status]);

  const enriched = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .map((item) => {
        const remaining = msUntil(item.expiresAt, now);
        const effectivelyExpired =
          item.status === "expired" || (item.status === "open" && remaining <= 0);
        return { ...item, remaining, effectivelyExpired };
      })
      .filter((item) => {
        if (!q) return true;
        const hay = `${item.venue ?? ""} ${item.topic ?? ""} ${item.id}`.toLowerCase();
        return hay.includes(q);
      });
  }, [items, now, query]);

  return (
    <AppShell title="Live" hideTitle>
      <p
        style={{
          margin: "0 0 14px",
          fontSize: 15,
          color: colors.textMuted,
          lineHeight: 1.55,
        }}
      >
        用 Request 與 Response，取得最即時的現場消息
      </p>

      <SearchCapsule value={query} onChange={setQuery} />

      <div
        style={{
          display: "flex",
          gap: 8,
          margin: "14px 0 16px",
          flexWrap: "nowrap",
          overflowX: "auto",
          paddingBottom: 2,
          WebkitOverflowScrolling: "touch",
        }}
      >
        {FILTERS.map((f) => {
          const active = status === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatus(f.key)}
              style={{
                flexShrink: 0,
                padding: "10px 14px",
                borderRadius: 999,
                border: `1px solid ${active ? colors.text : colors.border}`,
                background: active ? colors.text : colors.panel,
                color: active ? "#fff" : colors.text,
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                minHeight: 40,
              }}
            >
              {f.label}
            </button>
          );
        })}
        <Link
          href="/questions"
          style={{
            flexShrink: 0,
            display: "inline-flex",
            alignItems: "center",
            padding: "10px 14px",
            borderRadius: 999,
            border: `1px solid ${colors.border}`,
            background: colors.panel,
            color: colors.textMuted,
            fontSize: 13,
            fontWeight: 600,
            textDecoration: "none",
            minHeight: 40,
          }}
        >
          公海
        </Link>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          marginBottom: 12,
        }}
      >
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>現場 Request</h2>
        <Link href="/ask" style={{ ...primaryBtnStyle, minHeight: 40, padding: "8px 14px", fontSize: 13 }}>
          發出 Request
        </Link>
      </div>

      {loading && <p style={{ color: colors.textDim }}>載入中…</p>}
      {error && <p style={{ color: colors.dangerSoft }}>{error}</p>}
      {!loading && !error && enriched.length === 0 && (
        <EmptyState
          message={
            query
              ? "沒有符合搜尋的 Request。試試其他關鍵字，或自己發一題。"
              : "現在沒有開放提問——人在現場時稍後再來，或自己發一題。"
          }
          ctaHref="/ask"
          ctaLabel="發出 Request"
          primaryCta
        />
      )}

      <ul
        style={{
          listStyle: "none",
          padding: 0,
          margin: 0,
          display: "grid",
          gap: 16,
          gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
        }}
      >
        {enriched.map((q) => (
          <QuestionCard key={q.id} question={q} userId={userId} showId={false} />
        ))}
      </ul>

      <p
        style={{
          marginTop: "1.75rem",
          fontSize: 12,
          color: colors.textDim,
          lineHeight: 1.5,
        }}
      >
        公海有效 1 小時；過期未獲回答會全額退點。尚未上架 App Store 或 Google
        Play。演示身分可在「帳戶」用 A／B／C 走完「提問 → 回答 → 確認」。
      </p>
    </AppShell>
  );
}
