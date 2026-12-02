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
          color: colors.link,
          background: "#1e2a3a",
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
        padding: "10px 12px",
        borderRadius: 10,
        border: `1px solid ${colors.border}`,
        background: "#15202e",
        color: colors.textMuted,
        fontSize: 13,
        lineHeight: 1.55,
      }}
    >
      <strong style={{ color: colors.link, fontWeight: 600 }}>隱私提示：</strong>
      請確保路人臉已模糊（保護他人隱私）。
    </div>
  );
}
