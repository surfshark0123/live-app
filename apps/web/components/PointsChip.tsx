import type { CSSProperties } from "react";
import { colors } from "../lib/ui";

type Size = "sm" | "md" | "lg";

const SIZE: Record<Size, CSSProperties> = {
  sm: { fontSize: 12, padding: "4px 10px" },
  md: { fontSize: 14, padding: "6px 12px" },
  lg: { fontSize: "1.75rem", padding: "12px 16px", fontWeight: 700 },
};

export function PointsChip({
  points,
  label,
  size = "md",
  emphasize,
}: {
  points: number | string;
  /** Optional prefix, e.g. 「將扣除」or「懸賞」 */
  label?: string;
  size?: Size;
  /** Highlight refund / success */
  emphasize?: "success" | "amber" | "neutral";
}) {
  const tone =
    emphasize === "success"
      ? colors.success
      : emphasize === "amber"
        ? colors.amber
        : colors.text;

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        gap: 4,
        borderRadius: size === "lg" ? 14 : 999,
        border: `1px solid ${colors.border}`,
        background: colors.panel,
        color: tone,
        fontVariantNumeric: "tabular-nums",
        boxShadow: colors.shadowSoft,
        ...SIZE[size],
      }}
    >
      {label && (
        <span
          style={{
            fontSize: size === "lg" ? 14 : 12,
            fontWeight: 500,
            color: colors.textMuted,
          }}
        >
          {label}
        </span>
      )}
      <span style={{ fontWeight: size === "lg" ? 700 : 600 }}>
        {typeof points === "number" ? points : points}
      </span>
      <span
        style={{
          fontSize: size === "lg" ? 14 : 11,
          fontWeight: 500,
          color: colors.textMuted,
        }}
      >
        點
      </span>
    </span>
  );
}
