import { z } from "zod";
import { type Reranker, RerankError } from "./reranker";
import { parseJson, retryAfterMs } from "./service-error";

const ENDPOINT = "https://api.voyageai.com/v1/rerank";
const MODEL = "rerank-3";
const DEFAULT_TIMEOUT_MS = 30_000;

const responseSchema = z.object({
  data: z.array(
    z.object({
      index: z.number().int().nonnegative(),
      relevance_score: z.number(),
    }),
  ),
});

const errorSchema = z.object({ detail: z.string() });

/** A Reranker that calls Voyage. It never retries: the caller knows if there is time to. */
export function createVoyageReranker(options: {
  apiKey: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}): Reranker {
  const {
    apiKey,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    fetch: send = fetch,
  } = options;

  return {
    model: MODEL,
    async rerank(query, texts) {
      if (texts.length === 0) return [];
      let response: Response;
      let body: unknown;
      try {
        response = await send(ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ model: MODEL, query, documents: texts }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        body = parseJson(await response.text());
      } catch (cause) {
        throw new RerankError("temporary", "Voyage could not be reached.", {
          cause,
        });
      }
      if (!response.ok) throw toError(response, body);

      const parsed = responseSchema.safeParse(body);
      const scores = new Map(
        parsed.data?.data.map((row) => [row.index, row.relevance_score]),
      );
      return texts.map((_, index) => {
        const score = scores.get(index);
        if (score !== undefined) return score;
        throw new RerankError(
          "temporary",
          "Voyage sent an incomplete answer.",
          { cause: parsed.error },
        );
      });
    },
  };
}

function toError({ status, headers }: Response, body: unknown): RerankError {
  const kind = [401, 402, 403, 404].includes(status)
    ? "setup"
    : [408, 429].includes(status) || status >= 500
      ? "temporary"
      : "input";
  const reason = errorSchema.safeParse(body).data?.detail ?? "no reason given";
  return new RerankError(kind, `Voyage answered ${status}: ${reason}`, {
    retryAfterMs: retryAfterMs(headers),
  });
}
