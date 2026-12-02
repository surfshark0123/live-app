"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { AppShell } from "../../components/AppShell";
import { EmptyState } from "../../components/EmptyState";
import { QuestionCard } from "../../components/QuestionCard";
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

  const enriched = useMemo(
    () =>
      items.map((q) => {
        const remaining = msUntil(q.expiresAt, now);
        const effectivelyExpired =
          q.status === "expired" || (q.status === "open" && remaining <= 0);
        return {
          ...q,
          remaining,
          effectivelyExpired,
          // List API has no answer count; show refunded only on detail when unanswered.
        };
      }),
    [items, now],
  );

  return (
    <AppShell title="公海 Request">
      <p style={{ color: colors.textMuted, fontSize: 14, marginTop: 0 }}>
        每則倒數 1 小時。過期＝免費可看，不可再答。
      </p>
      <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setStatus(f.key)}
            style={{
              ...chipStyle,
              background: status === f.key ? colors.action : colors.panel,
              color: status === f.key ? "#fff" : colors.textMuted,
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
          message="現在沒有開放提問——人在現場時稍後再來，或自己發一題。"
          ctaHref="/ask"
          ctaLabel="發出 Request"
        />
      )}
      <ul
        style={{
          listStyle: "none",
          padding: 0,
          margin: 0,
          display: "grid",
          gap: 10,
        }}
      >
        {enriched.map((q) => (
          <QuestionCard key={q.id} question={q} userId={userId} />
        ))}
      </ul>
    </AppShell>
  );
}

const chipStyle: CSSProperties = {
  padding: "6px 12px",
  borderRadius: 999,
  border: `1px solid ${colors.border}`,
  fontSize: 13,
  cursor: "pointer",
  minHeight: 36,
};
