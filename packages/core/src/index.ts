// Pure retrieval logic shared by apps/web and eval.
// docs/ARCHITECTURE.md lists which PR adds each module.
export {
  canonicalizeUrl,
  detectSource,
  parseWebUrl,
  youTubeVideoId,
} from "./canonical";
export {
  type Chunk,
  type ChunkInput,
  chunkItem,
  embeddingText,
  type TranscriptLine,
} from "./chunker";
export { type Embedder, EmbeddingError } from "./embedder";
export {
  type Grades,
  intraListSimilarity,
  mean,
  ndcgAt,
  percentile,
  recallAt,
  reciprocalRankAt,
  RELEVANT_GRADE,
} from "./metrics";
export { chooseEmbedder, NO_EMBEDDING_KEY } from "./choose-embedder";
export { type Reranker, RerankError } from "./reranker";
export {
  search,
  type SearchDeps,
  type SearchOutput,
  videoMomentUrl,
} from "./search";
export {
  DEFAULT_PRESET,
  PRESETS,
  type FusionConfig,
  type MmrConfig,
  type SearchConfig,
} from "./search/config";
export { cacheEmbeddings } from "./search/embedding-cache";
export { ServiceError, type ServiceErrorKind } from "./service-error";
export { createVoyageReranker } from "./voyage-reranker";
