import {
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
import type { NamedConfig } from "./configs";
import type { Db } from "./env";
import type { Label, Query } from "./files";
import { loadSaves, resolveLabels } from "./saves";
import { patiently, type Services } from "./services";
import { Stop } from "./stop";

/** The scores look at this many results. */
export const TOP = 10;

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
  /** Empty for a sweep, which isn't timed. */
  timings: SearchTimings[];
}

export interface Evaluation {
  embeddingModel: string;
  rerankModel: string;
  items: number;
  chunks: number;
  configs: ConfigResult[];
  sweeps: ConfigResult[];
  /** Labels whose save isn't in this database. */
  missing: Label[];
  /** Queries that were left out because none of their relevant saves is there. */
  skipped: Query[];
}

/**
 * Runs every config and sweep on every query for the scores. Then runs the configs `passes`
 * times more for speed.
 */
export async function evaluate({
  db,
  userId,
  live,
  cached,
  queries,
  labels,
  configs,
  sweeps,
  passes,
  onProgress = () => {},
}: {
  db: Db;
  userId: string;
  /** For the timed searches, which have to include real calls. */
  live: Services;
  /** For the scores, which shouldn't change between runs. */
  cached: Services;
  queries: Query[];
  labels: Label[];
  configs: NamedConfig[];
  sweeps: NamedConfig[];
  passes: number;
  onProgress?: (text: string) => void;
}): Promise<Evaluation> {
  await requireModel(db, userId, live.embedder.model);
  const saves = await loadSaves(db, userId);
  const { grades, missing } = resolveLabels(labels, saves);
  const answerable = queries.filter(({ id }) =>
    [...(grades.get(id)?.values() ?? [])].some((g) => g >= RELEVANT_GRADE),
  );
  if (answerable.length === 0) {
    throw new Stop("None of the queries has a relevant save in this database.");
  }

  const run = (query: Query, config: SearchConfig, using: Services) =>
    patiently(() => search({ db, ...using }, userId, query.query, {}, config));

  onProgress(`Scoring ${answerable.length} queries`);
  async function scoreAll({ name, config }: NamedConfig) {
    const scores: QueryScore[] = [];
    for (const query of answerable) {
      const { results: found } = await run(query, config, cached);
      const ids = found.slice(0, TOP).map(({ itemId }) => itemId);
      scores.push({
        ...score(ids, grades.get(query.id)!),
        query,
        similarity: intraListSimilarity(await itemVectors(db, userId, ids)),
      });
    }
    return { name, scores, timings: [] as SearchTimings[] };
  }
  const results: ConfigResult[] = [];
  for (const config of configs) results.push(await scoreAll(config));
  const swept: ConfigResult[] = [];
  for (const config of sweeps) swept.push(await scoreAll(config));

  // The scoring pass warmed up the database, and this does the same for the services.
  if (passes > 0) {
    await patiently(() => live.embedder.embed(["warm up"]));
    await patiently(() => live.reranker.rerank("warm up", ["warm up"]));
  }
  for (let pass = 1; pass <= passes; pass++) {
    onProgress(`Timing, pass ${pass} of ${passes}`);
    for (const query of answerable) {
      // The configs take turns, so that a slow minute doesn't hit only one of them.
      for (const [index, { config }] of configs.entries()) {
        const { timings } = await run(query, config, live);
        results[index]!.timings.push(timings);
      }
    }
  }

  return {
    embeddingModel: live.embedder.model,
    rerankModel: live.reranker.model,
    items: saves.length,
    chunks: await countChunks(db, userId),
    configs: results,
    sweeps: swept,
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
