import {
  DEFAULT_PRESET,
  type FusionConfig,
  type MmrConfig,
  PRESETS,
  type SearchConfig,
} from "@sb/core";
import type { SearchPreset } from "@sb/shared";

export interface NamedConfig {
  name: string;
  config: SearchConfig;
}

const { hybrid, hybrid_rerank_mmr: varied } = PRESETS;
const VARIED_MMR = varied.mmr as MmrConfig;

const NAMES: Record<SearchPreset, string> = {
  keyword: "keyword",
  vector: "vector",
  hybrid: `hybrid (RRF k=${hybrid.fusion.k})`,
  hybrid_rerank: "hybrid + rerank",
  hybrid_rerank_mmr: `hybrid + rerank + MMR (λ=${VARIED_MMR.lambda})`,
};

/** Every preset. Keyword search comes first, because the others are compared with it. */
export const MAIN: NamedConfig[] = (Object.keys(NAMES) as SearchPreset[]).map(
  (preset) => ({ name: NAMES[preset], config: PRESETS[preset] }),
);

/** The name of what the app uses. */
export const IN_APP = NAMES[DEFAULT_PRESET];

const withFusion = (fusion: Partial<FusionConfig>): SearchConfig => ({
  ...hybrid,
  fusion: { ...hybrid.fusion, ...fusion },
});

/** One setting changed at a time, to see whether its value matters. */
export const SWEEPS: NamedConfig[] = [
  ...[20, 60, 100].map((k) => ({
    name: `hybrid, RRF k=${k}`,
    config: withFusion({ k }),
  })),
  ...[0.5, 0.7, 0.9].map((lambda) => ({
    name: `hybrid + rerank + MMR, λ=${lambda}`,
    config: { ...varied, mmr: { ...VARIED_MMR, lambda } },
  })),
];
