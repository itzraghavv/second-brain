"use client";

import { ApiClient, ApiError } from "@sb/shared";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

const api = new ApiClient();

/** Asks once before deleting, because a deleted save can't be brought back. */
export function DeleteButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [pending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      try {
        await api.deleteItem(id);
      } catch (error) {
        // Already gone, for example deleted in another tab.
        if (!(error instanceof ApiError && error.code === "not_found")) {
          setFailure("Couldn't delete it. Try again.");
          return;
        }
      }
      router.refresh();
    });
  }

  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        aria-label={`Delete ${name}`}
        className="button button-quiet"
      >
        Delete
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {failure && (
        <p role="alert" className="text-danger text-sm">
          {failure}
        </p>
      )}
      <button
        type="button"
        autoFocus
        onClick={remove}
        disabled={pending}
        aria-label={`Yes, delete ${name}`}
        className="button button-quiet text-danger"
      >
        {pending ? "Deleting…" : "Yes, delete"}
      </button>
      <button
        type="button"
        onClick={() => setAsking(false)}
        disabled={pending}
        className="button button-quiet"
      >
        Keep
      </button>
    </div>
  );
}
