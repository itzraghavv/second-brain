import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  anonymous,
  axisVector,
  claimItem,
  createTestUser,
  deleteTestUser,
  must,
  type TestUser,
} from "./helpers";

// User A owns one of everything. User B tries to reach it.
let a: TestUser;
let b: TestUser;
let itemId: string;
let logId: string;
let tokenId: string;

const PERMISSION_DENIED = "42501";

beforeAll(async () => {
  // One at a time, so that afterAll can delete the first if the second fails.
  a = await createTestUser();
  b = await createTestUser();

  itemId = must(
    await a.db
      .from("items")
      .insert({
        url: "https://example.com/pooling",
        canonical_url: "https://example.com/pooling",
        title: "Postgres pooling",
      })
      .select("id")
      .single(),
  ).id;

  const chunks = await admin.rpc("replace_chunks", {
    p_item_id: itemId,
    p_claim_id: await claimItem(itemId),
    p_model: "test",
    p_chunks: [
      {
        position: 0,
        context: "Postgres pooling",
        text: "Use pgbouncer in transaction mode.",
        token_count: 7,
        embedding: axisVector(0),
      },
    ],
  });
  if (chunks.error) throw chunks.error;

  logId = must(
    await a.db
      .from("search_log")
      .insert({ query: "pgbouncer", config: "hybrid" })
      .select("id")
      .single(),
  ).id;

  tokenId = must(
    await admin
      .from("api_tokens")
      .insert({
        user_id: a.id,
        name: "Chrome",
        token_hash: `test-${crypto.randomUUID()}`,
      })
      .select("id")
      .single(),
  ).id;
});

afterAll(async () => {
  await Promise.all([deleteTestUser(a), deleteTestUser(b)]);
});

describe("the owner", () => {
  it("reads their own item, chunks, search log and tokens", async () => {
    expect(must(await a.db.from("items").select("id"))).toHaveLength(1);
    expect(must(await a.db.from("chunks").select("id"))).toHaveLength(1);
    expect(must(await a.db.from("search_log").select("id"))).toHaveLength(1);
    expect(must(await a.db.from("api_tokens").select("id"))).toHaveLength(1);
  });

  it("finds their item with hybrid_search", async () => {
    const rows = must(
      await a.db.rpc("hybrid_search", {
        p_user_id: a.id,
        p_query: "pgbouncer",
        p_query_embedding: axisVector(0),
      }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ item_id: itemId, kw_rank: 1, vec_rank: 1 });
  });
});

describe("another user", () => {
  it.each(["items", "chunks", "search_log"] as const)(
    "sees nothing in %s",
    async (table) => {
      expect(must(await b.db.from(table).select("id"))).toEqual([]);
    },
  );

  it("sees none of the owner's tokens", async () => {
    expect(must(await b.db.from("api_tokens").select("id"))).toEqual([]);
  });

  it("can't update or delete the item", async () => {
    const updated = await b.db
      .from("items")
      .update({ title: "changed" })
      .eq("id", itemId)
      .select("id");
    expect(must(updated)).toEqual([]);

    const deleted = await b.db
      .from("items")
      .delete()
      .eq("id", itemId)
      .select("id");
    expect(must(deleted)).toEqual([]);

    const row = must(
      await admin.from("items").select("title").eq("id", itemId).single(),
    );
    expect(row.title).toBe("Postgres pooling");
  });

  it("can't change the search log or revoke the token", async () => {
    const log = await b.db
      .from("search_log")
      .update({ clicked_rank: 1 })
      .eq("id", logId)
      .select("id");
    expect(must(log)).toEqual([]);

    const token = await b.db
      .from("api_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", tokenId)
      .select("id");
    expect(must(token)).toEqual([]);
  });

  it("can't create rows owned by the first user", async () => {
    const item = await b.db
      .from("items")
      .insert({ user_id: a.id, url: "https://example.com/planted" });
    expect(item.error?.code).toBe(PERMISSION_DENIED);

    const log = await b.db
      .from("search_log")
      .insert({ user_id: a.id, query: "planted", config: "hybrid" });
    expect(log.error?.code).toBe(PERMISSION_DENIED);
  });

  it("can't hand their own item to the first user", async () => {
    const own = must(
      await b.db
        .from("items")
        .insert({ source: "note", note: "mine" })
        .select("id")
        .single(),
    );
    const moved = await b.db
      .from("items")
      .update({ user_id: a.id })
      .eq("id", own.id);
    expect(moved.error?.code).toBe(PERMISSION_DENIED);
  });

  it("gets nothing from hybrid_search with the first user's id", async () => {
    const rows = await b.db.rpc("hybrid_search", {
      p_user_id: a.id,
      p_query: "pgbouncer",
      p_query_embedding: axisVector(0),
    });
    expect(must(rows)).toEqual([]);
  });

  it("gets nothing from related_items for the first user's item", async () => {
    const rows = await b.db.rpc("related_items", { p_item_id: itemId });
    expect(must(rows)).toEqual([]);
  });
});

describe("limits on every signed-in user", () => {
  it("can't write chunks, even for their own item", async () => {
    const { error } = await a.db.from("chunks").insert({
      item_id: itemId,
      user_id: a.id,
      position: 1,
      text: "planted",
      token_count: 1,
    });
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  it("can't create tokens, or read or replace a token hash", async () => {
    const created = await a.db
      .from("api_tokens")
      .insert({ user_id: a.id, name: "planted", token_hash: "planted" });
    expect(created.error?.code).toBe(PERMISSION_DENIED);

    const read = await a.db.from("api_tokens").select("token_hash");
    expect(read.error?.code).toBe(PERMISSION_DENIED);

    const replaced = await a.db
      .from("api_tokens")
      .update({ token_hash: "planted" })
      .eq("id", tokenId);
    expect(replaced.error?.code).toBe(PERMISSION_DENIED);
  });
});

describe("someone who isn't signed in", () => {
  it.each(["items", "chunks", "search_log", "api_tokens"] as const)(
    "can't read %s",
    async (table) => {
      const { error } = await anonymous.from(table).select("id");
      expect(error?.code).toBe(PERMISSION_DENIED);
    },
  );

  it("can't search", async () => {
    const { error } = await anonymous.rpc("hybrid_search", {
      p_user_id: a.id,
      p_query: "pgbouncer",
      p_query_embedding: axisVector(0),
    });
    expect(error?.code).toBe(PERMISSION_DENIED);
  });
});

describe("worker functions", () => {
  it.each([
    ["a signed-in user", () => a.db],
    ["someone who isn't signed in", () => anonymous],
  ])("can't be run by %s", async (_who, db) => {
    // A limit of 0 keeps this harmless if the check ever fails on a real database.
    const claim = await db().rpc("claim_items", { p_limit: 0 });
    expect(claim.error?.code).toBe(PERMISSION_DENIED);

    const replace = await db().rpc("replace_chunks", {
      p_item_id: itemId,
      p_claim_id: crypto.randomUUID(),
      p_chunks: [],
      p_model: "test",
    });
    expect(replace.error?.code).toBe(PERMISSION_DENIED);

    const claimed = { p_item_id: itemId, p_claim_id: crypto.randomUUID() };
    const store = await db().rpc("store_page", {
      ...claimed,
      p_canonical_url: "https://example.com/other",
      p_text: "text",
    });
    expect(store.error?.code).toBe(PERMISSION_DENIED);
    const finish = await db().rpc("finish_item", {
      ...claimed,
      p_content_hash: "hash",
      p_truncated: false,
      p_model: "test",
    });
    expect(finish.error?.code).toBe(PERMISSION_DENIED);
    const wake = await db().rpc("wake_worker");
    expect(wake.error?.code).toBe(PERMISSION_DENIED);
  });
});
