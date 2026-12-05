"use client";

import type { CSSProperties } from "react";
import { colors } from "../lib/ui";

export function SearchCapsule({
  value,
  onChange,
  placeholder = "搜尋地點、主題或關鍵字",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div style={wrap}>
      <span aria-hidden style={icon}>
        ⌕
      </span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        style={input}
      />
    </div>
  );
}

const wrap: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  width: "100%",
  minHeight: 48,
  padding: "0 16px",
  borderRadius: 999,
  border: `1px solid ${colors.border}`,
  background: colors.panel,
  boxShadow: colors.shadowSoft,
};

const icon: CSSProperties = {
  fontSize: 18,
  color: colors.text,
  lineHeight: 1,
  flexShrink: 0,
};

const input: CSSProperties = {
  flex: 1,
  border: "none",
  outline: "none",
  background: "transparent",
  color: colors.text,
  fontSize: 16,
  minHeight: 44,
  padding: "8px 0",
  width: "100%",
};
