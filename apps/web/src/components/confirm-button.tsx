"use client";

import { ApiError } from "@sb/shared";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/** Asks once before doing something that can't be undone, then reloads the page's data. */
export function ConfirmButton({
  label,
  pendingLabel,
  name,
  action,
  leaveTo,
}: {
  /** What it does, such as "Delete". */
  label: string;
  pendingLabel: string;
  /** What it does it to, for screen readers. */
  name: string;
  action: () => Promise<void>;
  /** The page to go to afterwards, if this one is about what was removed. */
  leaveTo?: "/";
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const verb = label.toLowerCase();

  function confirm() {
    startTransition(async () => {
      try {
        await action();
      } catch (error) {
        // Already gone, for example removed in another tab.
        if (!(error instanceof ApiError && error.code === "not_found")) {
          setFailed(true);
          return;
        }
      }
      if (leaveTo) router.replace(leaveTo);
      router.refresh();
    });
  }

  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        aria-label={`${label} ${name}`}
        className="button button-quiet"
      >
        {label}
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {failed && (
        <p role="alert" className="text-danger text-sm">
          Couldn&apos;t {verb} it. Try again.
        </p>
      )}
      <button
        type="button"
        autoFocus
        onClick={confirm}
        disabled={pending}
        aria-label={`Yes, ${verb} ${name}`}
        className="button button-quiet text-danger"
      >
        {pending ? pendingLabel : `Yes, ${verb}`}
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
