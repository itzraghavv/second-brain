import { createHash } from "node:crypto";
import { search, type SearchConfig, type SearchDeps } from "@sb/core";
import { itemName } from "@sb/shared";
import { patiently } from "./embeddings";
import type { Candidate, Query } from "./files";
import { loadSaves, saveKey } from "./saves";

/** The results of all configs together, each once per query. */
export async function collectPool(
  deps: SearchDeps,
  userId: string,
  queries: Query[],
  configs: Record<string, SearchConfig>,
): Promise<Candidate[]> {
  const saves = new Map(
    (await loadSaves(deps.db, userId)).map((save) => [save.id, save]),
  );
  const pool: Candidate[] = [];
  for (const { id, query } of queries) {
    const found = new Map<string, Candidate>();
    for (const config of Object.values(configs)) {
      const { results } = await patiently(() =>
        search(deps, userId, query, {}, config),
      );
      for (const result of results) {
        const save = saves.get(result.itemId);
        // Being processed again right now.
        if (!save) continue;
        const key = saveKey(save);
        if (found.has(key)) continue;
        found.set(key, {
          query_id: id,
          canonical_url: key,
          name: itemName(save),
          site: result.site,
          url: result.openUrl,
          passage: result.passage?.text ?? null,
        });
      }
    }
    // Mixed, because seeing which result came first would sway the labels.
    pool.push(
      ...[...found.values()].sort((a, b) => (mix(a) < mix(b) ? -1 : 1)),
    );
  }
  return pool;
}

/** Looks random, but stays the same, so that pooling again doesn't reshuffle. */
function mix({ query_id, canonical_url }: Candidate): string {
  return createHash("sha256")
    .update(`${query_id} ${canonical_url}`)
    .digest("hex");
}
