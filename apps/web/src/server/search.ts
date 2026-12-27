import "server-only";
import {
  cacheEmbeddings,
  chooseEmbedder,
  createVoyageReranker,
  DEFAULT_PRESET,
  type Embedder,
  EmbeddingError,
  NO_EMBEDDING_KEY,
  PRESETS,
  type Reranker,
  RerankError,
  search,
} from "@sb/core";
import type { Search, SearchPreset, SearchResponse } from "@sb/shared";
import type { Auth } from "./auth";

/** After this, a search goes on without the vector list. */
const EMBED_TIMEOUT_MS = 5_000;

/** After this, a search goes on without re-ranking. */
const RERANK_TIMEOUT_MS = 5_000;

const KEYWORDS_ONLY =
  "Search by meaning isn't available right now, so this only looked for your exact words.";
const NOT_RERANKED =
  "The results couldn't be put in their final order right now, so the best one may not be first.";

let queryEmbedder: Embedder | undefined;

/** Searches the caller's saves and logs the search. */
export async function searchSaves(
  auth: Auth,
  input: Search,
  services: { embedder: Embedder; reranker?: Reranker | undefined } = {
    embedder: getQueryEmbedder(),
    reranker: getReranker(),
  },
): Promise<SearchResponse> {
  const { db, userId } = auth;
  const {
    q,
    preset: asked = DEFAULT_PRESET,
    debug = false,
    ...filters
  } = input;
  const run = (preset: SearchPreset) =>
    search({ db, ...services }, userId, q, filters, PRESETS[preset]);

  const started = performance.now();
  let preset = asked;
  let notice: string | null = null;
  let output;
  while (!output) {
    try {
      output = await run(preset);
    } catch (error) {
      // Each step down needs one service less, so this ends at the latest with keywords.
      if (error instanceof EmbeddingError) {
        preset = "keyword";
        notice = KEYWORDS_ONLY;
      } else if (error instanceof RerankError) {
        preset = "hybrid";
        notice = NOT_RERANKED;
      } else {
        throw error;
      }
      console.error(`Searching with the preset ${preset} instead.`, error);
    }
  }
  const latencyMs = Math.round(performance.now() - started);

  const { results, timings } = output;
  const { data, error } = await db
    .from("search_log")
    .insert({
      user_id: userId,
      query: q,
      filters,
      config: preset,
      result_item_ids: results.map(({ itemId }) => itemId),
      latency_ms: latencyMs,
    })
    .select("id")
    .single();
  // The results are still good without a log entry.
  if (error) console.error("Logging a search failed.", error);

  return {
    searchId: data?.id ?? null,
    preset,
    notice,
    results: debug ? results : results.map((r) => ({ ...r, debug: null })),
    timings,
  };
}

/** One for all requests, so that they share its cache. */
function getQueryEmbedder(): Embedder {
  if (!queryEmbedder) {
    const embedder = chooseEmbedder(process.env, {
      purpose: "query",
      timeoutMs: EMBED_TIMEOUT_MS,
    });
    if (!embedder) return withoutKey;
    queryEmbedder = cacheEmbeddings(embedder);
  }
  return queryEmbedder;
}

/** Without a key, a preset that re-ranks falls back to one that doesn't. */
function getReranker(): Reranker | undefined {
  const apiKey = process.env.RERANK_API_KEY;
  return apiKey
    ? createVoyageReranker({ apiKey, timeoutMs: RERANK_TIMEOUT_MS })
    : undefined;
}

const withoutKey: Embedder = {
  model: "none",
  dims: 0,
  async embed() {
    throw new EmbeddingError("setup", `${NO_EMBEDDING_KEY}.`);
  },
};
