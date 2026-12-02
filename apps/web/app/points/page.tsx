"use client";

import { useEffect, useState } from "react";
import { AppShell } from "../../components/AppShell";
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
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refreshMe() {
    const userId = getStoredUserId();
    if (!userId) {
      setMe(null);
      return;
    }
    try {
      setMe(await apiFetch<MeDto>("/v1/users/me"));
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
    <AppShell title="領取點數">
      <p style={{ color: colors.textMuted, fontSize: 14, marginTop: 0 }}>
        新身分會獲得歡迎點數。本輪尚未接通真實收款；購買檔只作預告。可用演示廣告每天最多領{" "}
        {cfg?.adRewardDailyCap ?? 6} 次。
      </p>
      {me && (
        <p style={{ fontSize: 14 }}>
          目前餘額 <strong>{me.pointsBalance}</strong> 點
          {me.trustScore != null ? ` · 評分 ${me.trustScore}` : ""}
        </p>
      )}
      <section style={{ marginTop: 8 }}>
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
      <section style={{ marginTop: 24 }}>
        <h2 style={{ fontSize: 16, margin: "0 0 8px" }}>購買點數（即將開放）</h2>
        <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
          {packs.map((pack) => (
            <li
              key={`${pack.hkd}-${pack.points}`}
              style={{
                padding: "12px 14px",
                borderRadius: 12,
                border: `1px solid ${colors.border}`,
                background: colors.panel,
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
        <p style={{ fontSize: 12, color: colors.textDim, marginTop: 10 }}>
          下一步建議用 Stripe 或之後的 App Store／Google Play 內購。本輪不收集信用卡資料。
        </p>
      </section>
      {message && <p style={{ color: colors.success, fontSize: 14 }}>{message}</p>}
      {error && <p style={{ color: colors.dangerSoft, fontSize: 14 }}>{error}</p>}
    </AppShell>
  );
}
