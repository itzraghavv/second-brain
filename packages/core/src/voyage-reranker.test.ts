import { describe, expect, it, vi } from "vitest";
import { RerankError } from "./reranker";
import { createVoyageReranker } from "./voyage-reranker";

function reranker(send: typeof fetch) {
  return createVoyageReranker({ apiKey: "key", fetch: send });
}

async function errorFrom(respond: () => Response | Promise<Response>) {
  const error: unknown = await reranker(async () => respond())
    .rerank("q", ["a", "b"])
    .catch((e: unknown) => e);
  if (!(error instanceof RerankError)) throw new Error("No RerankError");
  return error;
}

it("puts Voyage's scores back in the order of the texts", async () => {
  // Voyage answers with the best text first.
  const send = vi.fn<typeof fetch>(async () =>
    Response.json({
      object: "list",
      data: [
        { index: 2, relevance_score: 0.9 },
        { index: 0, relevance_score: 0.5 },
        { index: 1, relevance_score: 0 },
      ],
    }),
  );
  expect(await reranker(send).rerank("q", ["a", "b", "c"])).toEqual([
    0.5, 0, 0.9,
  ]);
  const [, init] = send.mock.calls[0]!;
  expect(JSON.parse(String(init?.body))).toEqual({
    model: "rerank-3",
    query: "q",
    documents: ["a", "b", "c"],
  });
  expect(init?.headers).toMatchObject({ Authorization: "Bearer key" });
});

it("sends nothing for no texts", async () => {
  const send = vi.fn<typeof fetch>();
  expect(await reranker(send).rerank("q", [])).toEqual([]);
  expect(send).not.toHaveBeenCalled();
});

describe("errors", () => {
  it.each([
    [429, "temporary"],
    [503, "temporary"],
    [401, "setup"],
    [403, "setup"],
    [400, "input"],
  ])("%i is %s", async (status, kind) => {
    const error = await errorFrom(() =>
      Response.json({ detail: "Why" }, { status }),
    );
    expect(error).toMatchObject({
      kind,
      message: `Voyage answered ${status}: Why`,
    });
  });

  it("passes on how long to wait", async () => {
    const error = await errorFrom(
      () => new Response("", { status: 429, headers: { "retry-after": "20" } }),
    );
    expect(error.retryAfterMs).toBe(20_000);
  });

  it("treats a lost connection as temporary", async () => {
    const cause = new TypeError("fetch failed");
    const error = await errorFrom(() => Promise.reject(cause));
    expect(error).toMatchObject({ kind: "temporary", cause });
  });

  it.each([
    ["a score missing", { data: [{ index: 0, relevance_score: 1 }] }],
    ["something else", "hello"],
  ])("refuses an answer with %s", async (_, body) => {
    const error = await errorFrom(() => Response.json(body));
    expect(error.kind).toBe("temporary");
  });
});
