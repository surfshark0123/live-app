import Link from "next/link";
import type { ReactNode } from "react";
import { colors, secondaryBtnStyle } from "../lib/ui";

export function EmptyState({
  message,
  ctaHref,
  ctaLabel,
  children,
}: {
  message: string;
  ctaHref?: string;
  ctaLabel?: string;
  children?: ReactNode;
}) {
  return (
    <div
      style={{
        padding: "1.25rem 1rem",
        borderRadius: 12,
        border: `1px dashed ${colors.border}`,
        background: colors.panelAlt,
        textAlign: "center",
      }}
    >
      <p
        style={{
          margin: 0,
          fontSize: 14,
          color: colors.textMuted,
          lineHeight: 1.6,
        }}
      >
        {message}
      </p>
      {children}
      {ctaHref && ctaLabel && (
        <Link
          href={ctaHref}
          style={{
            ...secondaryBtnStyle,
            marginTop: 12,
            display: "inline-flex",
            color: colors.link,
          }}
        >
          {ctaLabel}
        </Link>
      )}
    </div>
  );
}
