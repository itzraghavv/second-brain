import { MAX_IMPORT_BATCH, type Bookmark, type ImportResult } from "./api";
import type { ApiClient } from "./client";

export interface ImportProgress extends ImportResult {
  /** Bookmarks dealt with so far, out of `total`. */
  done: number;
  total: number;
}

/**
 * Imports any number of bookmarks, one batch after another. If a batch fails, the earlier
 * ones stay saved, and running the import again skips them.
 */
export async function importBookmarks(
  client: Pick<ApiClient, "importBatch">,
  bookmarks: Bookmark[],
  onProgress: (progress: ImportProgress) => void = () => {},
): Promise<ImportResult> {
  // The server skips these too. Leaving them out here keeps requests small, because a
  // bookmarked script or image can be megabytes long.
  const pages = bookmarks.filter(({ url }) => /^\s*https?:/i.test(url));
  const result: ImportResult = {
    added: 0,
    alreadySaved: 0,
    skipped: bookmarks.length - pages.length,
  };
  const report = (sent: number) =>
    onProgress({
      ...result,
      done: bookmarks.length - pages.length + sent,
      total: bookmarks.length,
    });

  report(0);
  for (let start = 0; start < pages.length; start += MAX_IMPORT_BATCH) {
    const batch = pages.slice(start, start + MAX_IMPORT_BATCH);
    const { added, alreadySaved, skipped } = await client.importBatch({
      bookmarks: batch,
    });
    result.added += added;
    result.alreadySaved += alreadySaved;
    result.skipped += skipped;
    report(start + batch.length);
  }
  return result;
}

/** The `savedAt` for a browser's timestamp, or undefined if it can't be right. */
export function bookmarkDate(milliseconds: number): string | undefined {
  return milliseconds > 0 && milliseconds <= Date.now()
    ? new Date(milliseconds).toISOString()
    : undefined;
}

/** What to tell the user about a finished import. */
export function describeImport(result: ImportResult): string {
  const { added, alreadySaved, skipped } = result;
  const parts = [
    added > 0 ? `Added ${count(added)}.` : "Nothing new to add.",
    alreadySaved > 0 && `${number(alreadySaved)} already saved.`,
    skipped > 0 &&
      `${number(skipped)} skipped: not a web page, or the address is too long.`,
  ];
  return parts.filter(Boolean).join(" ");
}

function count(bookmarks: number): string {
  return `${number(bookmarks)} ${bookmarks === 1 ? "bookmark" : "bookmarks"}`;
}

function number(value: number): string {
  return value.toLocaleString("en");
}
