import type { ReactNode } from "react";
import { colors } from "../lib/ui";

export function BlockedBanner({
  children,
  tone = "warning",
}: {
  children: ReactNode;
  tone?: "warning" | "info";
}) {
  const border = tone === "warning" ? colors.amberBorder : colors.border;
  const bg = tone === "warning" ? colors.amberBg : colors.panelAlt;
  return (
    <div
      role="status"
      style={{
        padding: "12px 14px",
        borderRadius: 12,
        border: `1px solid ${border}`,
        background: bg,
        color: tone === "warning" ? colors.amber : colors.textMuted,
        fontSize: 14,
        lineHeight: 1.5,
        marginTop: 10,
      }}
    >
      {children}
    </div>
  );
}
