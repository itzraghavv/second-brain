"use client";

import { ApiClient } from "@sb/shared";
import { ConfirmButton } from "@/components/confirm-button";

const api = new ApiClient();

export function DeleteButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      label="Delete"
      pendingLabel="Deleting…"
      name={name}
      action={() => api.deleteItem(id)}
    />
  );
}
