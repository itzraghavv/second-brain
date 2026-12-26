import type { SearchPreset } from "@sb/shared";

/** Every choice the eval compares. Presets give them names. */
export interface SearchConfig {
  /** Which lists to use. At least one has to be on. */
  keyword: boolean;
  vector: boolean;
  /** How many chunks to take from each list. */
  candidates: number;
  fusion: FusionConfig;
  /** How many saves to return. */
  limit: number;
}

export interface FusionConfig {
  /** How slowly a chunk's score falls with its rank. A higher k makes ranks count less. */
  k: number;
  keywordWeight: number;
  vectorWeight: number;
}

const HYBRID: SearchConfig = {
  keyword: true,
  vector: true,
  candidates: 50,
  fusion: { k: 60, keywordWeight: 1, vectorWeight: 1 },
  limit: 10,
};

export const PRESETS: Record<SearchPreset, SearchConfig> = {
  keyword: { ...HYBRID, vector: false },
  vector: { ...HYBRID, keyword: false },
  hybrid: HYBRID,
};

/** What the app uses. The eval's winner replaces it. */
export const DEFAULT_PRESET: SearchPreset = "hybrid";
