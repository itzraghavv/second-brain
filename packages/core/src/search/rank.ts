import type { FusionConfig } from "./config";

/** A chunk found by at least one of the two lists. Ranks start at 1. */
export interface Candidate {
  chunkId: string;
  itemId: string;
  context: string | null;
  text: string;
  metadata: unknown;
  keywordRank: number | null;
  vectorRank: number | null;
}

export type Scored<T> = T & { score: number };

/** `rerankScore` is null for a chunk that the re-ranker didn't read. */
export type Ranked = Scored<Candidate> & { rerankScore: number | null };

/**
 * Reciprocal rank fusion: merges the two lists by rank, because their scores can't be
 * compared. A chunk scores 1 / (k + rank) in each list that has it. Best first.
 */
export function rrfFuse<T extends Candidate>(
  candidates: T[],
  { k, keywordWeight, vectorWeight }: FusionConfig,
): Scored<T>[] {
  const part = (weight: number, rank: number | null) =>
    rank === null ? 0 : weight / (k + rank);
  return candidates
    .map((candidate) => ({
      ...candidate,
      score:
        part(keywordWeight, candidate.keywordRank) +
        part(vectorWeight, candidate.vectorRank),
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        // The first of each list often tie. Any fixed order will do, as long as the same
        // search always gives the same results.
        (a.vectorRank ?? Infinity) - (b.vectorRank ?? Infinity) ||
        (a.chunkId < b.chunkId ? -1 : 1),
    );
}

/** Keeps the best chunk of each save, in the same order. */
export function bestPerItem<T extends { itemId: string }>(ranked: T[]): T[] {
  const seen = new Set<string>();
  return ranked.filter(({ itemId }) => {
    if (seen.has(itemId)) return false;
    seen.add(itemId);
    return true;
  });
}

/**
 * Puts the first chunks in the order of their new scores, one score per chunk. The chunks
 * after them keep their order, and stay last, so that there are still enough results if a few
 * saves have most of the best chunks.
 */
export function applyRerank(ranked: Ranked[], scores: number[]): Ranked[] {
  const read = scores
    .map((rerankScore, index) => ({ ...ranked[index]!, rerankScore }))
    .sort((a, b) => b.rerankScore - a.rerankScore);
  return [...read, ...ranked.slice(scores.length)];
}
