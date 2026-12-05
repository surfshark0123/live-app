"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { apiFetch, getStoredUserId, type MeDto } from "../lib/api";
import { colors } from "../lib/ui";
import { PointsChip } from "./PointsChip";

const TABS = [
  { href: "/", label: "探索", match: (p: string) => p === "/" },
  { href: "/ask", label: "發問", match: (p: string) => p.startsWith("/ask") },
  {
    href: "/confirm",
    label: "待確認",
    match: (p: string) => p.startsWith("/confirm"),
  },
  {
    href: "/ledger",
    label: "帳本",
    match: (p: string) => p.startsWith("/ledger"),
  },
  {
    href: "/points",
    label: "帳戶",
    match: (p: string) => p.startsWith("/points"),
  },
] as const;

export function AppShell({
  children,
  title,
  hideTitle,
}: {
  children: ReactNode;
  title?: string;
  hideTitle?: boolean;
}) {
  const pathname = usePathname() || "/";
  const [userId, setUserId] = useState("");
  const [me, setMe] = useState<MeDto | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setUserId(getStoredUserId());
    setHydrated(true);
    const tick = window.setInterval(() => setUserId(getStoredUserId()), 1500);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!userId) {
      setMe(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch<MeDto>("/v1/users/me", { userId });
        if (!cancelled) setMe(data);
      } catch {
        if (!cancelled) setMe(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return (
    <div
      style={{
        maxWidth: 1080,
        margin: "0 auto",
        minHeight: "100vh",
        paddingBottom: "calc(72px + env(safe-area-inset-bottom, 0px))",
        background: colors.bg,
      }}
    >
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 40,
          background: "rgba(255,255,255,0.92)",
          backdropFilter: "blur(12px)",
          borderBottom: `1px solid ${colors.borderSoft}`,
          padding:
            "calc(10px + env(safe-area-inset-top, 0px)) 16px 10px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            maxWidth: 1080,
            margin: "0 auto",
          }}
        >
          <Link
            href="/"
            style={{
              textDecoration: "none",
              color: colors.text,
              display: "flex",
              flexDirection: "column",
              gap: 0,
              minHeight: 44,
              justifyContent: "center",
            }}
          >
            <span
              style={{
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: "-0.03em",
                lineHeight: 1.1,
              }}
            >
              Live
            </span>
            <span style={{ fontSize: 11, color: colors.textMuted, fontWeight: 500 }}>
              香港 · Request & Response
            </span>
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {me ? (
              <Link href="/points" style={{ textDecoration: "none" }}>
                <PointsChip points={me.pointsBalance} label="餘額" size="sm" />
              </Link>
            ) : hydrated ? (
              <Link
                href="/points"
                style={{
                  ...chipLink,
                  border: `1px solid ${colors.border}`,
                }}
              >
                建立身分
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      <main style={{ padding: "16px 16px 24px", maxWidth: 1080, margin: "0 auto" }}>
        {!hideTitle && title && title !== "Live" && (
          <h1
            style={{
              fontSize: "1.35rem",
              margin: "0 0 14px",
              fontWeight: 700,
              letterSpacing: "-0.02em",
            }}
          >
            {title}
          </h1>
        )}
        {children}
      </main>

      {/* Explore shortcut for 公海 when not on home/questions */}
      <nav
        aria-label="主要導覽"
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 50,
          background: colors.panel,
          borderTop: `1px solid ${colors.borderSoft}`,
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
          boxShadow: "0 -4px 16px rgba(0,0,0,0.06)",
        }}
      >
        <div
          style={{
            maxWidth: 1080,
            margin: "0 auto",
            display: "grid",
            gridTemplateColumns: "repeat(5, 1fr)",
            gap: 0,
          }}
        >
          {TABS.map((tab) => {
            const active =
              tab.match(pathname) ||
              (tab.href === "/" && pathname.startsWith("/questions"));
            return (
              <Link
                key={tab.href}
                href={tab.href}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 2,
                  minHeight: 56,
                  padding: "8px 4px",
                  textDecoration: "none",
                  color: active ? colors.action : colors.textMuted,
                  fontSize: 11,
                  fontWeight: active ? 700 : 500,
                }}
              >
                <TabIcon name={tab.label} active={!!active} />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

const chipLink = {
  display: "inline-flex",
  alignItems: "center",
  minHeight: 36,
  padding: "6px 12px",
  borderRadius: 999,
  fontSize: 13,
  fontWeight: 600,
  color: colors.text,
  background: colors.panel,
  textDecoration: "none",
} as const;

function TabIcon({ name, active }: { name: string; active: boolean }) {
  const stroke = active ? colors.action : colors.textMuted;
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke,
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "探索":
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
      );
    case "發問":
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "待確認":
      return (
        <svg {...common}>
          <path d="M9 12l2 2 4-4" />
          <circle cx="12" cy="12" r="9" />
        </svg>
      );
    case "帳本":
      return (
        <svg {...common}>
          <rect x="4" y="5" width="16" height="14" rx="2" />
          <path d="M8 9h8M8 13h5" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 19c1.5-3.5 4-5 7-5s5.5 1.5 7 5" />
        </svg>
      );
  }
}
