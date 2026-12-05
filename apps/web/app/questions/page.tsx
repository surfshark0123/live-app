"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { AppShell } from "../../components/AppShell";
import { EmptyState } from "../../components/EmptyState";
import { QuestionCard } from "../../components/QuestionCard";
import { SearchCapsule } from "../../components/SearchCapsule";
import {
  apiFetch,
  friendlyApiError,
  getStoredUserId,
  msUntil,
} from "../../lib/api";
import { colors } from "../../lib/ui";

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
  msRemaining?: number;
};

const FILTERS = [
  { key: "open", label: "開放" },
  { key: "expired", label: "已過期" },
  { key: "answered", label: "已回答" },
  { key: "all", label: "全部" },
] as const;

export default function QuestionsPage() {
  const [status, setStatus] = useState("open");
  const [items, setItems] = useState<Question[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [userId, setUserId] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    setUserId(getStoredUserId());
    const onStorage = () => setUserId(getStoredUserId());
    window.addEventListener("storage", onStorage);
    const tick = window.setInterval(() => {
      setNow(Date.now());
      setUserId(getStoredUserId());
    }, 1000);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const s = new URLSearchParams(window.location.search).get("status");
    if (s) setStatus(s);
  }, []);

  async function load(s: string) {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ questions: Question[] }>(
        `/v1/questions?status=${encodeURIComponent(s)}`,
      );
      setItems(data.questions ?? []);
    } catch (err) {
      setError(friendlyApiError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(status);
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
    <AppShell title="公海 Request">
      <p style={{ color: colors.textMuted, fontSize: 14, marginTop: 0 }}>
        每則倒數 1 小時。過期＝免費可看，不可再答。
      </p>
      <SearchCapsule value={query} onChange={setQuery} />
      <div
        style={{
          display: "flex",
          gap: 8,
          margin: "14px 0 12px",
          flexWrap: "wrap",
        }}
      >
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setStatus(f.key)}
            style={{
              ...chipStyle,
              background: status === f.key ? colors.text : colors.panel,
              color: status === f.key ? "#fff" : colors.text,
              borderColor: status === f.key ? colors.text : colors.border,
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      {loading && <p style={{ color: colors.textDim }}>載入中…</p>}
      {error && <p style={{ color: colors.dangerSoft }}>{error}</p>}
      {!loading && !error && enriched.length === 0 && (
        <EmptyState
          message={
            query
              ? "沒有符合搜尋的 Request。"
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
    </AppShell>
  );
}

const chipStyle: CSSProperties = {
  padding: "10px 14px",
  borderRadius: 999,
  border: `1px solid ${colors.border}`,
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
  minHeight: 40,
};
