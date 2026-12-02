import type { ReactNode } from "react";
import { colors } from "../lib/ui";

export function BlockedBanner({
  children,
  tone = "warning",
}: {
  children: ReactNode;
  tone?: "warning" | "info";
}) {
  const border =
    tone === "warning" ? colors.amber : colors.link;
  const bg = tone === "warning" ? "#2a2218" : "#1a2332";
  return (
    <div
      role="status"
      style={{
        padding: "10px 12px",
        borderRadius: 10,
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
