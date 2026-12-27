import type { Item } from "@sb/shared";

/** A ready save has an error if only a part of it can be searched, which can change. */
export function canRetry({ status, error }: Pick<Item, "status" | "error">) {
  return status === "failed" || (status === "ready" && error !== null);
}
