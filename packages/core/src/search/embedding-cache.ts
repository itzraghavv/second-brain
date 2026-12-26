import type { Embedder } from "../embedder";

/**
 * Remembers the vectors of the last texts, so that changing a filter or repeating a search
 * doesn't call the embedding service again.
 */
export function cacheEmbeddings(
  embedder: Embedder,
  maxEntries = 500,
): Embedder {
  // A Map keeps the order in which entries were added, so the first is the oldest.
  const cache = new Map<string, number[]>();

  return {
    ...embedder,
    async embed(texts) {
      const missing = [...new Set(texts.filter((text) => !cache.has(text)))];
      const found = new Map<string, number[]>();
      for (const text of texts) {
        const vector = cache.get(text);
        if (vector) found.set(text, vector);
      }
      if (missing.length > 0) {
        const vectors = await embedder.embed(missing);
        missing.forEach((text, index) => found.set(text, vectors[index]!));
      }
      for (const [text, vector] of found) {
        cache.delete(text);
        cache.set(text, vector);
      }
      for (const oldest of cache.keys()) {
        if (cache.size <= maxEntries) break;
        cache.delete(oldest);
      }
      return texts.map((text) => found.get(text)!);
    },
  };
}
