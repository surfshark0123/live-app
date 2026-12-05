import { colors } from "../lib/ui";

export type TrioState = {
  photo: boolean;
  location: boolean;
  time: boolean;
};

const ITEMS: { key: keyof TrioState; label: string }[] = [
  { key: "photo", label: "現場照片" },
  { key: "location", label: "定位" },
  { key: "time", label: "拍攝時間" },
];

export function VerificationTrioProgress({ state }: { state: TrioState }) {
  const done = ITEMS.filter((i) => state[i.key]).length;
  return (
    <div
      style={{
        padding: "14px 16px",
        borderRadius: 16,
        border: `1px solid ${colors.borderSoft}`,
        background: colors.panel,
        boxShadow: colors.shadowSoft,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          marginBottom: 10,
        }}
      >
        <span style={{ fontSize: 14, fontWeight: 600, color: colors.text }}>
          驗證三件套
        </span>
        <span
          style={{
            fontSize: 13,
            color: done === 3 ? colors.success : colors.textMuted,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {done}／3
        </span>
      </div>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
        {ITEMS.map((item) => {
          const ok = state[item.key];
          return (
            <li
              key={item.key}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                fontSize: 14,
                color: ok ? colors.success : colors.textMuted,
              }}
            >
              <span
                aria-hidden
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 999,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 700,
                  background: ok ? colors.successBg : colors.panelAlt,
                  border: `1px solid ${ok ? colors.successBorder : colors.border}`,
                  color: ok ? colors.success : colors.textDim,
                  flexShrink: 0,
                }}
              >
                {ok ? "✓" : "·"}
              </span>
              {item.label}
              <span style={{ fontSize: 12, color: colors.textDim }}>
                {ok ? "已完成" : "未完成"}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function trioComplete(state: TrioState): boolean {
  return state.photo && state.location && state.time;
}
