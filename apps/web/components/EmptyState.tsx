import Link from "next/link";
import type { ReactNode } from "react";
import { colors, primaryBtnStyle, secondaryBtnStyle } from "../lib/ui";

export function EmptyState({
  message,
  ctaHref,
  ctaLabel,
  children,
  primaryCta,
}: {
  message: string;
  ctaHref?: string;
  ctaLabel?: string;
  children?: ReactNode;
  primaryCta?: boolean;
}) {
  return (
    <div
      style={{
        padding: "2rem 1.25rem",
        borderRadius: 16,
        border: `1px dashed ${colors.border}`,
        background: colors.panel,
        textAlign: "center",
      }}
    >
      <p
        style={{
          margin: 0,
          fontSize: 15,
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
            ...(primaryCta ? primaryBtnStyle : secondaryBtnStyle),
            marginTop: 16,
            display: "inline-flex",
          }}
        >
          {ctaLabel}
        </Link>
      )}
    </div>
  );
}
