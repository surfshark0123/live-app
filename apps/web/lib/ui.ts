import type { CSSProperties } from "react";

/** Shared dark navy / slate theme tokens (Designer v1). */
export const colors = {
  bg: "#0f1419",
  panel: "#1a2332",
  panelAlt: "#121a24",
  border: "#2a3a52",
  text: "#e7ecf3",
  textMuted: "#b6c2d4",
  textDim: "#8b9bb4",
  link: "#9ecbff",
  action: "#3b82f6",
  actionText: "#fff",
  success: "#8dffb0",
  successStrong: "#22c55e",
  successOn: "#04140a",
  amber: "#ffb086",
  dangerSoft: "#ff8a8a",
  disabledBg: "#243044",
} as const;

export const fieldStyle: CSSProperties = {
  display: "block",
  marginTop: 6,
  width: "100%",
  padding: "8px 10px",
  borderRadius: 8,
  border: `1px solid ${colors.border}`,
  background: colors.panelAlt,
  color: colors.text,
  boxSizing: "border-box",
};

export const primaryBtnStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 44,
  padding: "10px 16px",
  borderRadius: 10,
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
  color: colors.textDim,
  cursor: "not-allowed",
};

export const secondaryBtnStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 40,
  padding: "8px 12px",
  borderRadius: 8,
  border: `1px solid ${colors.border}`,
  background: colors.panel,
  color: colors.textMuted,
  fontSize: 13,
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
  borderRadius: 12,
  border: `1px solid ${colors.border}`,
  background: colors.panel,
};

export const panelStyle: CSSProperties = {
  padding: "14px 16px",
  borderRadius: 12,
  border: `1px solid ${colors.border}`,
  background: colors.panel,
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
