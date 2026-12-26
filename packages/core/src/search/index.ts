import type {
  Database,
  SearchFilters,
  SearchResult,
  SearchTimings,
} from "@sb/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { canonicalizeUrl } from "../canonical";
import type { Embedder } from "../embedder";
import type { SearchConfig } from "./config";
import { findPassage } from "./passage";
import { bestPerItem, rrfFuse, type Candidate, type Scored } from "./rank";

export interface SearchDeps {
  /** May skip row-level security: every query here filters by user. */
  db: SupabaseClient<Database>;
  embedder: Embedder;
}

export interface SearchOutput {
  results: SearchResult[];
  timings: SearchTimings;
}

const ITEM_COLUMNS = "id, title, url, site, source, tags, saved_at";

/**
 * Finds a user's saves. The web app and the eval both run this.
 * Throws an EmbeddingError if the query can't be embedded.
 */
export async function search(
  { db, embedder }: SearchDeps,
  userId: string,
  query: string,
  filters: SearchFilters,
  config: SearchConfig,
): Promise<SearchOutput> {
  const timings: SearchTimings = { embed: 0, retrieve: 0, load: 0, total: 0 };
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
  const best = bestPerItem(rrfFuse(candidates, config.fusion)).slice(
    0,
    config.limit,
  );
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

async function loadResults(
  db: SearchDeps["db"],
  userId: string,
  query: string,
  best: Scored<Candidate>[],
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
    const { keywordRank, vectorRank, score } = chunk;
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
        debug: { keywordRank, vectorRank, score },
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
    // The worker merges two saves of one page and notes the address that was dropped.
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
