import { describe, expect, it, vi } from "vitest";
import { EmbeddingError } from "./embedder";
import { createOpenAIEmbedder } from "./openai-embedder";

/** A vector that says which text it is for. */
const vectorFor = (text: string) => [
  Number(text),
  ...Array<number>(1535).fill(0),
];

/** Answers like OpenAI, with the vectors in reverse order. */
const openAI = vi.fn<typeof fetch>(async (_url, init) => {
  const { input } = JSON.parse(String(init?.body)) as { input: string[] };
  const data = input.map((text, index) => ({
    index,
    embedding: vectorFor(text),
  }));
  return Response.json({ data: data.reverse() });
});

async function errorFrom(respond: () => Response | Promise<Response>) {
  const embedder = createOpenAIEmbedder({
    apiKey: "key",
    fetch: async () => respond(),
  });
  const error: unknown = await embedder.embed(["1"]).catch((e: unknown) => e);
  if (!(error instanceof EmbeddingError)) throw new Error("No EmbeddingError");
  return error;
}

it("sends batches of 96 and keeps the order", async () => {
  const texts = Array.from({ length: 200 }, (_, i) => String(i));
  const embedder = createOpenAIEmbedder({ apiKey: "key", fetch: openAI });
  const vectors = await embedder.embed(texts);

  expect(vectors.map((vector) => vector[0])).toEqual(texts.map(Number));
  const bodies = openAI.mock.calls.map(
    ([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>,
  );
  expect(bodies.map((body) => (body.input as string[]).length)).toEqual([
    96, 96, 8,
  ]);
  expect(bodies[0]).toMatchObject({
    model: embedder.model,
    dimensions: embedder.dims,
  });
  expect(openAI.mock.calls[0]?.[1]?.headers).toMatchObject({
    Authorization: "Bearer key",
  });
});

it("sends nothing for no texts", async () => {
  const send = vi.fn<typeof fetch>();
  const embedder = createOpenAIEmbedder({ apiKey: "key", fetch: send });
  expect(await embedder.embed([])).toEqual([]);
  expect(send).not.toHaveBeenCalled();
});

describe("errors", () => {
  it.each([
    [429, { code: "rate_limit_exceeded" }, "temporary"],
    [429, { type: "insufficient_quota" }, "setup"],
    [429, { code: "project_spend_limit_exceeded" }, "setup"],
    [500, {}, "temporary"],
    [503, { code: "server_is_overloaded" }, "temporary"],
    [401, { code: "invalid_api_key" }, "setup"],
    [404, { code: "model_not_found" }, "setup"],
    [400, { code: "context_length_exceeded" }, "input"],
  ])("%i %j is %s", async (status, reason, kind) => {
    const error = await errorFrom(() =>
      Response.json({ error: { message: "Why", ...reason } }, { status }),
    );
    expect(error).toMatchObject({
      kind,
      message: `OpenAI answered ${status}: Why`,
    });
  });

  it("copes with an error page that isn't JSON", async () => {
    const error = await errorFrom(
      () => new Response("<html>Bad gateway</html>", { status: 502 }),
    );
    expect(error.kind).toBe("temporary");
  });

  it("treats a lost connection as temporary", async () => {
    const cause = new TypeError("fetch failed");
    const error = await errorFrom(() => Promise.reject(cause));
    expect(error).toMatchObject({ kind: "temporary", cause });
  });

  it.each([
    ["no vectors", { data: [] }],
    ["the wrong size", { data: [{ index: 0, embedding: [1, 2] }] }],
    ["something else", "hello"],
  ])("refuses an answer with %s", async (_, body) => {
    const error = await errorFrom(() => Response.json(body));
    expect(error.kind).toBe("temporary");
  });

  it.each([
    [{ "retry-after": "20" }, 20_000],
    [{ "retry-after": "20", "retry-after-ms": "1500" }, 1500],
    [{ "retry-after": "soon" }, undefined],
    [{}, undefined],
  ])("reads the wait from %j", async (headers, expected) => {
    const error = await errorFrom(
      () => new Response("{}", { status: 429, headers }),
    );
    expect(error.retryAfterMs).toBe(expected);
  });

  it("reads the wait from a date", async () => {
    const date = new Date(Date.now() + 60_000).toUTCString();
    const error = await errorFrom(
      () =>
        new Response("{}", { status: 503, headers: { "retry-after": date } }),
    );
    expect(error.retryAfterMs).toBeGreaterThan(50_000);
    expect(error.retryAfterMs).toBeLessThanOrEqual(60_000);
  });
});
