"use client";

import { useEffect, useState } from "react";
import { AppShell } from "../../components/AppShell";
import { IdentityPanel } from "../../components/IdentityPanel";
import {
  apiFetch,
  fetchPointsConfig,
  friendlyApiError,
  getStoredUserId,
  type MeDto,
  type PointsConfigDto,
} from "../../lib/api";
import { colors, primaryBtnDisabledStyle, primaryBtnStyle, secondaryBtnStyle } from "../../lib/ui";

export default function PointsPage() {
  const [cfg, setCfg] = useState<PointsConfigDto | null>(null);
  const [me, setMe] = useState<MeDto | null>(null);
  const [userId, setUserId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refreshMe(id?: string) {
    const uid = id ?? getStoredUserId();
    setUserId(uid);
    if (!uid) {
      setMe(null);
      return;
    }
    try {
      setMe(await apiFetch<MeDto>("/v1/users/me", { userId: uid }));
    } catch {
      setMe(null);
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const data = await fetchPointsConfig();
      if (!cancelled) setCfg(data);
      await refreshMe();
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function watchAd() {
    if (!getStoredUserId()) {
      setError("請先建立或選擇身分。");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const data = await apiFetch<{
        points: number;
        slot: number;
        cap: number;
        balance: number;
        demo: boolean;
      }>("/v1/rewards/ad", { method: "POST" });
      setMessage(
        `已記入 ${data.points} 點（演示廣告 ${data.slot}/${data.cap}）。餘額 ${data.balance}。`,
      );
      await refreshMe();
    } catch (err) {
      setError(friendlyApiError(err));
    } finally {
      setBusy(false);
    }
  }

  const packs = cfg?.iapPacks ?? [
    { hkd: 8, points: 40 },
    { hkd: 38, points: 200 },
    { hkd: 88, points: 480 },
  ];

  return (
    <AppShell title="帳戶／領點">
      <div style={{ display: "grid", gap: 16 }}>
        <IdentityPanel
          userId={userId}
          me={me}
          onUserChange={(id) => {
            void refreshMe(id);
          }}
        />

        <section
          style={{
            padding: "16px 18px",
            borderRadius: 16,
            border: `1px solid ${colors.borderSoft}`,
            background: colors.panel,
            boxShadow: colors.shadowSoft,
          }}
        >
          <p style={{ color: colors.textMuted, fontSize: 14, marginTop: 0 }}>
            新身分會獲得歡迎點數。本輪尚未接通真實收款；購買檔只作預告。可用演示廣告每天最多領{" "}
            {cfg?.adRewardDailyCap ?? 6} 次。
          </p>
          {me && (
            <p style={{ fontSize: 14, marginBottom: 0 }}>
              目前餘額 <strong>{me.pointsBalance}</strong> 點
              {me.trustScore != null ? ` · 評分 ${me.trustScore}` : ""}
            </p>
          )}
        </section>

        <section
          style={{
            padding: "16px 18px",
            borderRadius: 16,
            border: `1px solid ${colors.borderSoft}`,
            background: colors.panel,
            boxShadow: colors.shadowSoft,
          }}
        >
          <h2 style={{ fontSize: 16, margin: "0 0 8px" }}>觀看廣告（演示）</h2>
          <p style={{ fontSize: 13, color: colors.textMuted, marginTop: 0 }}>
            每則 +{cfg?.adRewardPoints ?? 5} 點，每日上限 {cfg?.adRewardDailyCap ?? 6}{" "}
            則。尚未接真實廣告網絡。
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={watchAd}
            style={busy ? primaryBtnDisabledStyle : primaryBtnStyle}
          >
            {busy ? "處理中…" : "觀看演示廣告並領點"}
          </button>
        </section>

        <section
          style={{
            padding: "16px 18px",
            borderRadius: 16,
            border: `1px solid ${colors.borderSoft}`,
            background: colors.panel,
            boxShadow: colors.shadowSoft,
          }}
        >
          <h2 style={{ fontSize: 16, margin: "0 0 8px" }}>購買點數（即將開放）</h2>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
            {packs.map((pack) => (
              <li
                key={`${pack.hkd}-${pack.points}`}
                style={{
                  padding: "12px 14px",
                  borderRadius: 14,
                  border: `1px solid ${colors.borderSoft}`,
                  background: colors.panelAlt,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span>
                  HK${pack.hkd} → {pack.points} 點
                </span>
                <button type="button" disabled style={secondaryBtnStyle}>
                  即將開放
                </button>
              </li>
            ))}
          </ul>
          <p style={{ fontSize: 12, color: colors.textDim, marginTop: 10, marginBottom: 0 }}>
            下一步建議用 Stripe 或之後的 App Store／Google Play 內購。本輪不收集信用卡資料。
          </p>
        </section>

        {message && <p style={{ color: colors.success, fontSize: 14 }}>{message}</p>}
        {error && <p style={{ color: colors.dangerSoft, fontSize: 14 }}>{error}</p>}
      </div>
    </AppShell>
  );
}
