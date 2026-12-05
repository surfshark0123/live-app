import type { CSSProperties } from "react";
import { colors } from "../lib/ui";

export type StatusKind =
  | "open"
  | "answered"
  | "expired"
  | "refunded"
  | "pending_confirmation"
  | "confirmed"
  | "rejected"
  | string;

const LABELS: Record<string, string> = {
  open: "進行中",
  answered: "已回答",
  expired: "已過期",
  refunded: "已退點",
  pending_confirmation: "待確認",
  confirmed: "經 1 人確認",
  rejected: "虛假／已拒絕",
};

const STYLES: Record<string, CSSProperties> = {
  open: {
    background: "rgba(255,255,255,0.92)",
    color: colors.text,
    border: `1px solid ${colors.border}`,
  },
  answered: {
    background: colors.successBg,
    color: colors.success,
    border: `1px solid ${colors.successBorder}`,
  },
  expired: {
    background: colors.amberBg,
    color: colors.amber,
    border: `1px solid ${colors.amberBorder}`,
  },
  refunded: {
    background: colors.successBg,
    color: colors.success,
    border: `1px solid ${colors.successBorder}`,
  },
  pending_confirmation: {
    background: colors.amberBg,
    color: colors.amber,
    border: `1px solid ${colors.amberBorder}`,
  },
  confirmed: {
    background: colors.successBg,
    color: colors.success,
    border: `1px solid ${colors.successBorder}`,
  },
  rejected: {
    background: colors.dangerBg,
    color: colors.dangerSoft,
    border: `1px solid ${colors.dangerBorder}`,
  },
};

const fallback: CSSProperties = {
  background: colors.panelAlt,
  color: colors.textMuted,
  border: `1px solid ${colors.border}`,
};

export function StatusBadge({
  status,
  label,
}: {
  status: StatusKind;
  label?: string;
}) {
  const text = label ?? LABELS[status] ?? status;
  const style = STYLES[status] ?? fallback;
  return (
    <span
      style={{
        display: "inline-block",
        fontSize: 12,
        fontWeight: 600,
        padding: "4px 10px",
        borderRadius: 999,
        lineHeight: 1.4,
        boxShadow: "0 1px 4px rgba(0,0,0,0.08)",
        ...style,
      }}
    >
      {text}
    </span>
  );
}
