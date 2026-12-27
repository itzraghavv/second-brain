import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { type Embedder, type Reranker, ServiceError } from "@sb/core";
import { embedder as connectEmbedder, voyage } from "./env";
import { type EvalFiles, replaceFile } from "./files";

/** The paid services that a search calls. */
export interface Services {
  embedder: Embedder;
  reranker: Reranker;
}

/** `live` calls the services each time, `cached` only for what it hasn't asked before. */
export function connectServices(files: EvalFiles) {
  const live: Services = { embedder: connectEmbedder(), reranker: voyage() };
  return { live, cached: cacheOnDisk(live, files) };
}

/**
 * Keeps the answers in files. The services don't return exactly the same numbers each time,
 * so this also makes a second run give the same scores.
 */
export function cacheOnDisk(
  { embedder, reranker }: Services,
  paths: { embeddings: string; reranks: string },
): Services {
  const vectors = readCache(paths.embeddings);
  const vectorKey = (text: string) => `${embedder.model}:${text}`;
  const scores = readCache(paths.reranks);

  return {
    embedder: {
      ...embedder,
      async embed(texts) {
        const missing = [...new Set(texts)].filter(
          (text) => !vectors[vectorKey(text)],
        );
        if (missing.length > 0) {
          const found = await embedder.embed(missing);
          missing.forEach((text, i) => (vectors[vectorKey(text)] = found[i]!));
          replaceFile(paths.embeddings, JSON.stringify(vectors));
        }
        return texts.map((text) => vectors[vectorKey(text)]!);
      },
    },
    reranker: {
      ...reranker,
      async rerank(query, texts) {
        // The whole request, in case a text's score depends on the others next to it.
        const key = createHash("sha256")
          .update(JSON.stringify([reranker.model, query, texts]))
          .digest("hex");
        const known = scores[key];
        if (known) return known;
        const found = await reranker.rerank(query, texts);
        scores[key] = found;
        replaceFile(paths.reranks, JSON.stringify(scores));
        return found;
      },
    },
  };
}

function readCache(path: string): Record<string, number[]> {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
}

/** Tries again when a service is busy, so that one hiccup doesn't end a whole run. */
export async function patiently<T>(
  work: () => Promise<T>,
  wait: (ms: number) => Promise<unknown> = sleep,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      const temporary =
        error instanceof ServiceError && error.kind === "temporary";
      if (!temporary || attempt === 4) throw error;
      await wait(error.retryAfterMs ?? 1000 * 2 ** attempt);
    }
  }
}
