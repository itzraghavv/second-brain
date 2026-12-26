import type { SearchPreset } from "@sb/shared";

/** Every choice the eval compares. Presets give them names. */
export interface SearchConfig {
  /** Which lists to use. At least one has to be on. */
  keyword: boolean;
  vector: boolean;
  /** How many chunks to take from each list. */
  candidates: number;
  fusion: FusionConfig;
  /** Has a re-ranker read the best `topN` chunks and put them in a new order. */
  rerank: false | { topN: number };
  /** Picks varied results from the best `topN` saves. */
  mmr: false | MmrConfig;
  /** How many saves to return. */
  limit: number;
}

export interface FusionConfig {
  /** How slowly a chunk's score falls with its rank. A higher k makes ranks count less. */
  k: number;
  keywordWeight: number;
  vectorWeight: number;
}

export interface MmrConfig {
  topN: number;
  /** From 0 to 1. At 1 only the match counts; lower values avoid similar saves more. */
  lambda: number;
}

const HYBRID: SearchConfig = {
  keyword: true,
  vector: true,
  candidates: 50,
  fusion: { k: 60, keywordWeight: 1, vectorWeight: 1 },
  rerank: false,
  mmr: false,
  limit: 10,
};

const RERANKED: SearchConfig = { ...HYBRID, rerank: { topN: 30 } };

export const PRESETS: Record<SearchPreset, SearchConfig> = {
  keyword: { ...HYBRID, vector: false },
  vector: { ...HYBRID, keyword: false },
  hybrid: HYBRID,
  hybrid_rerank: RERANKED,
  hybrid_rerank_mmr: { ...RERANKED, mmr: { topN: 30, lambda: 0.7 } },
};

/**
 * What the app uses. A placeholder until there are labeled queries: then the preset that wins
 * the eval replaces it, and `eval/results.md` says why.
 */
export const DEFAULT_PRESET: SearchPreset = "hybrid";
