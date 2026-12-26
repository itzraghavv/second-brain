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
export {
  type Embedder,
  EmbeddingError,
  type EmbeddingErrorKind,
} from "./embedder";
export { createOpenAIEmbedder } from "./openai-embedder";
