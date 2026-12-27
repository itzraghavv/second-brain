import "server-only";
import {
  cacheEmbeddings,
  createOpenAIEmbedder,
  DEFAULT_PRESET,
  type Embedder,
  EmbeddingError,
  PRESETS,
  search,
} from "@sb/core";
import type { Search, SearchPreset, SearchResponse } from "@sb/shared";
import type { Auth } from "./auth";

/** After this, a search goes on without the vector list. */
const EMBED_TIMEOUT_MS = 5_000;

const KEYWORDS_ONLY =
  "Search by meaning isn't available right now, so this only looked for your exact words.";

let queryEmbedder: Embedder | undefined;

/** Searches the caller's saves and logs the search. */
export async function searchSaves(
  auth: Auth,
  input: Search,
  embedder: Embedder = getQueryEmbedder(),
): Promise<SearchResponse> {
  const { db, userId } = auth;
  const {
    q,
    preset: asked = DEFAULT_PRESET,
    debug = false,
    ...filters
  } = input;
  const run = (preset: SearchPreset) =>
    search({ db, embedder }, userId, q, filters, PRESETS[preset]);

  const started = performance.now();
  let preset = asked;
  let output;
  try {
    output = await run(preset);
  } catch (error) {
    if (!(error instanceof EmbeddingError)) throw error;
    console.error("Searching without vectors.", error);
    preset = "keyword";
    output = await run(preset);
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
    notice: preset === asked ? null : KEYWORDS_ONLY,
    results: debug ? results : results.map((r) => ({ ...r, debug: null })),
    timings,
  };
}

/** One for all requests, so that they share its cache. */
function getQueryEmbedder(): Embedder {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return withoutKey;
  queryEmbedder ??= cacheEmbeddings(
    createOpenAIEmbedder({ apiKey, timeoutMs: EMBED_TIMEOUT_MS }),
  );
  return queryEmbedder;
}

const withoutKey: Embedder = {
  model: "none",
  dims: 0,
  async embed() {
    throw new EmbeddingError("setup", "OPENAI_API_KEY isn't set.");
  },
};
