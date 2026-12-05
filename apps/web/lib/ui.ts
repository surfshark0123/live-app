import type { CSSProperties } from "react";

/** Light Airbnb-like visual language for Live (not Airbnb brand assets). */
export const colors = {
  bg: "#f7f7f7",
  panel: "#ffffff",
  panelAlt: "#f0f0f0",
  border: "#dddddd",
  borderSoft: "#ebebeb",
  text: "#222222",
  textMuted: "#717171",
  textDim: "#b0b0b0",
  link: "#222222",
  action: "#FF385C",
  actionHover: "#E31C5F",
  actionText: "#ffffff",
  success: "#008a05",
  successStrong: "#008a05",
  successOn: "#ffffff",
  successBg: "#eaf7ea",
  successBorder: "#b7e0b8",
  amber: "#b54808",
  amberBg: "#fff4e5",
  amberBorder: "#f5d0a9",
  dangerSoft: "#c13515",
  dangerBg: "#fef2f0",
  dangerBorder: "#f5c4b8",
  disabledBg: "#dddddd",
  shadow: "0 6px 16px rgba(0,0,0,0.12)",
  shadowSoft: "0 2px 8px rgba(0,0,0,0.08)",
  overlay: "rgba(0,0,0,0.45)",
} as const;

export const fieldStyle: CSSProperties = {
  display: "block",
  marginTop: 6,
  width: "100%",
  padding: "12px 14px",
  borderRadius: 12,
  border: `1px solid ${colors.border}`,
  background: colors.panel,
  color: colors.text,
  boxSizing: "border-box",
  fontSize: 16,
  minHeight: 44,
};

export const primaryBtnStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 48,
  padding: "12px 18px",
  borderRadius: 12,
  border: "none",
  background: colors.action,
  color: colors.actionText,
  fontWeight: 600,
  fontSize: 15,
  cursor: "pointer",
  textDecoration: "none",
  boxSizing: "border-box",
};

export const primaryBtnDisabledStyle: CSSProperties = {
  ...primaryBtnStyle,
  background: colors.disabledBg,
  color: colors.textMuted,
  cursor: "not-allowed",
};

export const secondaryBtnStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 44,
  padding: "10px 14px",
  borderRadius: 12,
  border: `1px solid ${colors.border}`,
  background: colors.panel,
  color: colors.text,
  fontSize: 14,
  fontWeight: 500,
  cursor: "pointer",
  textDecoration: "none",
  boxSizing: "border-box",
};

export const confirmBtnStyle: CSSProperties = {
  ...primaryBtnStyle,
  background: colors.successStrong,
  color: colors.successOn,
};

export const cardStyle: CSSProperties = {
  padding: "12px 14px",
  borderRadius: 16,
  border: `1px solid ${colors.borderSoft}`,
  background: colors.panel,
  boxShadow: colors.shadowSoft,
};

export const panelStyle: CSSProperties = {
  padding: "16px 18px",
  borderRadius: 16,
  border: `1px solid ${colors.borderSoft}`,
  background: colors.panel,
  boxShadow: colors.shadowSoft,
};

/** Amber when TTL under 10 minutes or expired; otherwise success green for active countdown. */
export function countdownColor(msRemaining: number, expired: boolean): string {
  if (expired || msRemaining <= 0) return colors.amber;
  if (msRemaining < 10 * 60 * 1000) return colors.amber;
  return colors.success;
}

export const tabularNums: CSSProperties = {
  fontVariantNumeric: "tabular-nums",
};

/** Tasteful category placeholder (never a third-party listing photo). */
const PLACEHOLDER_PALETTES = [
  ["#FF385C", "#FF8A9B"],
  ["#E61E4D", "#FFB4C0"],
  ["#914669", "#D4A5B8"],
  ["#00A699", "#7FDED6"],
  ["#FC642D", "#FFB088"],
  ["#484848", "#A0A0A0"],
  ["#6B5B95", "#B8A9D4"],
  ["#2C5F2D", "#97BC62"],
] as const;

export function placeholderPalette(seed: string): readonly [string, string] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PLACEHOLDER_PALETTES[h % PLACEHOLDER_PALETTES.length];
}

export function venueLetter(venue?: string, topic?: string): string {
  const raw = (venue || topic || "L").trim();
  return raw.charAt(0).toUpperCase() || "L";
}

export function displayVenue(venue?: string): string {
  if (!venue) return "";
  return venue === "hk_disneyland" ? "香港迪士尼樂園（演示）" : venue;
}

export function displayTopic(topic?: string): string {
  if (!topic || topic === "crowd_level") return "現場情況";
  return topic;
}
