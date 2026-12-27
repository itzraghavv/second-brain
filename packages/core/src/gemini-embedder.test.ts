import { describe, expect, it, vi } from "vitest";
import { chooseEmbedder } from "./choose-embedder";
import { EmbeddingError } from "./embedder";
import { createGeminiEmbedder } from "./gemini-embedder";

interface Body {
  requests: {
    model: string;
    content: { parts: { text: string }[] };
    outputDimensionality: number;
  }[];
}

const bodyOf = (init?: RequestInit) => JSON.parse(String(init?.body)) as Body;
const textsOf = (init?: RequestInit) =>
  bodyOf(init).requests.map((request) => request.content.parts[0]!.text);

/** Answers like Gemini. Each vector starts with the number at the end of its text. */
const answer: typeof fetch = async (_url, init) =>
  Response.json({
    embeddings: textsOf(init).map((text) => ({
      values: [Number(text.split(" ").at(-1)), ...Array<number>(1535).fill(0)],
    })),
  });

const numbers = (count: number) =>
  Array.from({ length: count }, (_, i) => String(i));
const busy = () => Response.json({ error: {} }, { status: 429 });

it("sends batches of 50 and keeps the order, also with repeats", async () => {
  const send = vi.fn(answer);
  const embedder = createGeminiEmbedder({
    apiKey: "key",
    purpose: "document",
    fetch: send,
  });
  const texts = [...numbers(120), "3"];
  const vectors = await embedder.embed(texts);

  expect(vectors.map((vector) => vector[0])).toEqual(texts.map(Number));
  expect(send.mock.calls.map(([, init]) => textsOf(init).length)).toEqual([
    50, 50, 20,
  ]);
  const [url, init] = send.mock.calls[0]!;
  expect(url).toContain(`/${embedder.model}:batchEmbedContents`);
  expect(init?.headers).toMatchObject({ "x-goog-api-key": "key" });
  expect(bodyOf(init).requests[0]).toEqual({
    model: `models/${embedder.model}`,
    content: { parts: [{ text: "title: none | text: 0" }] },
    outputDimensionality: embedder.dims,
  });
});

it("says when a text is a search", async () => {
  const send = vi.fn(answer);
  await createGeminiEmbedder({
    apiKey: "key",
    purpose: "query",
    fetch: send,
  }).embed(["7"]);
  expect(textsOf(send.mock.calls[0]![1])).toEqual([
    "task: search result | query: 7",
  ]);
});

it("goes on where it stopped when it is asked again", async () => {
  const send = vi.fn(answer);
  send
    .mockImplementationOnce(answer)
    .mockImplementationOnce(async () => busy());
  const embedder = createGeminiEmbedder({
    apiKey: "key",
    purpose: "document",
    fetch: send,
  });
  await expect(embedder.embed(numbers(80))).rejects.toThrow(EmbeddingError);
  const vectors = await embedder.embed(numbers(80));

  expect(vectors.map((vector) => vector[0])).toEqual(numbers(80).map(Number));
  expect(send.mock.calls.map(([, init]) => textsOf(init).length)).toEqual([
    50, 30, 30,
  ]);
});

describe("errors", () => {
  async function errorFrom(respond: () => Response | Promise<Response>) {
    const embedder = createGeminiEmbedder({
      apiKey: "key",
      purpose: "query",
      fetch: async () => respond(),
    });
    return embedder.embed(["1"]).catch((error: unknown) => error);
  }
  const quota = (period: string) => ({
    "@type": "type.googleapis.com/google.rpc.QuotaFailure",
    violations: [
      { quotaId: `EmbedContentRequests${period}PerProject-FreeTier` },
    ],
  });
  const wait = {
    "@type": "type.googleapis.com/google.rpc.RetryInfo",
    retryDelay: "34.5s",
  };

  it.each([
    [429, [quota("PerMinute"), wait], "temporary", 34_500],
    [429, [quota("PerDay"), wait], "temporary", 3_600_000],
    [503, undefined, "temporary", undefined],
    [400, [{ reason: "API_KEY_INVALID" }], "setup", undefined],
    [403, [], "setup", undefined],
    [400, [], "input", undefined],
  ])("%i %j is %s", async (status, details, kind, retryAfterMs) => {
    const error = await errorFrom(() =>
      Response.json({ error: { message: "Why", details } }, { status }),
    );
    expect(error).toBeInstanceOf(EmbeddingError);
    expect(error).toMatchObject({
      kind,
      retryAfterMs,
      message: `Gemini answered ${status}: Why`,
    });
  });

  it.each([
    ["too few vectors", { embeddings: [] }],
    ["the wrong size", { embeddings: [{ values: [1, 2] }] }],
    ["something else", "hello"],
  ])("refuses an answer with %s", async (_, body) => {
    expect(await errorFrom(() => Response.json(body))).toMatchObject({
      kind: "temporary",
    });
  });

  it("treats a lost connection as temporary", async () => {
    const cause = new TypeError("fetch failed");
    expect(await errorFrom(() => Promise.reject(cause))).toMatchObject({
      kind: "temporary",
      cause,
    });
  });
});

describe("choosing an embedder", () => {
  const model = (env: Record<string, string>) =>
    chooseEmbedder(env, { purpose: "query" })?.model;

  it("goes by the key that is set, Gemini's first", () => {
    expect(model({ GEMINI_API_KEY: "g" })).toBe("gemini-embedding-2");
    expect(model({ OPENAI_API_KEY: "o" })).toBe("text-embedding-3-small");
    expect(model({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "o" })).toBe(
      "gemini-embedding-2",
    );
    expect(model({ GEMINI_API_KEY: "", OPENAI_API_KEY: "" })).toBeUndefined();
  });
});
