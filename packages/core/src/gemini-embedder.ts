import { z } from "zod";
import { type Embedder, EmbeddingError } from "./embedder";
import { parseJson, retryAfterMs } from "./service-error";

const MODEL = "gemini-embedding-2";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:batchEmbedContents`;
/** Must match the `vector(1536)` columns in Postgres. Google scales it to length 1. */
const DIMS = 1536;

/**
 * The free plan allows about 100 texts a minute, and counts each text of a request. Two of
 * these fit in a minute.
 */
const BATCH_SIZE = 50;
const DEFAULT_TIMEOUT_MS = 30_000;
/** The daily allowance comes back at midnight in California. Look again every hour. */
const DAILY_LIMIT_RETRY_MS = 60 * 60_000;
/** Vectors to keep from calls that failed halfway. About 25 MB. */
const MAX_KEPT = 2_000;

/** The model reads what a text is for from the text itself. */
const PREFIX = {
  query: "task: search result | query: ",
  document: "title: none | text: ",
};

const responseSchema = z.object({
  embeddings: z.array(z.object({ values: z.array(z.number()).length(DIMS) })),
});

const errorSchema = z.object({
  error: z.object({
    message: z.string().nullish(),
    details: z
      .array(
        z.object({
          reason: z.string().optional().catch(undefined),
          retryDelay: z.string().optional().catch(undefined),
          violations: z
            .array(z.object({ quotaId: z.string().optional() }))
            .optional()
            .catch(undefined),
        }),
      )
      .optional()
      .catch(undefined),
  }),
});

/**
 * An Embedder that calls Google's Gemini API. It never retries, but if a call fails halfway,
 * the next one with the same texts goes on from there. Without that, a long text could use up
 * the free allowance each time and never finish.
 */
export function createGeminiEmbedder(options: {
  apiKey: string;
  /** Whether it embeds searches or the texts to find. */
  purpose: "query" | "document";
  /** For each request. A search can't wait as long as the worker can. */
  timeoutMs?: number;
  fetch?: typeof fetch;
}): Embedder {
  const {
    apiKey,
    purpose,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    fetch: send = fetch,
  } = options;
  const kept = new Map<string, number[]>();

  async function embedBatch(texts: string[]): Promise<number[][]> {
    let response: Response;
    let body: unknown;
    try {
      response = await send(ENDPOINT, {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          requests: texts.map((text) => ({
            model: `models/${MODEL}`,
            content: { parts: [{ text: PREFIX[purpose] + text }] },
            outputDimensionality: DIMS,
          })),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      body = parseJson(await response.text());
    } catch (cause) {
      throw new EmbeddingError("temporary", "Gemini could not be reached.", {
        cause,
      });
    }
    if (!response.ok) throw toError(response, body);

    const parsed = responseSchema.safeParse(body);
    if (parsed.data?.embeddings.length !== texts.length) {
      throw new EmbeddingError(
        "temporary",
        "Gemini sent an incomplete answer.",
        { cause: parsed.error },
      );
    }
    return parsed.data.embeddings.map(({ values }) => values);
  }

  return {
    model: MODEL,
    dims: DIMS,
    async embed(texts) {
      const found = new Map<string, number[]>();
      for (const text of texts) {
        const vector = kept.get(text);
        if (vector) found.set(text, vector);
      }
      const missing = [...new Set(texts)].filter((text) => !found.has(text));
      // One batch at a time, to stay clear of the rate limit.
      for (let start = 0; start < missing.length; start += BATCH_SIZE) {
        const batch = missing.slice(start, start + BATCH_SIZE);
        const vectors = await embedBatch(batch);
        batch.forEach((text, index) => {
          found.set(text, vectors[index]!);
          kept.set(text, vectors[index]!);
        });
        for (const oldest of kept.keys()) {
          if (kept.size <= MAX_KEPT) break;
          kept.delete(oldest);
        }
      }
      for (const text of texts) kept.delete(text);
      return texts.map((text) => found.get(text)!);
    },
  };
}

function toError({ status, headers }: Response, body: unknown): EmbeddingError {
  const error = errorSchema.safeParse(body).data?.error;
  const details = error?.details ?? [];
  // Google answers 400 to a wrong key, as it does to a text it can't read.
  const wrongKey = details.some(({ reason }) => reason === "API_KEY_INVALID");
  const usedUpToday = details.some(({ violations }) =>
    violations?.some(({ quotaId }) => quotaId?.includes("PerDay")),
  );
  const delay = details.find(({ retryDelay }) => retryDelay)?.retryDelay;
  // Such as "34.5s".
  const delayMs = delay ? Number.parseFloat(delay) * 1000 : NaN;

  const kind =
    wrongKey || [401, 403, 404].includes(status)
      ? "setup"
      : [408, 409, 429].includes(status) || status >= 500
        ? "temporary"
        : "input";
  return new EmbeddingError(
    kind,
    `Gemini answered ${status}: ${error?.message ?? "no reason given"}`,
    {
      retryAfterMs: usedUpToday
        ? DAILY_LIMIT_RETRY_MS
        : delayMs >= 0
          ? delayMs
          : retryAfterMs(headers),
    },
  );
}
