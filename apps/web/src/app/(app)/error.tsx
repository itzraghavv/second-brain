"use client";

import { useEffect } from "react";

/** Shown in place of a page that failed to load. */
export default function PageError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="flex flex-col items-start gap-4">
      <p>This page couldn&apos;t load. Your saves are safe.</p>
      <button type="button" onClick={retry} className="button button-secondary">
        Try again
      </button>
    </div>
  );
}
