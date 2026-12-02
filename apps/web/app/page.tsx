"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { AppShell } from "../components/AppShell";
import { colors } from "../lib/ui";

const PATHS = [
  {
    href: "/ask",
    title: "發出 Request",
    desc: "付出點數，懸賞你想知道的現場情況。",
  },
  {
    href: "/questions?status=open",
    title: "送出 Response",
    desc: "人在現場？挑一則開放提問，用照片、定位和拍攝時間回應。",
  },
  {
    href: "/questions",
    title: "進入公海",
    desc: "瀏覽倒數中的問題與過期免費參考。",
  },
] as const;

export default function HomePage() {
  return (
    <AppShell title="Live">
      <p
        style={{
          margin: "0 0 6px",
          fontSize: "1.1rem",
          fontWeight: 700,
          color: colors.text,
          lineHeight: 1.45,
        }}
      >
        用 Request 與 Response，取得最即時的現場消息
      </p>
      <p
        style={{
          color: colors.textMuted,
          marginTop: 0,
          fontSize: 14,
          lineHeight: 1.6,
        }}
      >
        人在現場的人回應你的提問。先在香港推出，不限單一場景。回答須附現場照片、位置與拍攝時間；經 1
        人確認後才發點。虛假回答會被扣評分，並影響日後使用。
      </p>
      <section
        style={{
          marginTop: "1rem",
          display: "grid",
          gap: 12,
        }}
      >
        {PATHS.map((p) => (
          <Link key={p.href + p.title} href={p.href} style={cardLink}>
            <div style={{ fontSize: "1.05rem", fontWeight: 700, color: colors.text }}>
              {p.title}
            </div>
            <div style={{ marginTop: 6, fontSize: 14, color: colors.textMuted }}>
              {p.desc}
            </div>
          </Link>
        ))}
      </section>
      <p
        style={{
          marginTop: "1.75rem",
          fontSize: 11,
          color: colors.textDim,
          lineHeight: 1.5,
        }}
      >
        公海有效 1 小時；過期未獲回答會全額退點。尚未上架 App Store 或 Google
        Play。演示身分可用 A／B／C 走完「提問 → 回答 → 確認」。
      </p>
    </AppShell>
  );
}

const cardLink: CSSProperties = {
  display: "block",
  padding: "1.1rem 1.15rem",
  borderRadius: 12,
  background: colors.panel,
  border: `1px solid ${colors.border}`,
  textDecoration: "none",
  minHeight: 44,
};
