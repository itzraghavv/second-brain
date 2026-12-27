import { countTokens as count } from "gpt-tokenizer/encoding/cl100k_base";

/** By default, a page that mentions "<|endoftext|>" throws. Count it as plain text. */
const options = { disallowedSpecial: new Set<string>() };

/** How many tokens a text is, in the encoding that OpenAI's embedding models use. */
export function countTokens(text: string): number {
  return count(text, options);
}
