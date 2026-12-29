import type { Item } from "@sb/shared";

/** What to tell the user about a save, in words that don't need explaining. */
export interface StatusText {
  label: string;
  tone: "working" | "partial" | "problem";
  /** What it means for them, and what happens next. */
  detail: string;
}

const READING: Record<Item["source"], string> = {
  web: "Reading the page",
  x: "Reading the post",
  youtube: "Reading the video",
  note: "Reading the note",
};

/**
 * Null for a save that is done. That is what users expect of a save, so it needs no label.
 * Queued and processing look the same: the difference only matters to the worker.
 */
export function describeStatus({
  status,
  source,
  error,
  note,
}: Pick<Item, "status" | "source" | "error" | "note">): StatusText | null {
  switch (status) {
    case "queued":
    case "processing":
      return error === null || status === "processing"
        ? {
            label: READING[source],
            tone: "working",
            detail: "You can search what’s in it once this is done.",
          }
        : {
            label: "Trying again soon",
            tone: "working",
            detail: `${error} It tries again by itself.`,
          };
    case "ready":
      return error === null
        ? null
        : { label: "Partly searchable", tone: "partial", detail: error };
    case "failed":
      return {
        label: "Couldn’t read it",
        tone: "problem",
        detail: [
          error ?? "Something went wrong.",
          // With a note, a page that can't be read is still ready.
          !note && "Add a note to find it by your own words.",
        ]
          .filter(Boolean)
          .join(" "),
      };
  }
}
