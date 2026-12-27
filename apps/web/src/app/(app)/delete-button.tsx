"use client";

import { ApiClient } from "@sb/shared";
import { ConfirmButton } from "@/components/confirm-button";

const api = new ApiClient();

export function DeleteButton({
  id,
  name,
  leaveTo,
}: {
  id: string;
  name: string;
  /** Where to go afterwards. Leave it out to stay on the page. */
  leaveTo?: "/";
}) {
  return (
    <ConfirmButton
      label="Delete"
      pendingLabel="Deleting…"
      name={name}
      leaveTo={leaveTo}
      action={() => api.deleteItem(id)}
    />
  );
}
