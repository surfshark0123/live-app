"use client";

import { ProfilePanel } from "./ProfilePanel";
import type { MeDto } from "../lib/api";

/** @deprecated Prefer ProfilePanel — kept for transitional imports. */
export function IdentityPanel({
  userId: _userId,
  me,
  onUserChange,
}: {
  userId: string;
  me: MeDto | null;
  onUserChange: (id: string) => void;
}) {
  return (
    <ProfilePanel
      me={me}
      onChange={(next) => {
        onUserChange(next?.id ?? "");
      }}
    />
  );
}
