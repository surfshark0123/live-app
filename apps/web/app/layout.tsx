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
            'system-ui, -apple-system, "Noto Sans TC", "PingFang HK", "PingFang TC", "Microsoft JhengHei", sans-serif',
          background: "#f7f7f7",
          color: "#222222",
          minHeight: "100vh",
        }}
      >
        <style>{`
          *, *::before, *::after { box-sizing: border-box; }
          html, body { max-width: 100%; overflow-x: hidden; }
          input, select, textarea, button { font-size: 16px; font-family: inherit; }
          button, a { -webkit-tap-highlight-color: transparent; }
          img { max-width: 100%; }
        `}</style>
        {children}
      </body>
    </html>
  );
}
