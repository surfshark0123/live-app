"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "../../components/AppShell";
import { AuthForm } from "../../components/AuthForm";

function RegisterInner() {
  const params = useSearchParams();
  const returnTo = params.get("returnTo") || "/";
  return (
    <AppShell title="註冊" hideTitle>
      <AuthForm mode="register" returnTo={returnTo} />
    </AppShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<AppShell title="註冊"><p>載入中…</p></AppShell>}>
      <RegisterInner />
    </Suspense>
  );
}
