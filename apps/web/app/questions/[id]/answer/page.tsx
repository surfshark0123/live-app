"use client";

import Link from "next/link";
import { FormEvent, use, useEffect, useMemo, useState } from "react";
import { AppShell } from "../../../../components/AppShell";
import { RequireAuth } from "../../../../components/RequireAuth";
import { BlockedBanner } from "../../../../components/BlockedBanner";
import { PrivacyBlurCallout } from "../../../../components/PrivacyBlurCallout";
import { VerificationTrioProgress } from "../../../../components/VerificationTrioProgress";
import {
  apiFetch,
  friendlyApiError,
  getStoredUserId,
} from "../../../../lib/api";
import {
  colors,
  fieldStyle,
  primaryBtnDisabledStyle,
  primaryBtnStyle,
  secondaryBtnStyle,
} from "../../../../lib/ui";

type Question = {
  id: string;
  askerId: string;
  venue?: string;
  topic?: string;
  status: string;
  expiresAt: string | null;
};

const CROWD_OPTIONS = [
  { value: "low", label: "空曠" },
  { value: "medium", label: "適中" },
  { value: "high", label: "擁擠" },
  { value: "very_high", label: "非常擁擠" },
];

async function compressImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxW = 1280;
  const scale = bitmap.width > maxW ? maxW / bitmap.width : 1;
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("無法處理照片");
  ctx.drawImage(bitmap, 0, 0, w, h);
  let quality = 0.8;
  let data = canvas.toDataURL("image/jpeg", quality);
  while (data.length > 900_000 && quality > 0.4) {
    quality -= 0.1;
    data = canvas.toDataURL("image/jpeg", quality);
  }
  return data;
}

export default function AnswerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [question, setQuestion] = useState<Question | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [userId, setUserId] = useState("");
  const [note, setNote] = useState("");
  const [crowdLevel, setCrowdLevel] = useState("medium");
  const [photoUrl, setPhotoUrl] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [capturedAt, setCapturedAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [photoLabel, setPhotoLabel] = useState("尚未選擇照片");

  useEffect(() => {
    setUserId(getStoredUserId());
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch<{ question: Question }>(`/v1/questions/${id}`);
        if (!cancelled) setQuestion(data.question);
      } catch (err) {
        if (!cancelled) setLoadError(friendlyApiError(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const isOwn = question?.askerId === userId;
  const expired = question?.status === "expired";

  const trio = useMemo(
    () => ({
      photo: !!photoUrl,
      location: !!lat && !!lng,
      capturedAt: !!capturedAt,
    }),
    [photoUrl, lat, lng, capturedAt],
  );
  const trioComplete = trio.photo && trio.location && trio.capturedAt;
  const canSubmit = trioComplete && !!note.trim() && !busy && !ok && !isOwn && !expired;

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const data = await compressImage(file);
      setPhotoUrl(data);
      setPhotoLabel(file.name || "已選取現場照片");
      if (!capturedAt) setCapturedAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "無法讀取照片");
    }
  }

  function useDeviceLocation() {
    if (!navigator.geolocation) {
      setError("此瀏覽器不支援定位。");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(String(pos.coords.latitude));
        setLng(String(pos.coords.longitude));
      },
      () => setError("無法取得定位，請檢查權限後再試。"),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  function useDemoLocation() {
    // Hong Kong Disneyland park centre — inside HK bounds, for demo A/B/C flow
    setLat("22.313");
    setLng("114.0413");
  }

  function stampNow() {
    setCapturedAt(new Date().toISOString());
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!getStoredUserId()) {
      setError("請先建立或選擇身分。");
      return;
    }
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      await apiFetch("/v1/answers", {
        method: "POST",
        body: {
          questionId: id,
          crowdLevel,
          note: note.trim(),
          photoUrl,
          photoContentType: "image/jpeg",
          latitude: Number(lat),
          longitude: Number(lng),
          capturedAt,
          capturedAtSource: "client",
          captureClient: "mobile_camera",
          captureDevice: "mobile",
          clientReportedAt: new Date().toISOString(),
        },
      });
      setOk("已送出 Response，待其他人確認後才會發點。");
    } catch (err) {
      setError(friendlyApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="送出 Response">
      <RequireAuth>
      {loadError && <p style={{ color: colors.dangerSoft }}>{loadError}</p>}
      {question && (
        <p style={{ color: colors.textMuted, fontSize: 14, marginTop: 0 }}>
          {question.topic && question.topic !== "crowd_level"
            ? question.topic
            : "現場情況"}
          {question.venue
            ? ` · ${question.venue === "hk_disneyland" ? "香港迪士尼樂園（演示）" : question.venue}`
            : ""}
        </p>
      )}
      {isOwn && <BlockedBanner>這是你的提問，不可自答。</BlockedBanner>}
      {expired && (
        <BlockedBanner tone="warning">此提問已過期，不可再答。</BlockedBanner>
      )}
      {!isOwn && !expired && (
        <form onSubmit={onSubmit} style={{ display: "grid", gap: 14 }}>
          <PrivacyBlurCallout />
          <VerificationTrioProgress
            state={{
              photo: trio.photo,
              location: trio.location,
              time: trio.capturedAt,
            }}
          />
          <label style={{ fontSize: 13, color: colors.textMuted }}>
            現場情況
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="用一句話說明你現在看到的情況"
              required
              maxLength={400}
              rows={3}
              style={{ ...fieldStyle, minHeight: 88, resize: "vertical" }}
            />
          </label>
          <label style={{ fontSize: 13, color: colors.textMuted }}>
            人流（如適用）
            <select
              value={crowdLevel}
              onChange={(e) => setCrowdLevel(e.target.value)}
              style={fieldStyle}
            >
              {CROWD_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label style={{ fontSize: 13, color: colors.textMuted }}>
            現場照片
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => onPhoto(e.target.files?.[0])}
              style={{ ...fieldStyle, padding: 8 }}
            />
            <div style={{ marginTop: 6, fontSize: 12, color: colors.textDim }}>
              {photoLabel}。路人臉孔會標記為已模糊（本輪為標記，尚未做自動偵測）。
            </div>
          </label>
          {photoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoUrl}
              alt="現場預覽"
              style={{ width: "100%", maxHeight: 240, objectFit: "cover", borderRadius: 10 }}
            />
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={{ fontSize: 13, color: colors.textMuted }}>
              緯度
              <input
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                style={fieldStyle}
                required
                inputMode="decimal"
              />
            </label>
            <label style={{ fontSize: 13, color: colors.textMuted }}>
              經度
              <input
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                style={fieldStyle}
                required
                inputMode="decimal"
              />
            </label>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={useDeviceLocation} style={secondaryBtnStyle}>
              使用目前定位
            </button>
            <button type="button" onClick={useDemoLocation} style={secondaryBtnStyle}>
              填入香港演示座標
            </button>
          </div>
          <label style={{ fontSize: 13, color: colors.textMuted }}>
            拍攝時間
            <input
              value={capturedAt}
              onChange={(e) => setCapturedAt(e.target.value)}
              style={fieldStyle}
              required
            />
          </label>
          <button type="button" onClick={stampNow} style={secondaryBtnStyle}>
            標記為現在
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            style={canSubmit ? primaryBtnStyle : primaryBtnDisabledStyle}
          >
            {busy ? "送出中…" : "送出 Response"}
          </button>
          {!trioComplete && (
            <p style={{ margin: 0, fontSize: 13, color: colors.textDim }}>
              請完成驗證三件套（照片、定位、拍攝時間）後再送出。定位須在香港範圍內。
            </p>
          )}
        </form>
      )}
      {error && <p style={{ color: colors.dangerSoft, fontSize: 14 }}>{error}</p>}
      {ok && (
        <p style={{ color: colors.success, fontSize: 14 }}>
          {ok}{" "}
          <Link href="/confirm" style={{ color: colors.link }}>
            到待確認
          </Link>
        </p>
      )}
      </RequireAuth>
    </AppShell>
  );
}
