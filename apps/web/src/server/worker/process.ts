import "server-only";
import { createHash } from "node:crypto";
import {
  chunkItem,
  type Embedder,
  EmbeddingError,
  embeddingText,
} from "@sb/core";
import type { Db } from "../supabase";
import { MAX_ATTEMPTS, PermanentError, TemporaryError } from "./errors";
import { extract, type ItemRow } from "./extract";
import type { FetchPage } from "./fetch-page";

const FIRST_RETRY_MS = 60_000;
const MAX_RETRY_MS = 30 * 60_000;
/** A site can ask for a longer wait than ours, up to this. */
const MAX_RETRY_AFTER_MS = 24 * 60 * 60_000;
/** How long saves wait when the embedding service is busy or down, unless it asks for more. */
const EMBEDDING_RETRY_MS = 2 * 60_000;
/** How long they wait when it needs the owner's attention. */
const SETUP_RETRY_MS = 10 * 60_000;

export interface WorkerDeps {
  /** Skips row-level security. */
  db: Db;
  embedder: Embedder;
  fetchPage: FetchPage;
}

export interface Result {
  outcome:
    | "ready"
    /** Queued again after a temporary error. */
    | "retry"
    | "failed"
    /** The same page as another save, which has its note and tags now. */
    | "merged"
    /** Claimed again or deleted meanwhile, so nothing was changed. */
    | "stale";
  /** Set if every other save would run into the same problem now. */
  stop?: string;
}

/** Takes a claimed item to its next state. Only throws if the database can't be reached. */
export async function processItem(
  item: ItemRow,
  deps: WorkerDeps,
): Promise<Result> {
  try {
    return { outcome: await makeReady(item, deps) };
  } catch (error) {
    if (error instanceof PermanentError) {
      return release(item, deps.db, { status: "failed", error: error.message });
    }
    if (error instanceof EmbeddingError) {
      return handleEmbeddingError(item, deps.db, error);
    }
    if (error instanceof TemporaryError) {
      return retry(item, deps.db, error.message, error.retryAfterMs);
    }
    console.error(`Processing ${item.id} failed.`, error);
    return retry(item, deps.db, "Something went wrong while processing this.");
  }
}

async function makeReady(
  item: ItemRow,
  { db, embedder, fetchPage }: WorkerDeps,
): Promise<"ready" | "merged" | "stale"> {
  const claim = { p_item_id: item.id, p_claim_id: item.claim_id ?? "" };
  const { text, transcript, transcriptMissing, page, remark } = await extract(
    item,
    fetchPage,
  );

  if (page) {
    const { data, error } = await db.rpc("store_page", {
      ...claim,
      p_canonical_url: page.canonicalUrl,
      p_text: page.text,
      p_title: page.title ?? undefined,
      p_author: page.author ?? undefined,
      p_site: page.site ?? undefined,
      p_transcript_missing: transcriptMissing,
    });
    if (error) throw error;
    if (data === "merged" || data === "stale") return data;
  }

  const { chunks, truncated } = chunkItem({
    title: item.title ?? page?.title,
    site: page?.site ?? item.site ?? (item.url && new URL(item.url).hostname),
    text,
    transcript,
    selection: item.selection_text,
    note: item.note,
  });
  if (chunks.length === 0) {
    throw new PermanentError("There is no text to search in this save.");
  }

  // Covers everything that is searched: the title, note and selection are in the chunks.
  const hash = createHash("sha256")
    .update(JSON.stringify(chunks))
    .digest("hex");
  const unchanged =
    hash === item.content_hash && (await hasChunks(db, item.id, embedder));

  let rows: Record<string, string | number | object | null>[] | undefined;
  if (!unchanged) {
    const vectors = await embedder.embed(chunks.map(embeddingText));
    rows = chunks.map(({ tokenCount, ...chunk }, index) => ({
      ...chunk,
      token_count: tokenCount,
      embedding: vectors[index] ?? null,
    }));
  }

  const { data: current, error } = await db.rpc("finish_item", {
    ...claim,
    p_content_hash: hash,
    p_truncated: truncated,
    p_model: embedder.model,
    p_chunks: rows as never,
    p_error: remark,
  });
  if (error) throw error;
  return current ? "ready" : "stale";
}

/** Whether the item has chunks that the current model embedded. */
async function hasChunks(db: Db, itemId: string, { model }: Embedder) {
  const { data, error } = await db
    .from("chunks")
    .select("id")
    .eq("item_id", itemId)
    .eq("embedding_model", model)
    .limit(1);
  if (error) throw error;
  return data.length > 0;
}

async function handleEmbeddingError(
  item: ItemRow,
  db: Db,
  error: EmbeddingError,
): Promise<Result> {
  console.error(`Embedding ${item.id} failed.`, error);
  switch (error.kind) {
    case "input":
      return release(item, db, {
        status: "failed",
        error: "The text of this save couldn't be processed.",
      });
    case "temporary":
      return waitForEmbedding(
        item,
        db,
        error,
        "The service that makes saves searchable is busy or down.",
        Math.max(
          EMBEDDING_RETRY_MS,
          Math.min(error.retryAfterMs ?? 0, MAX_RETRY_AFTER_MS),
        ),
      );
    case "setup":
      return waitForEmbedding(
        item,
        db,
        error,
        "The service that makes saves searchable refused the app's key, or its limit is used up.",
        SETUP_RETRY_MS,
      );
  }
}

/** Queues a save again without costing it an attempt, because the problem isn't its fault. */
async function waitForEmbedding(
  item: ItemRow,
  db: Db,
  error: EmbeddingError,
  message: string,
  delayMs: number,
): Promise<Result> {
  const result = await release(item, db, {
    status: "queued",
    attempts: Math.max(item.attempts - 1, 0),
    next_attempt_at: fromNow(delayMs),
    error: message,
  });
  return { ...result, stop: error.message };
}

function retry(item: ItemRow, db: Db, message: string, retryAfterMs = 0) {
  if (item.attempts >= MAX_ATTEMPTS) {
    return release(item, db, { status: "failed", error: message });
  }
  return release(item, db, {
    status: "queued",
    next_attempt_at: fromNow(retryDelayMs(item.attempts, retryAfterMs)),
    error: message,
  });
}

/** 1, 2, 4, then 8 minutes, unless the other side asked for more. */
export function retryDelayMs(attempts: number, retryAfterMs = 0): number {
  const ours = Math.min(FIRST_RETRY_MS * 2 ** (attempts - 1), MAX_RETRY_MS);
  return Math.max(ours, Math.min(retryAfterMs, MAX_RETRY_AFTER_MS));
}

/** Gives up the claim. Does nothing if it isn't ours any more, or the page was saved again. */
async function release(
  item: ItemRow,
  db: Db,
  changes: {
    status: "queued" | "failed";
    error: string;
    attempts?: number;
    next_attempt_at?: string;
  },
): Promise<Result> {
  const { data, error } = await db
    .from("items")
    .update({ ...changes, claim_id: null, locked_until: null })
    .eq("id", item.id)
    .eq("claim_id", item.claim_id ?? "")
    .eq("status", "processing")
    .select("id");
  if (error) throw error;
  if (data.length === 0) return { outcome: "stale" };
  return { outcome: changes.status === "failed" ? "failed" : "retry" };
}

function fromNow(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}
