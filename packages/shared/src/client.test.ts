import { describe, expect, it, vi } from "vitest";
import { ApiClient, ApiError } from "./index";

function clientReturning(response: Response) {
  const fetch = vi.fn(async () => response);
  return {
    fetch,
    client: new ApiClient({ baseUrl: "https://app.example", fetch }),
  };
}

describe("ApiClient", () => {
  it("builds the query string from the filters that are set", async () => {
    const { client, fetch } = clientReturning(
      Response.json({ items: [], nextCursor: null }),
    );
    await client.listItems({ source: "x", tag: undefined, limit: 5 });
    expect(fetch).toHaveBeenCalledWith(
      "https://app.example/api/items?source=x&limit=5",
      { method: "GET", headers: {} },
    );
  });

  it("repeats the name for each value of a list", async () => {
    const { client, fetch } = clientReturning(
      Response.json({
        searchId: null,
        preset: "hybrid",
        notice: null,
        results: [],
        timings: {
          embed: 0,
          retrieve: 0,
          rerank: 0,
          mmr: 0,
          load: 0,
          total: 0,
        },
      }),
    );
    await client.search({ q: "a & b", tags: ["x", "y"] });
    expect(fetch).toHaveBeenCalledWith(
      "https://app.example/api/search?q=a+%26+b&tags=x&tags=y",
      { method: "GET", headers: {} },
    );
  });

  it("sends its token, if it has one", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    const client = new ApiClient({ token: "sb_pat_1", fetch });
    await client.deleteItem("1");
    expect(fetch).toHaveBeenCalledWith("/api/items/1", {
      method: "DELETE",
      headers: { authorization: "Bearer sb_pat_1" },
    });
  });

  it("throws the server's message", async () => {
    const { client } = clientReturning(
      Response.json(
        { error: { code: "not_found", message: "No such save." } },
        { status: 404 },
      ),
    );
    await expect(client.getItem("1")).rejects.toEqual(
      new ApiError(404, "not_found", "No such save."),
    );
  });

  it("copes with an error page that isn't JSON", async () => {
    const { client } = clientReturning(
      new Response("<h1>Bad gateway</h1>", { status: 502 }),
    );
    await expect(client.deleteItem("1")).rejects.toMatchObject({
      status: 502,
      code: "internal",
    });
  });
});
