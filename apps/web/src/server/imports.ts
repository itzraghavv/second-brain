import "server-only";
import { canonicalizeUrl, detectSource } from "@sb/core";
import {
  MAX_URL_LENGTH,
  type ImportBookmarks,
  type ImportResult,
} from "@sb/shared";
import type { Auth } from "./auth";

/**
 * Saves bookmarks in one insert. Pages saved before are left as they are. Each row names
 * its user, because a request with an extension token skips row-level security.
 */
export async function importBookmarks(
  { db, userId }: Auth,
  { bookmarks }: ImportBookmarks,
): Promise<ImportResult> {
  const now = new Date();

  const rows = bookmarks.flatMap(({ url, title, tags, savedAt }) => {
    const canonicalUrl = canonicalizeUrl(url);
    if (!canonicalUrl) return [];
    if (Math.max(url.length, canonicalUrl.length) > MAX_URL_LENGTH) return [];
    return {
      user_id: userId,
      source: detectSource(url),
      url,
      canonical_url: canonicalUrl,
      title: title ?? null,
      tags,
      // A clock that runs ahead must not pin a save to the top of the list.
      saved_at: (savedAt && new Date(savedAt) < now
        ? new Date(savedAt)
        : now
      ).toISOString(),
    };
  });
  const skipped = bookmarks.length - rows.length;
  if (rows.length === 0) return { added: 0, alreadySaved: 0, skipped };

  // Only the rows that were inserted come back.
  const { data, error } = await db
    .from("items")
    .upsert(rows, {
      onConflict: "user_id,canonical_url",
      ignoreDuplicates: true,
    })
    .select("id");
  if (error) throw error;

  return {
    added: data.length,
    alreadySaved: rows.length - data.length,
    skipped,
  };
}
