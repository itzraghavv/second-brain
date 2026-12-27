import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Embedder, type Reranker } from "@sb/core";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import {
  admin,
  axisVector,
  claimItem,
  createTestUser,
  deleteTestUser,
  must,
  type TestUser,
} from "../../supabase/tests/helpers";
import { MAIN, SWEEPS } from "./configs";
import { evaluate } from "./evaluate";
import type { Label, Query } from "./files";
import { collectPool } from "./pooling";
import { cacheOnDisk, type Services } from "./services";

let user: TestUser;
let other: TestUser;
const folder = mkdtempSync(join(tmpdir(), "eval-"));

// Stands in for OpenAI: this query means what the chunk on axis 0 means.
const embed = vi.fn<Embedder["embed"]>(async (texts) =>
  texts.map((text) =>
    JSON.parse(axisVector(text === "handle lots of connections" ? 0 : 9)),
  ),
);
// Stands in for Voyage: prefers texts about bread.
const rerank = vi.fn<Reranker["rerank"]>(async (_query, texts) =>
  texts.map((text) => (text.includes("Sourdough") ? 0.9 : 0.1)),
);
const live: Services = {
  embedder: { model: "test", dims: 1536, embed },
  reranker: { model: "test", rerank },
};
const cached = cacheOnDisk(live, {
  embeddings: join(folder, "embeddings.json"),
  reranks: join(folder, "reranks.json"),
});
const [keyword, vector, , reranked, varied] = MAIN;

const url = (name: string) => `https://example.com/${name}`;

async function add(owner: TestUser, name: string, text: string, axis: number) {
  const { id } = must(
    await admin
      .from("items")
      .insert({
        user_id: owner.id,
        url: url(name),
        canonical_url: url(name),
        title: name,
      })
      .select("id")
      .single(),
  );
  const { error } = await admin.rpc("replace_chunks", {
    p_item_id: id,
    p_claim_id: await claimItem(id),
    p_model: "test",
    p_chunks: [
      { position: 0, text, token_count: 1, embedding: axisVector(axis) },
    ],
  });
  if (error) throw error;
}

beforeAll(async () => {
  user = await createTestUser();
  other = await createTestUser();
  await add(user, "pooling", "Use pgbouncer in transaction mode.", 0);
  await add(user, "bread", "Sourdough needs time.", 1);
  await add(other, "secret", "Sourdough and connections", 0);
});

afterAll(async () => {
  rmSync(folder, { recursive: true });
  await deleteTestUser(user);
  await deleteTestUser(other);
});

const queries: Query[] = [
  { id: "q001", query: "handle lots of connections", kind: "vague" },
  { id: "q002", query: "sourdough", kind: "lookup" },
  { id: "q003", query: "deleted since", kind: "lookup" },
];
const labels: Label[] = [
  { query_id: "q001", canonical_url: url("pooling"), grade: 3 },
  { query_id: "q002", canonical_url: url("bread"), grade: 2 },
  { query_id: "q003", canonical_url: url("gone"), grade: 3 },
];

function run(overrides: Partial<Parameters<typeof evaluate>[0]> = {}) {
  return evaluate({
    db: admin,
    userId: user.id,
    live,
    cached,
    queries,
    labels,
    configs: [keyword!, vector!],
    sweeps: [],
    passes: 2,
    ...overrides,
  });
}

it("scores each config on the user's own saves", async () => {
  const { items, chunks, configs, missing, skipped } = await run();
  expect({ items, chunks }).toEqual({ items: 2, chunks: 2 });

  const [byWords, byMeaning] = configs;
  // No word of the first query is in the save it is after.
  expect(byWords!.scores).toMatchObject([
    { found: [], recall: 0, ndcg: 0, similarity: null },
    { recall: 1, reciprocalRank: 1, ndcg: 1, similarity: null },
  ]);
  expect(byMeaning!.scores[0]).toMatchObject({ ndcg: 1, similarity: 0 });
  expect(byMeaning!.scores[0]!.found).toHaveLength(2);

  expect(missing).toEqual([labels[2]]);
  expect(skipped).toEqual([queries[2]]);
});

it("times real calls, and scores with remembered vectors", async () => {
  await run({ passes: 0 });
  embed.mockClear();
  expect((await run({ passes: 0 })).configs[1]!.timings).toEqual([]);
  expect(embed).not.toHaveBeenCalled();

  const { configs } = await run({ passes: 2 });
  // Two queries, twice, for each config. Only `vector` embeds, plus one call to warm up.
  expect(configs.map(({ timings }) => timings.length)).toEqual([4, 4]);
  expect(embed).toHaveBeenCalledTimes(5);
});

it("scores re-ranked results, and re-ranks for real only when timing", async () => {
  const configs = [reranked!, varied!];
  rerank.mockClear();
  const { configs: scored, sweeps } = await run({
    configs,
    sweeps: SWEEPS,
    passes: 0,
  });
  // The stand-in puts bread first, which is wrong for the first query.
  expect(scored[0]!.scores).toMatchObject([
    { reciprocalRank: 0.5 },
    { reciprocalRank: 1 },
  ]);
  expect(sweeps.map(({ name }) => name)).toEqual(SWEEPS.map((s) => s.name));
  // MMR and its sweep reorder the same answer, so there is one call per query.
  expect(rerank).toHaveBeenCalledTimes(2);

  rerank.mockClear();
  const { configs: timed } = await run({ configs, sweeps: SWEEPS, passes: 1 });
  expect(timed.map(({ timings }) => timings.length)).toEqual([2, 2]);
  // Two queries for each config, plus one call to warm up. The sweeps aren't timed.
  expect(rerank).toHaveBeenCalledTimes(5);
});

it("refuses chunks that another model embedded", async () => {
  const newer = { ...live, embedder: { ...live.embedder, model: "newer" } };
  await expect(run({ live: newer })).rejects.toThrow("newer");
});

it("pools the results of all configs, each once", async () => {
  const deps = { db: admin, ...cached };
  const pool = await collectPool(
    deps,
    user.id,
    [queries[1]!],
    [...MAIN, ...SWEEPS],
  );
  expect(pool.map((c) => c.canonical_url).sort()).toEqual([
    url("bread"),
    url("pooling"),
  ]);
});
