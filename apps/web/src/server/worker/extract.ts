import { type TranscriptLine, youTubeVideoId } from "@sb/core";
import type { Database } from "@sb/shared";
import { z } from "zod";
import { MAX_ATTEMPTS, PermanentError, TemporaryError } from "./errors";
import type { FetchPage } from "./fetch-page";
import { pageAddress } from "./page-address";
import { readPage, type PageContent } from "./read-page";
import { readPost } from "./read-post";
import { joinTranscript, splitTranscript } from "./transcript";
import { readVideo } from "./youtube";

export type ItemRow = Database["public"]["Tables"]["items"]["Row"];

/**
 * Captured text up to this long is probably not the page's content. `save_item` has the same
 * number, to replace such a capture when the page is saved again.
 */
const MIN_CAPTURED = 200;

/** After this many, a video that YouTube is slow to give a transcript for goes without. */
const TRANSCRIPT_ATTEMPTS = 3;

const NO_TRANSCRIPT =
  "YouTube didn't give this video's transcript, so only its title and description can be searched.";

/** `store_page` notes this on a video, so that processing it again asks for the transcript. */
const missingSchema = z.object({ transcript: z.literal("missing") });

export interface Extracted {
  text: string | null;
  /** What is said in a video. */
  transcript?: TranscriptLine[];
  /** Set if the video may have a transcript that YouTube didn't give. */
  transcriptMissing?: boolean;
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
  const videoId = youTubeVideoId(new URL(item.url));
  const isPost = item.source === "x";
  if (videoId) {
    // What the browser captured is mostly comments and other videos, so it comes last.
    if (item.content_text) {
      return missingSchema.safeParse(item.metadata).success
        ? askAgain(item, item.url, videoId, item.content_text, fetchPage)
        : splitTranscript(item.content_text);
    }
  } else {
    // The extension picks a post's text out of the page, so a short one is just a short post.
    if (captured && (isPost || captured.length > MIN_CAPTURED)) {
      return { text: captured };
    }
    if (item.content_text) return { text: item.content_text };
  }

  try {
    if (videoId) return await extractVideo(item, item.url, videoId, fetchPage);
    if (isPost) {
      const post = await readPost(item.url, fetchPage);
      const canonicalUrl = item.canonical_url ?? item.url;
      return { text: post.text, page: { ...post, canonicalUrl } };
    }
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
    const isFinal =
      error instanceof PermanentError ||
      (error instanceof TemporaryError && item.attempts >= MAX_ATTEMPTS);
    if (isFinal && ownWords) {
      return {
        text: captured,
        remark: `${error.message} You can still find this by its title and your own words.`,
      };
    }
    throw error;
  }
}

async function extractVideo(
  item: ItemRow,
  url: string,
  videoId: string,
  fetchPage: FetchPage,
): Promise<Extracted> {
  const video = await readVideo(videoId, fetchPage);
  if (
    video.problem instanceof TemporaryError &&
    item.attempts < TRANSCRIPT_ATTEMPTS
  ) {
    throw video.problem;
  }

  const { title, author, transcript } = video;
  // A video without any text can still be found by its title.
  const text = video.description || (transcript.length > 0 ? "" : title);
  return {
    text,
    transcript,
    page: {
      title,
      author,
      site: "YouTube",
      text: joinTranscript(text, transcript),
      declaredUrl: null,
      canonicalUrl: item.canonical_url ?? url,
    },
    transcriptMissing: Boolean(video.problem),
    remark: video.problem && NO_TRANSCRIPT,
  };
}

/** Another try for a video that was stored without its transcript. */
async function askAgain(
  item: ItemRow,
  url: string,
  videoId: string,
  stored: string,
  fetchPage: FetchPage,
): Promise<Extracted> {
  const video = await extractVideo(item, url, videoId, fetchPage).catch(
    () => null,
  );
  // What is stored can be searched already, so it isn't worth waiting for YouTube.
  return video && !video.transcriptMissing
    ? video
    : { text: stored, remark: NO_TRANSCRIPT };
}
