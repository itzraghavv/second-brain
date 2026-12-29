import "server-only";
import { canonicalizeUrl, detectSource, videoMomentUrl } from "@sb/core";
import {
  MAX_URL_LENGTH,
  type Item,
  type ItemDetail,
  type ItemPage,
  type ItemStatus,
  type ListItems,
  type RelatedItems,
  type SaveItem,
  type SaveItemResult,
  type UpdateItem,
} from "@sb/shared";
import { RequestError } from "./api";
import type { Auth } from "./auth";
import { decodeCursor, encodeCursor } from "./cursor";

// Every query filters by user_id, even though row-level security does so too: requests
// with an extension token use a client that skips row-level security.

const ITEM_COLUMNS =
  "id, source, status, url, title, author, site, note, selection_text, tags, error, saved_at, last_opened_at";

/** The most related saves to return. The extension's popup shows the first 3. */
const MAX_RELATED = 5;
/**
 * Saves less similar than this aren't called related. A starting value for
 * text-embedding-3-small: tune it on real saves, and for each model. Others, such as
 * Gemini's, can put unrelated texts closer together.
 */
const MIN_SIMILARITY = 0.35;

const CHECK_VIOLATION = "23514";

export interface ItemCounts {
  /** Queued, or being processed right now. */
  waiting: number;
  failed: number;
  ready: number;
}

export async function saveItem(
  auth: Auth,
  input: SaveItem,
): Promise<SaveItemResult> {
  const { db, userId } = auth;
  const canonicalUrl = input.url ? canonicalizeUrl(input.url) : null;
  if (canonicalUrl && canonicalUrl.length > MAX_URL_LENGTH) {
    throw new RequestError(
      "bad_request",
      "That web address is too long to save.",
    );
  }

  const { data, error } = await db
    .rpc("save_item", {
      p_user_id: userId,
      p_source: input.url ? detectSource(input.url) : "note",
      p_url: input.url,
      p_canonical_url: canonicalUrl ?? undefined,
      p_title: isPlaceholder(input) ? undefined : input.title,
      p_author: input.author,
      p_captured_text: input.capturedText,
      p_selection: input.selection,
      p_note: input.note,
      p_tags: input.tags,
    })
    .single();
  if (error) throw error;

  return {
    item: await getListedItem(auth, data.item_id),
    duplicate: data.duplicate,
  };
}

/** YouTube names the tab after itself until the video has loaded. The worker finds the title. */
function isPlaceholder({ url, title }: SaveItem): boolean {
  return title === "YouTube" && !!url && detectSource(url) === "youtube";
}

export async function listItems(
  { db, userId }: Auth,
  { source, status, tag, opened, cursor, limit }: ListItems,
): Promise<ItemPage> {
  let query = db.from("items").select(ITEM_COLUMNS).eq("user_id", userId);

  if (source) query = query.eq("source", source);
  if (status) query = query.eq("status", status);
  if (tag) query = query.contains("tags", [tag]);
  if (opened === true) query = query.not("last_opened_at", "is", null);
  if (opened === false) query = query.is("last_opened_at", null);
  if (cursor) {
    const after = decodeCursor(cursor);
    if (!after) throw new RequestError("bad_request", "Unknown page.");
    query = query.or(
      `saved_at.lt."${after.savedAt}",and(saved_at.eq."${after.savedAt}",id.lt.${after.id})`,
    );
  }

  // One more than asked for, to learn whether there is a next page.
  const { data, error } = await query
    .order("saved_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);
  if (error) throw error;

  const items = data.slice(0, limit).map(toItem);
  const last = items.at(-1);
  return {
    items,
    nextCursor: data.length > limit && last ? encodeCursor(last) : null,
  };
}

export async function getItem(
  { db, userId }: Auth,
  id: string,
): Promise<ItemDetail> {
  const { data, error } = await db
    .from("items")
    .select(`${ITEM_COLUMNS}, chunks(count)`)
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw notFound();
  return { ...toItem(data), chunkCount: data.chunks[0]?.count ?? 0 };
}

/** The saves closest in meaning, closest first. None if the save has no embedding yet. */
export async function getRelatedItems(
  { db, userId }: Auth,
  id: string,
): Promise<RelatedItems> {
  // related_items goes by the owner of the save it is given, so check that first.
  const own = await db
    .from("items")
    .select("id")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (own.error) throw own.error;
  if (!own.data) throw notFound();

  const closest = await db.rpc("related_items", {
    p_item_id: id,
    p_limit: MAX_RELATED,
  });
  if (closest.error) throw closest.error;
  const related = closest.data.filter(
    ({ similarity }) => similarity >= MIN_SIMILARITY,
  );
  if (related.length === 0) return { items: [] };

  const { data, error } = await db
    .from("items")
    .select(ITEM_COLUMNS)
    .eq("user_id", userId)
    .in(
      "id",
      related.map((row) => row.item_id),
    );
  if (error) throw error;
  const rows = new Map(data.map((row) => [row.id, row]));
  return {
    items: related.flatMap(({ item_id, similarity }) => {
      const row = rows.get(item_id);
      return row ? [{ ...toItem(row), similarity }] : [];
    }),
  };
}

export async function updateItem(
  { db, userId }: Auth,
  id: string,
  changes: UpdateItem,
): Promise<Item> {
  // The title and note are searchable, so changing them means processing the save again.
  const isNewText = changes.title !== undefined || changes.note !== undefined;

  const { data, error } = await db
    .from("items")
    .update({
      ...changes,
      ...(isNewText && queuedAgain()),
    })
    .eq("user_id", userId)
    .eq("id", id)
    .select(ITEM_COLUMNS)
    .maybeSingle();
  if (error?.code === CHECK_VIOLATION) {
    throw new RequestError("bad_request", "A note can't be empty.");
  }
  if (error) throw error;
  if (!data) throw notFound();
  return toItem(data);
}

/** Puts a save that `canRetry` back in the queue. Any other save is left as it is. */
export async function retryItem(auth: Auth, id: string): Promise<Item> {
  const { db, userId } = auth;
  const { data, error } = await db
    .from("items")
    .update(queuedAgain())
    .eq("user_id", userId)
    .eq("id", id)
    .or("status.eq.failed,and(status.eq.ready,error.not.is.null)")
    .select(ITEM_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  return data ? toItem(data) : getItem(auth, id);
}

/**
 * Counts an opening of a save, and notes it on the search that led there. Returns where to
 * go, null for a note, or undefined if there is no such save.
 */
export async function openItem(
  { db, userId }: Auth,
  id: string,
  { searchId, moment }: { searchId?: string; moment?: number } = {},
): Promise<string | null | undefined> {
  const { data, error } = await db.rpc("open_item", {
    p_user_id: userId,
    p_item_id: id,
    p_search_id: searchId,
  });
  if (error) throw error;
  const item = data[0];
  if (!item) return undefined;
  return item.url && item.source === "youtube" && moment
    ? videoMomentUrl(item.url, moment)
    : item.url;
}

/** The user's tags, most used first. */
export async function listTags({ db, userId }: Auth): Promise<string[]> {
  const { data, error } = await db.rpc("list_tags", { p_user_id: userId });
  if (error) throw error;
  return data.map(({ tag }) => tag);
}

/** How many saves are in each state. */
export async function countItems({ db, userId }: Auth): Promise<ItemCounts> {
  const count = async (...statuses: ItemStatus[]) => {
    const { count, error } = await db
      .from("items")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("status", statuses);
    if (error) throw error;
    return count ?? 0;
  };
  const [waiting, failed, ready] = await Promise.all([
    count("queued", "processing"),
    count("failed"),
    count("ready"),
  ]);
  return { waiting, failed, ready };
}

export async function deleteItem({ db, userId }: Auth, id: string) {
  const { data, error } = await db
    .from("items")
    .delete()
    .eq("user_id", userId)
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if (data.length === 0) throw notFound();
}

async function getListedItem({ db, userId }: Auth, id: string): Promise<Item> {
  const { data, error } = await db
    .from("items")
    .select(ITEM_COLUMNS)
    .eq("user_id", userId)
    .eq("id", id)
    .single();
  if (error) throw error;
  return toItem(data);
}

/** The columns that make a save a new job. */
function queuedAgain() {
  return {
    status: "queued" as const,
    attempts: 0,
    next_attempt_at: new Date().toISOString(),
    locked_until: null,
    error: null,
  };
}

function notFound() {
  return new RequestError("not_found", "That save doesn't exist.");
}

type ItemRow = Omit<Item, "selection" | "savedAt" | "lastOpenedAt"> & {
  selection_text: string | null;
  saved_at: string;
  last_opened_at: string | null;
};

function toItem(row: ItemRow): Item {
  return {
    id: row.id,
    source: row.source,
    status: row.status,
    url: row.url,
    title: row.title,
    author: row.author,
    site: row.site,
    note: row.note,
    selection: row.selection_text,
    tags: row.tags,
    error: row.error,
    savedAt: row.saved_at,
    lastOpenedAt: row.last_opened_at,
  };
}
