import {
  type Embedder,
  EmbeddingError,
  type Reranker,
  RerankError,
} from "@sb/core";
import { searchSchema, type SearchInput } from "@sb/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  admin,
  axisVector,
  claimItem,
  createTestUser,
  deleteTestUser,
  must,
  type TestUser,
} from "../../../../supabase/tests/helpers";
import type { Auth } from "./auth";
import { searchSaves } from "./search";

let user: TestUser;
let other: TestUser;

// Stands in for OpenAI: these queries mean what the chunks on the same axis mean.
const MEANING: Record<string, number> = {
  "make my db handle lots of connections": 0,
  "how to bake": 1,
};
const embed = vi.fn<Embedder["embed"]>(async (texts) =>
  texts.map((text) => JSON.parse(axisVector(MEANING[text] ?? 1500))),
);
const embedder: Embedder = { model: "test", dims: 1536, embed };

// Stands in for Voyage: it likes texts with these words, in this order.
const LIKED: [string, number][] = [
  ["croissant", 0.9],
  ["pastry", 0.8],
  ["Sourdough", 0.5],
];
const rerank = vi.fn<Reranker["rerank"]>(async (_query, texts) =>
  texts.map((text) => LIKED.find(([word]) => text.includes(word))?.[1] ?? 0.1),
);
const reranker: Reranker = { model: "test", rerank };

const ids: Record<string, string> = {};

async function add(
  name: string,
  chunks: { text: string; axis: number; metadata?: { t_start: number } }[],
  values: Record<string, unknown> = {},
  owner = user,
) {
  const url = `https://example.com/${name}`;
  const { id } = must(
    await admin
      .from("items")
      .insert({
        user_id: owner.id,
        url,
        canonical_url: url,
        title: name,
        ...values,
      })
      .select("id")
      .single(),
  );
  const { error } = await admin.rpc("replace_chunks", {
    p_item_id: id,
    p_claim_id: await claimItem(id),
    p_model: "test",
    p_chunks: chunks.map(({ text, axis, metadata }, position) => ({
      position,
      text,
      token_count: 1,
      metadata: metadata ?? {},
      embedding: axisVector(axis),
    })),
  });
  if (error) throw error;
  ids[name] = id;
}

beforeAll(async () => {
  user = await createTestUser();
  other = await createTestUser();
  await add("pooling", [
    { text: "Use pgbouncer in transaction mode.", axis: 0 },
    { text: "More about pgbouncer and its settings.", axis: 2 },
  ]);
  await add("bread", [{ text: "Sourdough needs time.", axis: 1 }], {
    tags: ["food"],
    saved_at: "2026-01-10T00:00:00Z",
    last_opened_at: "2026-02-01T00:00:00Z",
    metadata: {
      merged_urls: ["https://old.example/bread"],
      aliases: ["https://old.example/a,b"],
    },
  });
  await add(
    "video",
    [
      { text: "Welcome to the show.", axis: 3, metadata: { t_start: 0 } },
      { text: "Now the croissant part.", axis: 4, metadata: { t_start: 754 } },
    ],
    {
      url: "https://youtu.be/dQw4w9WgXcQ",
      canonical_url: "https://youtube.com/watch?v=dQw4w9WgXcQ",
      source: "youtube",
      tags: ["food", "video"],
      saved_at: "2026-03-10T00:00:00Z",
    },
  );
  await add("secret", [{ text: "pgbouncer secrets", axis: 0 }], {}, other);
});

afterAll(async () => {
  await deleteTestUser(user);
  await deleteTestUser(other);
});

function run(input: SearchInput, as = user) {
  const auth: Auth = { userId: as.id, db: as.db, via: "session" };
  return searchSaves(auth, searchSchema.parse(input), { embedder, reranker });
}

async function found(input: SearchInput): Promise<(string | null)[]> {
  return (await run(input)).results.map((result) => result.title);
}

describe("searching", () => {
  it("finds a save by its meaning, without a word in common", async () => {
    const { results } = await run({
      q: "make my db handle lots of connections",
    });
    expect(results[0]).toMatchObject({
      itemId: ids["pooling"],
      matchedBy: ["vector"],
      passage: { text: "Use pgbouncer in transaction mode.", highlights: [] },
    });
  });

  it("finds a save by a word, and marks it", async () => {
    const { results } = await run({ q: "sourdough", preset: "keyword" });
    expect(results).toMatchObject([
      {
        itemId: ids["bread"],
        matchedBy: ["keyword"],
        passage: { highlights: [[0, 9]] },
      },
    ]);
  });

  it("returns each save once, though several chunks match", async () => {
    const { results } = await run({ q: "pgbouncer" });
    const itemIds = results.map((result) => result.itemId);
    expect(itemIds[0]).toBe(ids["pooling"]);
    expect(new Set(itemIds).size).toBe(itemIds.length);
  });

  it("uses only the lists of the preset", async () => {
    embed.mockClear();
    await run({ q: "pgbouncer", preset: "keyword" });
    expect(embed).not.toHaveBeenCalled();

    const { results } = await run({ q: "pgbouncer", preset: "vector" });
    expect(results.flatMap((result) => result.matchedBy)).not.toContain(
      "keyword",
    );
  });

  it("shows the ranks only when asked", async () => {
    const q = "how to bake";
    expect((await run({ q })).results[0]?.debug).toBeNull();
    expect((await run({ q, debug: "1" })).results[0]?.debug).toEqual({
      keywordRank: null,
      vectorRank: 1,
      score: 1 / 61,
      rerankScore: null,
    });
  });

  it("opens a video at the moment that matched", async () => {
    const open = async (q: string) =>
      (await run({ q, preset: "keyword" })).results[0]?.openUrl;
    expect(await open("croissant")).toBe(
      "https://youtube.com/watch?v=dQw4w9WgXcQ&t=754s",
    );
    expect(await open("welcome")).toBe("https://youtu.be/dQw4w9WgXcQ");
  });
});

describe("filters", () => {
  it.each<[string, Omit<SearchInput, "q">, string[]]>([
    ["source", { sources: ["youtube"] }, ["video"]],
    ["several sources", { sources: ["youtube", "x"] }, ["video"]],
    ["tag", { tags: ["food"] }, ["bread", "video"]],
    ["any of several tags", { tags: ["video", "none"] }, ["video"]],
    [
      "date",
      { from: "2026-01-01T00:00:00+05:30", to: "2026-02-01T00:00:00Z" },
      ["bread"],
    ],
    ["opened", { opened: "true" }, ["bread"]],
    ["unopened", { opened: "false" }, ["pooling", "video"]],
    ["all at once", { tags: ["food"], opened: "false", sources: ["web"] }, []],
  ])("by %s", async (_name, filters, expected) => {
    expect((await found({ q: "how to bake", ...filters })).sort()).toEqual(
      expected,
    );
  });

  it("also apply to a search for an address", async () => {
    const q = "https://example.com/bread";
    expect(await found({ q, tags: ["food"] })).toEqual(["bread"]);
    expect(await found({ q, tags: ["video"] })).not.toContain("bread");
  });
});

describe("searching for an address", () => {
  it.each([
    "http://www.example.com/bread/?utm_source=x#top",
    "https://old.example/bread",
    "https://www.old.example/a,b",
  ])("finds the save of %s", async (q) => {
    expect((await run({ q })).results).toMatchObject([
      { itemId: ids["bread"], passage: null, matchedBy: ["url"] },
    ]);
  });

  it("searches as usual if the page isn't saved", async () => {
    const { results } = await run({ q: "https://example.com/unknown" });
    expect(results.flatMap((result) => result.matchedBy)).not.toContain("url");
  });
});

describe("when the query can't be embedded", () => {
  it("searches by words only, and says so", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    embed.mockRejectedValueOnce(new EmbeddingError("temporary", "Busy"));
    const response = await run({ q: "pgbouncer" });
    log.mockRestore();
    expect(response).toMatchObject({
      preset: "keyword",
      notice: expect.stringContaining("exact words"),
      results: [{ itemId: ids["pooling"] }],
    });
  });
});

describe("re-ranking", () => {
  it("puts the results in the re-ranker's order, and picks the passage by it", async () => {
    const { preset, results, timings } = await run({
      q: "how to bake",
      preset: "hybrid_rerank",
      debug: "1",
    });
    expect(preset).toBe("hybrid_rerank");
    expect(results.map((r) => r.itemId)).toEqual([
      ids["video"],
      ids["bread"],
      ids["pooling"],
    ]);
    expect(results[0]).toMatchObject({
      passage: { text: "Now the croissant part." },
      debug: { rerankScore: 0.9 },
    });
    expect(timings.rerank).toBeGreaterThan(0);
  });

  it("is off unless the preset asks for it", async () => {
    rerank.mockClear();
    await run({ q: "how to bake" });
    expect(rerank).not.toHaveBeenCalled();
  });

  it("gives the hybrid results if the re-ranker fails, and says so", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    rerank.mockRejectedValueOnce(new RerankError("temporary", "Busy"));
    const q = "how to bake";
    const response = await run({ q, preset: "hybrid_rerank_mmr" });
    log.mockRestore();
    expect(response).toMatchObject({
      preset: "hybrid",
      notice: expect.stringContaining("final order"),
    });
    expect(response.results).toEqual((await run({ q })).results);
  });
});

describe("varied results", () => {
  let reader: TestUser;
  beforeAll(async () => {
    reader = await createTestUser();
    // Two saves of one story, and a different one that matches a bit less.
    await add("story", [{ text: "Sourdough croissant", axis: 1 }], {}, reader);
    await add("copy", [{ text: "Sourdough croissant", axis: 1 }], {}, reader);
    await add("different", [{ text: "Sourdough pastry", axis: 7 }], {}, reader);
    await add("unrelated", [{ text: "Tax forms", axis: 8 }], {}, reader);
  });
  afterAll(() => deleteTestUser(reader));

  it("move a copy of an earlier result down, and lose nothing", async () => {
    const titles = async (preset: SearchInput["preset"]) =>
      (await run({ q: "sourdough", preset }, reader)).results.map(
        (result) => result.title,
      );
    const plain = await titles("hybrid_rerank");
    expect(plain.slice(0, 2).sort()).toEqual(["copy", "story"]);
    expect(plain.slice(2)).toEqual(["different", "unrelated"]);

    const varied = await titles("hybrid_rerank_mmr");
    expect(varied.slice(0, 2)).toEqual([plain[0], "different"]);
    expect(varied.toSorted()).toEqual(plain.toSorted());
  });
});

describe("the search log", () => {
  it("has the query, filters, results and time of a search", async () => {
    const { searchId, results } = await run({ q: "pgbouncer", tags: ["Food"] });
    const row = must(
      await user.db
        .from("search_log")
        .select("*")
        .eq("id", searchId ?? "")
        .single(),
    );
    expect(row).toMatchObject({
      user_id: user.id,
      query: "pgbouncer",
      filters: { tags: ["food"] },
      config: "hybrid",
      result_item_ids: results.map((result) => result.itemId),
      clicked_rank: null,
      latency_ms: expect.any(Number),
    });
  });
});

describe("another user", () => {
  it("finds only their own saves", async () => {
    const { results } = await run({ q: "pgbouncer" }, other);
    expect(results.map((result) => result.itemId)).toEqual([ids["secret"]]);
    const byUrl = await run({ q: "https://example.com/pooling" }, other);
    expect(byUrl.results.map((r) => r.itemId)).not.toContain(ids["pooling"]);
  });

  it("gets nothing by asking with someone else's id", async () => {
    // Row-level security, in case the server ever mixed up two users.
    const { error } = await other.db
      .from("search_log")
      .insert({ user_id: user.id, query: "planted", config: "hybrid" });
    expect(error?.code).toBe("42501");
  });
});
