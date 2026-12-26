"use client";

import { ApiClient } from "@sb/shared";
import { ConfirmButton } from "@/components/confirm-button";

const api = new ApiClient();

export function RevokeButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      label="Revoke"
      pendingLabel="Revoking…"
      name={name}
      action={() => api.revokeToken(id)}
    />
  );
}
