import type { Embedder } from "./embedder";
import { createGeminiEmbedder } from "./gemini-embedder";
import { createOpenAIEmbedder } from "./openai-embedder";

/** What to say when neither key is there. */
export const NO_EMBEDDING_KEY =
  "Neither GEMINI_API_KEY nor OPENAI_API_KEY is set";

/**
 * The embedder whose key is set: Gemini, or else OpenAI. The app, its worker and the eval all
 * choose with this, because vectors of different models can't be compared.
 */
export function chooseEmbedder(
  env: Record<string, string | undefined>,
  options: { purpose: "query" | "document"; timeoutMs?: number },
): Embedder | undefined {
  const { GEMINI_API_KEY: gemini, OPENAI_API_KEY: openAI } = env;
  if (gemini) return createGeminiEmbedder({ apiKey: gemini, ...options });
  if (openAI) return createOpenAIEmbedder({ apiKey: openAI, ...options });
  return undefined;
}
