"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "../../components/AppShell";
import { AuthForm } from "../../components/AuthForm";

function LoginInner() {
  const params = useSearchParams();
  const returnTo = params.get("returnTo") || "/";
  const error = params.get("error");
  return (
    <AppShell title="登入" hideTitle>
      {error && (
        <p style={{ color: "#c13515", fontSize: 13, textAlign: "center", marginBottom: 12 }}>
          社群登入失敗，請改用電郵或稍後再試。
        </p>
      )}
      <AuthForm mode="login" returnTo={returnTo} />
    </AppShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<AppShell title="登入"><p>載入中…</p></AppShell>}>
      <LoginInner />
    </Suspense>
  );
}
