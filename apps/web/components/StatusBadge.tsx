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
    background: "#1e3a5f",
    color: colors.link,
    border: `1px solid #2a5080`,
  },
  answered: {
    background: "#1a3d2a",
    color: colors.success,
    border: `1px solid #2a5a3a`,
  },
  expired: {
    background: "#3a2a1a",
    color: colors.amber,
    border: `1px solid #5a4030`,
  },
  refunded: {
    background: "#1a3d2a",
    color: colors.success,
    border: `1px solid #2a5a3a`,
  },
  pending_confirmation: {
    background: "#2a2a1a",
    color: "#f0d080",
    border: `1px solid #4a4030`,
  },
  confirmed: {
    background: "#1a3d2a",
    color: colors.success,
    border: `1px solid #2a5a3a`,
  },
  rejected: {
    background: "#3a1a1a",
    color: colors.dangerSoft,
    border: `1px solid #5a3030`,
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
        padding: "2px 8px",
        borderRadius: 999,
        lineHeight: 1.4,
        ...style,
      }}
    >
      {text}
    </span>
  );
}
