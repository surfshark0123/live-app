import type { CSSProperties } from "react";
import { URGENCY_NAMES } from "../lib/api";
import { colors } from "../lib/ui";

const ORDER = ["low", "normal", "high", "critical"] as const;

export function UrgencySelector({
  value,
  onChange,
  prices,
}: {
  value: string;
  onChange: (urgency: string) => void;
  /** Live prices from /v1/config/points — never hardcode as product truth. */
  prices: Record<string, number> | null;
}) {
  return (
    <fieldset style={{ border: "none", margin: 0, padding: 0 }}>
      <legend
        style={{
          fontSize: 13,
          color: colors.textMuted,
          marginBottom: 8,
          padding: 0,
        }}
      >
        緊急程度
      </legend>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 8,
        }}
      >
        {ORDER.map((key) => {
          const selected = value === key;
          const n = prices?.[key];
          const name = URGENCY_NAMES[key] ?? key;
          const label =
            n != null ? `${name} · 懸賞 ${n} 點` : `${name} · 懸賞 N 點`;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              aria-pressed={selected}
              style={{
                ...cardBtn,
                borderColor: selected ? colors.action : colors.border,
                background: selected ? "#1e3a5f" : colors.panelAlt,
                boxShadow: selected
                  ? `0 0 0 1px ${colors.action}`
                  : undefined,
              }}
            >
              <div
                style={{
                  fontWeight: 700,
                  fontSize: "1.05rem",
                  color: colors.text,
                }}
              >
                {name}
              </div>
              <div
                style={{
                  marginTop: 4,
                  fontSize: 13,
                  color: selected ? colors.link : colors.textMuted,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {label}
              </div>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

const cardBtn: CSSProperties = {
  textAlign: "left",
  padding: "12px 14px",
  borderRadius: 12,
  border: `1px solid ${colors.border}`,
  cursor: "pointer",
  minHeight: 64,
};
