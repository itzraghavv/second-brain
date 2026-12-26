import {
  type Embedder,
  type Grades,
  intraListSimilarity,
  ndcgAt,
  recallAt,
  reciprocalRankAt,
  RELEVANT_GRADE,
  search,
  type SearchConfig,
} from "@sb/core";
import type { SearchTimings } from "@sb/shared";
import { patiently } from "./embeddings";
import type { Db } from "./env";
import type { Label, Query } from "./files";
import { loadSaves, resolveLabels } from "./saves";
import { Stop } from "./stop";

/** The scores look at this many results. */
export const TOP = 10;

export interface NamedConfig {
  name: string;
  config: SearchConfig;
}

export interface QueryScore {
  query: Query;
  /** Ids of the saves that were found, best first. */
  found: string[];
  recall: number;
  reciprocalRank: number;
  ndcg: number;
  /** Null for fewer than two results. */
  similarity: number | null;
}

export interface ConfigResult {
  name: string;
  scores: QueryScore[];
  timings: SearchTimings[];
}

export interface Evaluation {
  model: string;
  items: number;
  chunks: number;
  configs: ConfigResult[];
  /** Labels whose save isn't in this database. */
  missing: Label[];
  /** Queries that were left out because none of their relevant saves is there. */
  skipped: Query[];
}

/** Runs every config on every query, once for the scores and then `passes` times for speed. */
export async function evaluate({
  db,
  userId,
  embedder,
  cachedEmbedder,
  queries,
  labels,
  configs,
  passes,
  onProgress = () => {},
}: {
  db: Db;
  userId: string;
  /** For the timed searches, which have to include a real call. */
  embedder: Embedder;
  /** For the scores, which shouldn't change between runs. */
  cachedEmbedder: Embedder;
  queries: Query[];
  labels: Label[];
  configs: NamedConfig[];
  passes: number;
  onProgress?: (text: string) => void;
}): Promise<Evaluation> {
  await requireModel(db, userId, embedder.model);
  const saves = await loadSaves(db, userId);
  const { grades, missing } = resolveLabels(labels, saves);
  const answerable = queries.filter(({ id }) =>
    [...(grades.get(id)?.values() ?? [])].some((g) => g >= RELEVANT_GRADE),
  );
  if (answerable.length === 0) {
    throw new Stop("None of the queries has a relevant save in this database.");
  }

  const run = (query: Query, config: SearchConfig, using: Embedder) =>
    patiently(() =>
      search({ db, embedder: using }, userId, query.query, {}, config),
    );

  onProgress(`Scoring ${answerable.length} queries`);
  const results: ConfigResult[] = [];
  for (const { name, config } of configs) {
    const scores: QueryScore[] = [];
    for (const query of answerable) {
      const { results: found } = await run(query, config, cachedEmbedder);
      const ids = found.slice(0, TOP).map(({ itemId }) => itemId);
      scores.push({
        ...score(ids, grades.get(query.id)!),
        query,
        similarity: intraListSimilarity(await itemVectors(db, userId, ids)),
      });
    }
    results.push({ name, scores, timings: [] });
  }

  // The scoring pass warmed up the database, and this does the same for OpenAI.
  if (passes > 0) await patiently(() => embedder.embed(["warm up"]));
  for (let pass = 1; pass <= passes; pass++) {
    onProgress(`Timing, pass ${pass} of ${passes}`);
    for (const query of answerable) {
      // The configs take turns, so that a slow minute doesn't hit only one of them.
      for (const [index, { config }] of configs.entries()) {
        const { timings } = await run(query, config, embedder);
        results[index]!.timings.push(timings);
      }
    }
  }

  return {
    model: embedder.model,
    items: saves.length,
    chunks: await countChunks(db, userId),
    configs: results,
    missing,
    skipped: queries.filter((query) => !answerable.includes(query)),
  };
}

function score(found: string[], grades: Grades) {
  return {
    found,
    recall: recallAt(TOP, found, grades),
    reciprocalRank: reciprocalRankAt(TOP, found, grades),
    ndcg: ndcgAt(TOP, found, grades),
  };
}

async function itemVectors(
  db: Db,
  userId: string,
  ids: string[],
): Promise<number[][]> {
  if (ids.length === 0) return [];
  const { data, error } = await db
    .from("items")
    .select("embedding")
    .eq("user_id", userId)
    .in("id", ids);
  if (error) throw error;
  return data.flatMap(({ embedding }) =>
    embedding ? [JSON.parse(embedding) as number[]] : [],
  );
}

async function countChunks(db: Db, userId: string): Promise<number> {
  const { count, error } = await db
    .from("chunks")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (error) throw error;
  return count ?? 0;
}

/** Vectors of another model can't be compared with the query's, and the scores would be noise. */
async function requireModel(db: Db, userId: string, model: string) {
  const { count, error } = await db
    .from("chunks")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .neq("embedding_model", model);
  if (error) throw error;
  if (count) {
    throw new Stop(`${count} chunks weren't embedded with ${model}.`);
  }
}
