import type {
  Database,
  SearchFilters,
  SearchResult,
  SearchTimings,
} from "@sb/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { canonicalizeUrl } from "../canonical";
import { embeddingText } from "../chunker";
import type { Embedder } from "../embedder";
import { type Reranker, RerankError } from "../reranker";
import type { MmrConfig, SearchConfig } from "./config";
import { pickVaried } from "./mmr";
import { findPassage } from "./passage";
import {
  applyRerank,
  bestPerItem,
  type Candidate,
  type Ranked,
  rrfFuse,
} from "./rank";

export interface SearchDeps {
  /** May skip row-level security: every query here filters by user. */
  db: SupabaseClient<Database>;
  embedder: Embedder;
  /** Only needed for a config that re-ranks. */
  reranker?: Reranker | undefined;
}

export interface SearchOutput {
  results: SearchResult[];
  timings: SearchTimings;
}

const ITEM_COLUMNS = "id, title, url, site, source, tags, saved_at";

/**
 * Finds a user's saves. The web app and the eval both run this.
 * Throws an EmbeddingError if the query can't be embedded, and a RerankError if the results
 * can't be re-ranked.
 */
export async function search(
  { db, embedder, reranker }: SearchDeps,
  userId: string,
  query: string,
  filters: SearchFilters,
  config: SearchConfig,
): Promise<SearchOutput> {
  const timings: SearchTimings = {
    embed: 0,
    retrieve: 0,
    rerank: 0,
    mmr: 0,
    load: 0,
    total: 0,
  };
  const started = performance.now();
  async function timed<T>(stage: keyof SearchTimings, work: () => Promise<T>) {
    const start = performance.now();
    try {
      return await work();
    } finally {
      timings[stage] = performance.now() - start;
    }
  }
  const finish = (results: SearchResult[]): SearchOutput => {
    timings.total = performance.now() - started;
    return { results, timings };
  };

  const canonicalUrl = canonicalizeUrl(query);
  if (canonicalUrl) {
    const saved = await timed("load", () =>
      findByUrl(db, userId, query, canonicalUrl, filters),
    );
    if (saved.length > 0) return finish(saved);
  }

  const vector = config.vector
    ? await timed("embed", async () => (await embedder.embed([query]))[0])
    : undefined;
  const candidates = await timed("retrieve", () =>
    retrieve(db, userId, query, vector, filters, config),
  );

  let ranked: Ranked[] = rrfFuse(candidates, config.fusion).map((chunk) => ({
    ...chunk,
    rerankScore: null,
  }));
  const { rerank, mmr } = config;
  if (rerank) {
    ranked = await timed("rerank", () =>
      rerankBest(reranker, query, ranked, rerank.topN),
    );
  }

  let best = bestPerItem(ranked);
  if (mmr) {
    best = await timed("mmr", () =>
      varyBest(db, userId, best, mmr, config.limit),
    );
  }
  best = best.slice(0, config.limit);
  return finish(
    await timed("load", () => loadResults(db, userId, query, best)),
  );
}

/** The best chunks of both lists, in no particular order. */
async function retrieve(
  db: SearchDeps["db"],
  userId: string,
  query: string,
  vector: number[] | undefined,
  filters: SearchFilters,
  config: SearchConfig,
): Promise<Candidate[]> {
  const { data, error } = await db.rpc("hybrid_search", {
    p_user_id: userId,
    p_query: query,
    p_query_embedding: vector ? JSON.stringify(vector) : null,
    p_match_count: config.candidates,
    p_sources: filters.sources,
    p_tags: filters.tags,
    p_from: filters.from,
    p_to: filters.to,
    p_opened: filters.opened,
    p_use_keyword: config.keyword,
    p_use_vector: config.vector,
  });
  if (error) throw error;
  return data.map((row) => ({
    chunkId: row.chunk_id,
    itemId: row.item_id,
    context: row.chunk_context,
    text: row.chunk_text,
    metadata: row.chunk_metadata,
    keywordRank: row.kw_rank,
    vectorRank: row.vec_rank,
  }));
}

/** Puts the best chunks in the re-ranker's order. The others stay behind them. */
async function rerankBest(
  reranker: Reranker | undefined,
  query: string,
  ranked: Ranked[],
  topN: number,
): Promise<Ranked[]> {
  if (!reranker) throw new RerankError("setup", "There is no re-ranker.");
  const texts = ranked.slice(0, topN).map(embeddingText);
  return applyRerank(ranked, await reranker.rerank(query, texts));
}

/** Moves a varied choice of the best saves to the front. */
async function varyBest(
  db: SearchDeps["db"],
  userId: string,
  best: Ranked[],
  { topN, lambda }: MmrConfig,
  count: number,
): Promise<Ranked[]> {
  // Only re-ranked saves if there are any, because the two kinds of score can't be compared.
  const reranked = best.filter(({ rerankScore }) => rerankScore !== null);
  const pool = (reranked.length > 0 ? reranked : best).slice(0, topN);
  if (pool.length === 0) return best;

  const { data, error } = await db
    .from("items")
    .select("id, embedding")
    .eq("user_id", userId)
    .in(
      "id",
      pool.map(({ itemId }) => itemId),
    );
  if (error) throw error;
  const vectors = new Map(
    data.map(({ id, embedding }) => [
      id,
      embedding ? (JSON.parse(embedding) as number[]) : null,
    ]),
  );

  const picked = pickVaried(
    pool.map((chunk) => ({
      chunk,
      relevance: chunk.rerankScore ?? chunk.score,
      vector: vectors.get(chunk.itemId) ?? null,
    })),
    lambda,
    count,
  ).map(({ chunk }) => chunk);
  return [...picked, ...best.filter((chunk) => !picked.includes(chunk))];
}

async function loadResults(
  db: SearchDeps["db"],
  userId: string,
  query: string,
  best: Ranked[],
): Promise<SearchResult[]> {
  if (best.length === 0) return [];
  const { data, error } = await db
    .from("items")
    .select(ITEM_COLUMNS)
    .eq("user_id", userId)
    .in(
      "id",
      best.map(({ itemId }) => itemId),
    );
  if (error) throw error;

  const items = new Map(data.map((row) => [row.id, row]));
  return best.flatMap((chunk): SearchResult[] => {
    const item = items.get(chunk.itemId);
    // Deleted a moment ago.
    if (!item) return [];
    const { keywordRank, vectorRank, score, rerankScore } = chunk;
    const moment =
      item.source === "youtube"
        ? (momentSchema.safeParse(chunk.metadata).data?.t_start ?? null)
        : null;
    return [
      {
        ...toResultItem(item),
        openUrl:
          item.url && moment ? videoMomentUrl(item.url, moment) : item.url,
        moment,
        passage: findPassage(query, chunk.text),
        matchedBy: [
          ...(keywordRank === null ? [] : (["keyword"] as const)),
          ...(vectorRank === null ? [] : (["vector"] as const)),
        ],
        debug: { keywordRank, vectorRank, score, rerankScore },
      },
    ];
  });
}

/** The save of this very page, for when someone pastes an address. */
async function findByUrl(
  db: SearchDeps["db"],
  userId: string,
  url: string,
  canonicalUrl: string,
  { sources, tags, from, to, opened }: SearchFilters,
): Promise<SearchResult[]> {
  const find = () => {
    let query = db.from("items").select(ITEM_COLUMNS).eq("user_id", userId);
    if (sources) query = query.in("source", sources);
    if (tags) query = query.overlaps("tags", tags);
    if (from) query = query.gte("saved_at", from);
    if (to) query = query.lt("saved_at", to);
    if (opened === true) query = query.not("last_opened_at", "is", null);
    if (opened === false) query = query.is("last_opened_at", null);
    return query.limit(1);
  };
  let { data, error } = await find().eq("canonical_url", canonicalUrl);
  if (data?.length === 0) {
    // The worker replaces an address by the page's real one, and notes the one it dropped.
    ({ data, error } = await find().contains("metadata", {
      aliases: [canonicalUrl],
    }));
  }
  if (data?.length === 0) {
    // Saves merged before aliases were noted.
    ({ data, error } = await find().contains("metadata", {
      merged_urls: [url],
    }));
  }
  if (error) throw error;
  return (data ?? []).map((item) => ({
    ...toResultItem(item),
    openUrl: item.url,
    moment: null,
    passage: null,
    matchedBy: ["url"],
    debug: null,
  }));
}

function toResultItem(
  row: Pick<
    Database["public"]["Tables"]["items"]["Row"],
    "id" | "title" | "url" | "site" | "source" | "tags" | "saved_at"
  >,
) {
  return {
    itemId: row.id,
    title: row.title,
    url: row.url,
    site: row.site,
    source: row.source,
    tags: row.tags,
    savedAt: row.saved_at,
  };
}

const momentSchema = z.object({ t_start: z.number().positive() });

/** The address of a moment in a YouTube video. */
export function videoMomentUrl(url: string, seconds: number): string {
  // The canonical form is the only one where a start time always works.
  const video = canonicalizeUrl(url);
  return video ? `${video}&t=${Math.floor(seconds)}s` : url;
}
