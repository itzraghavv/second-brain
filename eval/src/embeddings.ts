import { existsSync, readFileSync } from "node:fs";
import { type Embedder, EmbeddingError } from "@sb/core";
import { setTimeout as sleep } from "node:timers/promises";
import { replaceFile } from "./files";

/**
 * Keeps vectors in a file. OpenAI doesn't return exactly the same vector each time, so this
 * also makes a second run give the same scores.
 */
export function cacheOnDisk(embedder: Embedder, path: string): Embedder {
  const cache: Record<string, number[]> = existsSync(path)
    ? JSON.parse(readFileSync(path, "utf8"))
    : {};
  const key = (text: string) => `${embedder.model}:${text}`;

  return {
    ...embedder,
    async embed(texts) {
      const missing = [...new Set(texts)].filter((text) => !cache[key(text)]);
      if (missing.length > 0) {
        const vectors = await embedder.embed(missing);
        missing.forEach((text, index) => (cache[key(text)] = vectors[index]!));
        replaceFile(path, JSON.stringify(cache));
      }
      return texts.map((text) => cache[key(text)]!);
    },
  };
}

/** Tries again when OpenAI is busy, so that one hiccup doesn't end a whole run. */
export async function patiently<T>(
  work: () => Promise<T>,
  wait: (ms: number) => Promise<unknown> = sleep,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      const temporary =
        error instanceof EmbeddingError && error.kind === "temporary";
      if (!temporary || attempt === 4) throw error;
      await wait(error.retryAfterMs ?? 1000 * 2 ** attempt);
    }
  }
}
