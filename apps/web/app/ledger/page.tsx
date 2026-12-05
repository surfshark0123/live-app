"use client";

import { useEffect, useState } from "react";
import { AppShell } from "../../components/AppShell";
import { RequireAuth } from "../../components/RequireAuth";
import { EmptyState } from "../../components/EmptyState";
import { PointsChip } from "../../components/PointsChip";
import {
  LEDGER_REASON_ZH,
  apiFetch,
  friendlyApiError,
  getStoredUserId,
  type MeDto,
} from "../../lib/api";
import { colors, secondaryBtnStyle } from "../../lib/ui";

type Entry = {
  id: string;
  delta: number;
  reason: string;
  idempotencyKey: string;
  createdAt: string;
  refType: string | null;
  refId: string | null;
};

export default function LedgerPage() {
  const [me, setMe] = useState<MeDto | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const userId = getStoredUserId();
      const [meData, ledger] = await Promise.all([
        apiFetch<MeDto>("/v1/users/me", { userId }),
        apiFetch<{ entries: Entry[] }>("/v1/users/me/ledger?limit=30", {
          userId,
        }),
      ]);
      setMe(meData);
      setEntries(ledger.entries ?? []);
    } catch (err) {
      setError(friendlyApiError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  return (
    <AppShell title="帳本">
      <RequireAuth>
      <button type="button" onClick={load} style={secondaryBtnStyle}>
        重新整理
      </button>
      {loading && <p style={{ color: colors.textDim }}>載入中…</p>}
      {error && <p style={{ color: colors.dangerSoft }}>{error}</p>}
      {me && (
        <div
          style={{
            marginTop: 12,
            padding: "14px 16px",
            borderRadius: 16,
            background: colors.panel,
            border: `1px solid ${colors.borderSoft}`,
            boxShadow: colors.shadowSoft,
          }}
        >
          <div style={{ color: colors.textDim, fontSize: 13 }}>
            {me.displayName}
          </div>
          <div style={{ marginTop: 8 }}>
            <PointsChip points={me.pointsBalance} label="餘額" size="lg" />
          </div>
        </div>
      )}
      <ul
        style={{
          listStyle: "none",
          padding: 0,
          margin: "14px 0 0",
          display: "grid",
          gap: 8,
        }}
      >
        {entries.map((e) => {
          const isRefund = e.reason === "question_expire_refund";
          const label = LEDGER_REASON_ZH[e.reason] ?? e.reason;
          return (
            <li
              key={e.id}
              style={{
                padding: "10px 12px",
                borderRadius: 14,
                border: `1px solid ${
                  isRefund ? colors.successBorder : colors.borderSoft
                }`,
                background: isRefund ? colors.successBg : colors.panel,
                fontSize: 14,
              }}
            >
              <span
                style={{
                  color:
                    e.delta >= 0 ? colors.success : colors.dangerSoft,
                  fontWeight: 600,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {e.delta >= 0 ? "+" : ""}
                {e.delta}
              </span>{" "}
              <span
                style={{
                  color: isRefund ? colors.success : colors.text,
                  fontWeight: isRefund ? 600 : 400,
                }}
              >
                {label}
              </span>
              <div
                style={{ fontSize: 11, color: colors.textDim, marginTop: 4 }}
              >
                {e.createdAt}
                {e.refId ? ` · ${e.refType ?? "ref"} ${e.refId}` : ""}
              </div>
            </li>
          );
        })}
      </ul>
      {!loading && entries.length === 0 && (
        <EmptyState
          message="尚無紀錄。發問或幫現場一把之後會出現在這裡。"
          ctaHref="/ask"
          ctaLabel="發出 Request"
        />
      )}
      </RequireAuth>
    </AppShell>
  );
}
