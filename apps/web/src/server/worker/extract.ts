import type { Database } from "@sb/shared";
import { PermanentError } from "./errors";
import type { FetchPage } from "./fetch-page";
import { pageAddress } from "./page-address";
import { readPage, type PageContent } from "./read-page";

export type ItemRow = Database["public"]["Tables"]["items"]["Row"];

/** Less captured text than this is probably not the page's content. */
const MIN_CAPTURED = 200;

export interface Extracted {
  text: string | null;
  /** Set if the page was fetched just now, so that it still has to be stored. */
  page?: PageContent & { canonicalUrl: string };
  /** Why the page is missing, if only the user's own words can be searched. */
  remark?: string;
}

/**
 * Gets the text of a save, from the best place that has it: the user's browser, an earlier
 * attempt, or the page itself. Throws a PermanentError or TemporaryError.
 */
export async function extract(
  item: ItemRow,
  fetchPage: FetchPage,
): Promise<Extracted> {
  // A note is all the user's own words.
  if (item.url === null) return { text: null };

  const captured = item.captured_text;
  if (captured && captured.length > MIN_CAPTURED) return { text: captured };
  if (item.content_text) return { text: item.content_text };

  try {
    const fetched = await fetchPage(item.url);
    const page = readPage(fetched);
    const canonicalUrl =
      pageAddress(item.url, fetched.url, page.declaredUrl) ??
      item.canonical_url ??
      item.url;
    return { text: page.text, page: { ...page, canonicalUrl } };
  } catch (error) {
    // What the user wrote or selected is worth finding, even if the page is gone.
    const ownWords = item.note ?? item.selection_text ?? captured;
    if (error instanceof PermanentError && ownWords) {
      return {
        text: captured,
        remark: `${error.message} You can still find this by its title and your own words.`,
      };
    }
    throw error;
  }
}
