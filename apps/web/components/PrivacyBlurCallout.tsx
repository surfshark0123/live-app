import { colors } from "../lib/ui";

export function PrivacyBlurCallout({
  compact,
}: {
  compact?: boolean;
}) {
  if (compact) {
    return (
      <span
        style={{
          display: "inline-block",
          fontSize: 12,
          color: colors.text,
          background: colors.panelAlt,
          border: `1px solid ${colors.border}`,
          borderRadius: 999,
          padding: "2px 8px",
        }}
      >
        已套用臉模糊
      </span>
    );
  }
  return (
    <div
      role="note"
      style={{
        padding: "12px 14px",
        borderRadius: 12,
        border: `1px solid ${colors.borderSoft}`,
        background: colors.panelAlt,
        color: colors.textMuted,
        fontSize: 13,
        lineHeight: 1.55,
      }}
    >
      <strong style={{ color: colors.text, fontWeight: 600 }}>隱私提示：</strong>
      請確保路人臉已模糊（保護他人隱私）。
    </div>
  );
}
