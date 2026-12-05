"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "../../components/AppShell";
import { RequireAuth } from "../../components/RequireAuth";
import { PointsChip } from "../../components/PointsChip";
import { UrgencySelector } from "../../components/UrgencySelector";
import {
  friendlyApiError,
  fetchPointsConfig,
  apiFetch,
  getStoredUserId,
} from "../../lib/api";
import {
  colors,
  fieldStyle,
  primaryBtnDisabledStyle,
  primaryBtnStyle,
} from "../../lib/ui";

export default function AskPage() {
  const router = useRouter();
  const [urgency, setUrgency] = useState("normal");
  const [venue, setVenue] = useState("");
  const [topic, setTopic] = useState("");
  const [prices, setPrices] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [createdPrice, setCreatedPrice] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cfg = await fetchPointsConfig();
      if (!cancelled && cfg?.urgencyPrices) {
        setPrices(cfg.urgencyPrices);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const previewPoints = prices?.[urgency];

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!getStoredUserId()) {
      setError("請先註冊或登入會員。");
      return;
    }
    setBusy(true);
    setError(null);
    setCreatedId(null);
    try {
      const data = await apiFetch<{
        question: { id: string; pointsPrice: number };
        balance: number;
      }>("/v1/questions", {
        method: "POST",
        body: {
          venue: venue.trim(),
          topic: topic.trim(),
          urgency,
          idempotencyKey: `web_ask_${Date.now()}`,
        },
      });
      setCreatedId(data.question.id);
      setCreatedPrice(data.question.pointsPrice);
      setTimeout(() => router.push(`/questions/${data.question.id}`), 900);
    } catch (err) {
      setError(friendlyApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="發出 Request">
      <RequireAuth>
      <p style={{ color: colors.textMuted, fontSize: 14, marginTop: 0 }}>
        寫下地點和你想知道的現場情況。香港各地皆可，不限單一場景。
      </p>
      <form onSubmit={onSubmit} style={{ display: "grid", gap: 14 }}>
        <label style={{ fontSize: 13, color: colors.textMuted }}>
          地點
          <input
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            placeholder="例如：香港國際機場入境大堂、旺角某茶餐廳"
            maxLength={80}
            required
            style={fieldStyle}
          />
        </label>
        <label style={{ fontSize: 13, color: colors.textMuted }}>
          Request 內容
          <textarea
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="例如：現在入境排隊要多久？門口是否還有位？"
            maxLength={200}
            required
            rows={3}
            style={{ ...fieldStyle, minHeight: 88, resize: "vertical" }}
          />
        </label>
        <UrgencySelector
          value={urgency}
          onChange={setUrgency}
          prices={prices}
        />
        <div>
          <PointsChip
            points={previewPoints ?? "N"}
            label="將扣除 懸賞"
            size="md"
          />
        </div>
        <button
          type="submit"
          disabled={busy || !!createdId}
          style={busy || createdId ? primaryBtnDisabledStyle : primaryBtnStyle}
        >
          {busy ? "送出中…" : "送出 Request"}
        </button>
      </form>
      {error && (
        <p style={{ color: colors.dangerSoft, fontSize: 14, marginTop: 12 }}>
          {error}
        </p>
      )}
      {createdId && (
        <div
          style={{
            marginTop: 14,
            padding: "12px 14px",
            borderRadius: 12,
            border: `1px solid ${colors.successBorder}`,
            background: colors.successBg,
            color: colors.success,
            fontSize: 14,
            lineHeight: 1.55,
          }}
        >
          已送出，有效 1 小時
          {createdPrice != null ? `（懸賞 ${createdPrice} 點）` : ""}。
          <div style={{ marginTop: 8 }}>
            <Link
              href={`/questions/${createdId}`}
              style={{ color: colors.link }}
            >
              查看本題倒數 →
            </Link>
            {" · "}
            <Link href="/questions" style={{ color: colors.link }}>
              到公海
            </Link>
          </div>
        </div>
      )}
      </RequireAuth>
    </AppShell>
  );
}
