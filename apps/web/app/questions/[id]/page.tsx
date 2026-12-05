"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { AppShell } from "../../../components/AppShell";
import { RequireAuth } from "../../../components/RequireAuth";
import { BlockedBanner } from "../../../components/BlockedBanner";
import { EmptyState } from "../../../components/EmptyState";
import { PointsChip } from "../../../components/PointsChip";
import { StatusBadge } from "../../../components/StatusBadge";
import {
  CROWD_LABELS,
  URGENCY_NAMES,
  apiFetch,
  formatCountdown,
  friendlyApiError,
  getStoredUserId,
  msUntil,
} from "../../../lib/api";
import {
  colors,
  countdownColor,
  primaryBtnDisabledStyle,
  primaryBtnStyle,
  panelStyle,
  tabularNums,
  displayTopic,
  displayVenue,
} from "../../../lib/ui";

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

type Answer = {
  id: string;
  responderId: string;
  crowdLevel: string;
  note: string | null;
  status: string;
  createdAt: string;
  confirmedAt: string | null;
};

export default function QuestionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [question, setQuestion] = useState<Question | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [userId, setUserId] = useState("");
  const [reportBusy, setReportBusy] = useState<string | null>(null);
  const [reportMsg, setReportMsg] = useState<string | null>(null);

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
        const data = await apiFetch<{
          question: Question;
          answers?: Answer[];
        }>(`/v1/questions/${id}`);
        if (cancelled) return;
        setQuestion(data.question);
        if (data.answers) {
          setAnswers(data.answers);
        } else {
          const listed = await apiFetch<{ answers: Answer[] }>(
            `/v1/answers?questionId=${encodeURIComponent(id)}&status=all`,
          );
          if (!cancelled) setAnswers(listed.answers ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(friendlyApiError(err));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const remaining = msUntil(question?.expiresAt, now);
  const effectivelyExpired =
    !!question &&
    (question.status === "expired" ||
      (question.status === "open" && remaining <= 0));
  const isOwn = question?.askerId === userId;
  const canAnswer =
    !!question &&
    question.status === "open" &&
    !effectivelyExpired &&
    !isOwn;
  const likelyRefunded =
    effectivelyExpired && answers.length === 0 && question?.status === "expired";
  const badgeStatus = likelyRefunded
    ? "refunded"
    : effectivelyExpired
      ? "expired"
      : question?.status ?? "open";
  const cdColor = countdownColor(remaining, !!effectivelyExpired);
  const hasPending = answers.some((a) => a.status === "pending_confirmation");

  async function reportFalse(answerId: string) {
    setReportBusy(answerId);
    setReportMsg(null);
    try {
      const data = await apiFetch<{
        appliedPenalty: boolean;
        responderTrustScore: number | null;
      }>(`/v1/answers/${answerId}/reports`, {
        method: "POST",
        body: { verdict: "false" },
      });
      setReportMsg(
        data.appliedPenalty
          ? `已標示為虛假，回答者評分已扣除（現為 ${data.responderTrustScore}）。本輪不扣回已發點數。`
          : "已記錄你的標示。",
      );
      const listed = await apiFetch<{ answers: Answer[] }>(
        `/v1/questions/${id}`,
      );
      // refresh answers if present
      const full = listed as { answers?: Answer[] };
      if (full.answers) setAnswers(full.answers);
    } catch (err) {
      setReportMsg(friendlyApiError(err));
    } finally {
      setReportBusy(null);
    }
  }

  return (

    <AppShell title="問題詳情">
      <RequireAuth>
      {loading && <p style={{ color: colors.textDim }}>載入中…</p>}
      {error && <p style={{ color: colors.dangerSoft }}>{error}</p>}
      {question && (
        <section style={panelStyle}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              alignItems: "center",
            }}
          >
            <StatusBadge status={badgeStatus} />
            <PointsChip points={question.pointsPrice} label="懸賞" size="sm" />
            <span style={{ fontSize: 13, color: colors.textDim }}>
              {URGENCY_NAMES[question.urgency] ?? question.urgency}
            </span>
            {isOwn && (
              <span style={{ fontSize: 13, color: colors.textDim }}>
                （你的提問）
              </span>
            )}
          </div>
          {(question.topic || question.venue) && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.45 }}>
                {displayTopic(question.topic)}
              </div>
              {question.venue && (
                <div style={{ marginTop: 4, fontSize: 13, color: colors.textMuted }}>
                  {displayVenue(question.venue)}
                </div>
              )}
            </div>
          )}
          <div style={{ fontSize: 12, color: colors.textDim, marginTop: 8 }}>
            {question.id}
          </div>
          <div style={{ marginTop: 10, fontSize: 15 }}>
            倒數：{" "}
            <strong style={{ color: cdColor, ...tabularNums }}>
              {formatCountdown(remaining)}
            </strong>
          </div>

          {effectivelyExpired && (
            <BlockedBanner tone="warning">
              已過期（免費歷史參考，不當即時答案）。
              {likelyRefunded && (
                <>
                  {" "}
                  時限內無人回答，懸賞已全額退回（見帳本）。
                </>
              )}
            </BlockedBanner>
          )}
          {isOwn && !effectivelyExpired && (
            <BlockedBanner>這是你的提問，不可自答。</BlockedBanner>
          )}

          <div
            style={{
              marginTop: 14,
              display: "flex",
              gap: 10,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            {canAnswer ? (
              <Link
                href={`/questions/${question.id}/answer`}
                style={primaryBtnStyle}
              >
                送出 Response
              </Link>
            ) : (
              <span style={primaryBtnDisabledStyle}>
                {isOwn
                  ? "不可自答"
                  : effectivelyExpired
                    ? "已過期不可答"
                    : "目前不可答"}
              </span>
            )}
            <Link
              href="/questions"
              style={{ color: colors.link, fontSize: 14, padding: "8px 4px" }}
            >
              回公海
            </Link>
            {hasPending && (
              <Link
                href="/confirm"
                style={{ color: colors.link, fontSize: 14, padding: "8px 4px" }}
              >
                去確認佇列
              </Link>
            )}
          </div>
        </section>
      )}

      <h2 style={{ fontSize: "1.05rem", marginTop: "1.5rem" }}>最新 Response</h2>
      {reportMsg && (
        <p style={{ color: colors.textMuted, fontSize: 13 }}>{reportMsg}</p>
      )}
      {!loading && answers.length === 0 && (
        <EmptyState message="尚無 Response——人在現場時可以回應。" />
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
        {answers.map((a) => (
          <li
            key={a.id}
            style={{
              padding: "14px 16px",
              borderRadius: 16,
              border: `1px solid ${colors.borderSoft}`,
              background: colors.panel,
              boxShadow: colors.shadowSoft,
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                alignItems: "center",
              }}
            >
              <StatusBadge status={a.status} />
              <span style={{ fontSize: 14 }}>
                {CROWD_LABELS[a.crowdLevel] ?? a.crowdLevel}
              </span>
            </div>
            <div style={{ fontSize: 12, color: colors.textDim, marginTop: 6 }}>
              {a.id}
            </div>
            <div style={{ fontSize: 14, marginTop: 8, lineHeight: 1.5 }}>
              {a.note || (CROWD_LABELS[a.crowdLevel] ?? a.crowdLevel)}
            </div>
            <div style={{ fontSize: 13, color: colors.textDim, marginTop: 4 }}>
              回答者 {a.responderId}
            </div>
            {a.status === "rejected" && (
              <div style={{ marginTop: 6, fontSize: 13, color: colors.dangerSoft }}>
                已因虛假審查被拒絕
              </div>
            )}
            {a.responderId !== userId && a.status !== "rejected" && (
              <button
                type="button"
                disabled={reportBusy === a.id}
                onClick={() => reportFalse(a.id)}
                style={{
                  marginTop: 8,
                  fontSize: 13,
                  color: colors.dangerSoft,
                  background: "transparent",
                  border: `1px solid ${colors.border}`,
                  borderRadius: 8,
                  minHeight: 40,
                  padding: "6px 10px",
                  cursor: "pointer",
                }}
              >
                {reportBusy === a.id ? "送出中…" : "標示為虛假回答"}
              </button>
            )}
            {a.status === "pending_confirmation" && (
              <Link
                href="/confirm"
                style={{
                  display: "inline-block",
                  marginTop: 8,
                  color: colors.link,
                  fontSize: 14,
                }}
              >
                去確認流程 →
              </Link>
            )}
          </li>
        ))}
      </ul>
      </RequireAuth>
    </AppShell>
  );
}
