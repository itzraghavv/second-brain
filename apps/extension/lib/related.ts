import {
  type ApiClient,
  ApiError,
  type Item,
  type RelatedItem,
} from "@sb/shared";

/** How many the popup has room for. */
const SHOWN = 3;
const POLL_MS = 1_000;
/** Most saves are ready within seconds. After this, the popup stops asking. */
const GIVE_UP_MS = 60_000;

export type Related =
  | { kind: "found"; items: RelatedItem[] }
  | { kind: "none" }
  /** The save couldn't be processed. */
  | { kind: "failed" }
  /** Not processed yet. */
  | { kind: "slow" }
  /** The save is gone: most likely merged into an earlier save of the same page. */
  | { kind: "gone" }
  /** The access token was refused, or the user disconnected. */
  | { kind: "disconnected" };

/** Waits until a new save has been processed, then finds the saves closest to it. */
export async function findRelated(
  api: Pick<ApiClient, "getItem" | "getRelatedItems"> | null,
  saved: Pick<Item, "id" | "status">,
  signal: AbortSignal,
): Promise<Related> {
  if (!api) return { kind: "disconnected" };
  const deadline = Date.now() + GIVE_UP_MS;
  let { status } = saved;

  for (;;) {
    try {
      if (status === "queued" || status === "processing") {
        ({ status } = await api.getItem(saved.id));
      }
      if (status === "failed") return { kind: "failed" };
      if (status === "ready") {
        const { items } = await api.getRelatedItems(saved.id);
        return items.length > 0
          ? { kind: "found", items: items.slice(0, SHOWN) }
          : { kind: "none" };
      }
    } catch (error) {
      const end = endOf(error);
      if (end) return end;
    }
    if (signal.aborted || Date.now() >= deadline) return { kind: "slow" };
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** What an error means for good, or null if asking again may help. */
function endOf(error: unknown): Related | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 404) return { kind: "gone" };
  if (error.status === 401) return { kind: "disconnected" };
  return null;
}
