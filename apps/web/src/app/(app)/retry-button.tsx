"use client";

import { ApiClient, ApiError } from "@sb/shared";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

const api = new ApiClient();

/** Queues a failed save again, and reloads the list. */
export function RetryButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  function retry() {
    setFailed(false);
    startTransition(async () => {
      try {
        await api.retryItem(id);
      } catch (error) {
        // Deleted in another tab: reloading the list removes it here too.
        if (!(error instanceof ApiError && error.code === "not_found")) {
          setFailed(true);
          return;
        }
      }
      router.refresh();
    });
  }

  return (
    <>
      {failed && (
        <p role="alert" className="text-danger text-sm">
          Couldn&apos;t retry it. Try again.
        </p>
      )}
      <button
        type="button"
        onClick={retry}
        disabled={pending}
        aria-label={`Retry ${name}`}
        className="button button-quiet"
      >
        {pending ? "Retrying…" : "Retry"}
      </button>
    </>
  );
}
