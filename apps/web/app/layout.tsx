import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Live",
  description: "用 Request 與 Response，取得最即時的現場消息",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body
        style={{
          margin: 0,
          fontFamily:
            '"Noto Sans TC", "PingFang HK", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif',
          background: "#0f1419",
          color: "#e7ecf3",
          minHeight: "100vh",
        }}
      >
        <style>{`
          *, *::before, *::after { box-sizing: border-box; }
          input, select, textarea, button { font-size: 16px; font-family: inherit; }
          button, a { -webkit-tap-highlight-color: transparent; }
        `}</style>
        {children}
      </body>
    </html>
  );
}
