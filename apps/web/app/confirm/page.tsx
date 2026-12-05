"use client";

import { useEffect, useState } from "react";
import { AppShell } from "../../components/AppShell";
import { RequireAuth } from "../../components/RequireAuth";
import { BlockedBanner } from "../../components/BlockedBanner";
import { EmptyState } from "../../components/EmptyState";
import { PrivacyBlurCallout } from "../../components/PrivacyBlurCallout";
import { StatusBadge } from "../../components/StatusBadge";
import {
  CROWD_LABELS,
  apiFetch,
  friendlyApiError,
  getStoredUserId,
} from "../../lib/api";
import {
  colors,
  confirmBtnStyle,
  primaryBtnDisabledStyle,
  secondaryBtnStyle,
} from "../../lib/ui";

type Answer = {
  id: string;
  questionId: string;
  responderId: string;
  questionAskerId?: string;
  crowdLevel: string;
  status: string;
  faceBlurApplied: boolean;
  createdAt: string;
};

export default function ConfirmPage() {
  const [items, setItems] = useState<Answer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [userId, setUserId] = useState("");

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setUserId(getStoredUserId());
      const data = await apiFetch<{ answers: Answer[] }>(
        "/v1/answers?status=pending_confirmation",
      );
      setItems(data.answers ?? []);
    } catch (err) {
      setError(friendlyApiError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    const tick = window.setInterval(() => setUserId(getStoredUserId()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  async function confirm(answer: Answer) {
    const me = getStoredUserId();
    if (me === answer.responderId) {
      setError("不能確認自己的回答，換一則或請其他人幫忙確認。");
      return;
    }
    if (answer.questionAskerId && me === answer.questionAskerId) {
      setError("這是你的提問，請讓其他人幫忙確認。");
      return;
    }
    setBusyId(answer.id);
    setError(null);
    setMsg(null);
    try {
      const data = await apiFetch<{
        reachedThreshold: boolean;
        rewards: {
          confirmerBalance: number | null;
          answererBalance: number | null;
        } | null;
      }>(`/v1/answers/${answer.id}/confirmations`, {
        method: "POST",
        body: { verdict: "agree" },
      });
      setMsg(
        data.reachedThreshold
          ? "已達門檻（經 1 人確認），點數已發放（見帳本）。"
          : "確認已記錄。",
      );
      await load();
    } catch (err) {
      setError(friendlyApiError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function reportFalse(answerId: string) {
    setBusyId(answerId);
    setError(null);
    setMsg(null);
    try {
      const data = await apiFetch<{
        appliedPenalty: boolean;
        responderTrustScore: number | null;
      }>(`/v1/answers/${answerId}/reports`, {
        method: "POST",
        body: { verdict: "false" },
      });
      setMsg(
        data.appliedPenalty
          ? `已標示為虛假，回答者評分現為 ${data.responderTrustScore}。本輪不扣回已發點數。`
          : "已記錄你的標示。",
      );
      await load();
    } catch (err) {
      setError(friendlyApiError(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell title="待確認">
      <RequireAuth>
      <p style={{ color: colors.textMuted, fontSize: 14, marginTop: 0 }}>
        幫看一眼是否像真實現場。經 1 人確認即可發點；確認有少量點數。不能確認自己的回答；該題提問者亦不可確認。若發現虛假回答，可標示並扣對方評分。
      </p>
      <button type="button" onClick={load} style={secondaryBtnStyle}>
        重新整理
      </button>
      {loading && <p style={{ color: colors.textDim }}>載入中…</p>}
      {error && (
        <p style={{ color: colors.dangerSoft, fontSize: 14 }}>{error}</p>
      )}
      {msg && <p style={{ color: colors.success, fontSize: 14 }}>{msg}</p>}
      {!loading && items.length === 0 && (
        <EmptyState
          message="目前沒有待確認的回答——公海有人答過之後會出現在這裡。"
          ctaHref="/questions?status=open"
          ctaLabel="回公海"
        />
      )}
      <ul
        style={{
          listStyle: "none",
          padding: 0,
          margin: "12px 0 0",
          display: "grid",
          gap: 10,
        }}
      >
        {items.map((a) => {
          const isOwnAnswer = a.responderId === userId;
          const isAsker = !!a.questionAskerId && a.questionAskerId === userId;
          const blocked = isOwnAnswer || isAsker;
          const busy = busyId === a.id;
          return (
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
                {a.faceBlurApplied && <PrivacyBlurCallout compact />}
              </div>
              <div style={{ fontSize: 12, color: colors.textDim, marginTop: 6 }}>
                {a.id}
              </div>
              <div style={{ fontSize: 13, color: colors.textDim, marginTop: 4 }}>
                回答者 {a.responderId} · 提問 {a.questionId}
              </div>
              {blocked ? (
                <>
                  <BlockedBanner>
                    {isOwnAnswer
                      ? "這是你的回答，不可自確認。"
                      : "這是你的提問，請讓其他人幫忙確認。"}
                  </BlockedBanner>
                  <button
                    type="button"
                    disabled
                    style={{ ...primaryBtnDisabledStyle, marginTop: 10 }}
                  >
                    同意確認
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => confirm(a)}
                  style={{
                    ...(busy ? primaryBtnDisabledStyle : confirmBtnStyle),
                    marginTop: 10,
                  }}
                >
                  {busy ? "確認中…" : "同意確認"}
                </button>
              )}
              {a.responderId !== userId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => reportFalse(a.id)}
                  style={{
                    ...secondaryBtnStyle,
                    marginTop: 8,
                    color: colors.dangerSoft,
                  }}
                >
                  標示為虛假回答
                </button>
              )}
            </li>
          );
        })}
      </ul>
      </RequireAuth>
    </AppShell>
  );
}
