"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { fetchMe, loginPath, type MeDto } from "../lib/api";
import { colors } from "../lib/ui";

export function RequireAuth({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const [me, setMe] = useState<MeDto | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const user = await fetchMe();
      if (cancelled) return;
      setMe(user);
      if (!user || user.accountKind === "anonymous") {
        router.replace(loginPath(pathname));
        return;
      }
      if (user.emailVerified === false) {
        const qs = new URLSearchParams({
          returnTo: pathname,
          email: user.email ?? "",
        });
        router.replace(`/verify-email?${qs}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  if (me === undefined) {
    return (
      fallback ?? (
        <p style={{ color: colors.textMuted, fontSize: 14, padding: 24 }}>
          載入中…
        </p>
      )
    );
  }
  if (!me || me.accountKind === "anonymous") {
    return (
      fallback ?? (
        <p style={{ color: colors.textMuted, fontSize: 14, padding: 24 }}>
          請先登入…
        </p>
      )
    );
  }
  if (me.emailVerified === false) {
    return (
      fallback ?? (
        <p style={{ color: colors.textMuted, fontSize: 14, padding: 24 }}>
          請先完成電郵驗證…
        </p>
      )
    );
  }
  return <>{children}</>;
}
