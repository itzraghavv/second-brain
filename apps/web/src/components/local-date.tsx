"use client";

import { useSyncExternalStore } from "react";

const FORMAT: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  year: "numeric",
};

/** "27 Dec 2026", in the reader's own time zone. */
export function formatDate(iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { ...FORMAT, timeZone });
}

/** A date in the reader's time zone. The server doesn't know it, so it starts as UTC. */
export function LocalDate({ iso }: { iso: string }) {
  const text = useSyncExternalStore(
    neverChanges,
    () => formatDate(iso),
    () => formatDate(iso, "UTC"),
  );
  return <time dateTime={iso}>{text}</time>;
}

function neverChanges() {
  return () => {};
}
