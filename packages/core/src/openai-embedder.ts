import { z } from "zod";
import { type Embedder, EmbeddingError } from "./embedder";

const ENDPOINT = "https://api.openai.com/v1/embeddings";
const MODEL = "text-embedding-3-small";
/** Must match the `vector(1536)` columns in Postgres. */
const DIMS = 1536;

/** Full chunks in a batch this size stay far below OpenAI's 300,000 tokens per request. */
const BATCH_SIZE = 96;
const DEFAULT_TIMEOUT_MS = 30_000;

/** A 429 with one of these means the budget is used up, and waiting won't help. */
const OUT_OF_BUDGET =
  /^(insufficient_quota|credit_balance_exhausted|\w+_(spend|usage)_limit_exceeded)$/;

const responseSchema = z.object({
  data: z.array(
    z.object({
      index: z.number().int(),
      embedding: z.array(z.number()).length(DIMS),
    }),
  ),
});

const errorSchema = z.object({
  error: z.object({
    message: z.string().nullish(),
    type: z.string().nullish(),
    code: z.string().nullish(),
  }),
});

/** An Embedder that calls OpenAI. It never retries: the job queue does that. */
export function createOpenAIEmbedder(options: {
  apiKey: string;
  /** For each request. A search can't wait as long as the worker can. */
  timeoutMs?: number;
  fetch?: typeof fetch;
}): Embedder {
  const {
    apiKey,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    fetch: send = fetch,
  } = options;

  async function embedBatch(texts: string[]): Promise<number[][]> {
    let response: Response;
    let body: unknown;
    try {
      response = await send(ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ model: MODEL, dimensions: DIMS, input: texts }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      body = parseJson(await response.text());
    } catch (cause) {
      throw new EmbeddingError("temporary", "OpenAI could not be reached.", {
        cause,
      });
    }
    if (!response.ok) throw toError(response, body);

    const parsed = responseSchema.safeParse(body);
    const vectors: number[][] = [];
    for (const { index, embedding } of parsed.data?.data ?? []) {
      vectors[index] = embedding;
    }
    if (!texts.every((_, index) => vectors[index])) {
      throw new EmbeddingError(
        "temporary",
        "OpenAI sent an incomplete answer.",
        { cause: parsed.error },
      );
    }
    return vectors;
  }

  return {
    model: MODEL,
    dims: DIMS,
    async embed(texts) {
      const vectors: number[][] = [];
      // One batch at a time, to stay clear of the rate limit.
      for (let start = 0; start < texts.length; start += BATCH_SIZE) {
        const batch = texts.slice(start, start + BATCH_SIZE);
        vectors.push(...(await embedBatch(batch)));
      }
      return vectors;
    },
  };
}

function toError(response: Response, body: unknown): EmbeddingError {
  const { status, headers } = response;
  const error = errorSchema.safeParse(body).data?.error;
  const outOfBudget = [error?.type, error?.code].some(
    (reason) => reason && OUT_OF_BUDGET.test(reason),
  );

  const kind =
    outOfBudget || [401, 403, 404].includes(status)
      ? "setup"
      : [408, 409, 429].includes(status) || status >= 500
        ? "temporary"
        : "input";
  return new EmbeddingError(
    kind,
    `OpenAI answered ${status}: ${error?.message ?? "no reason given"}`,
    { retryAfterMs: retryAfterMs(headers) },
  );
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** `Retry-After` is a number of seconds or a date. */
function retryAfterMs(headers: Headers): number | undefined {
  const exact = headers.get("retry-after-ms");
  const value = headers.get("retry-after");
  const ms = exact
    ? Number(exact)
    : value
      ? /^[\d.]+$/.test(value)
        ? Number(value) * 1000
        : Date.parse(value) - Date.now()
      : NaN;
  return ms >= 0 ? ms : undefined;
}
