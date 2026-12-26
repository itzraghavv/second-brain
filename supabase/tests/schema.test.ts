import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  axisVector,
  claimItem,
  createTestUser,
  deleteTestUser,
  isLocalDatabase,
  must,
  type TestUser,
} from "./helpers";

let user: TestUser;

beforeAll(async () => {
  user = await createTestUser();
});

afterAll(async () => {
  await deleteTestUser(user);
});

async function addItem(path: string) {
  const url = `https://example.com/${path}`;
  return must(
    await user.db
      .from("items")
      .insert({ url, canonical_url: url, title: path })
      .select("id, status")
      .single(),
  );
}

/** Finishes a claim. Returns whether the claim was still the current one. */
async function finish(
  itemId: string,
  claimId: string,
  axis: number,
  text = "some text",
) {
  return must(
    await admin.rpc("replace_chunks", {
      p_item_id: itemId,
      p_claim_id: claimId,
      p_model: "test",
      p_chunks: [
        { position: 0, text, token_count: 2, embedding: axisVector(axis) },
      ],
    }),
  );
}

async function embed(itemId: string, axis: number, text?: string) {
  expect(await finish(itemId, await claimItem(itemId), axis, text)).toBe(true);
}

async function chunkTexts(itemId: string) {
  return must(
    await admin.from("chunks").select("text").eq("item_id", itemId),
  ).map((chunk) => chunk.text);
}

async function getItem(id: string) {
  return must(await admin.from("items").select("*").eq("id", id).single());
}

describe("items", () => {
  it("start out queued", async () => {
    expect((await addItem("queued")).status).toBe("queued");
  });

  it("allow each canonical URL once per user, and any number of notes", async () => {
    await addItem("twice");
    const again = await user.db.from("items").insert({
      url: "https://example.com/twice",
      canonical_url: "https://example.com/twice",
    });
    expect(again.error?.code).toBe("23505");

    const notes = await user.db.from("items").insert([
      { source: "note", note: "one" },
      { source: "note", note: "two" },
    ]);
    expect(notes.error).toBeNull();
  });

  it("need a URL unless they are notes", async () => {
    const { error } = await user.db.from("items").insert({ title: "no url" });
    expect(error?.code).toBe("23514");
  });
});

describe("replace_chunks", () => {
  it("swaps the chunks and averages the embedding", async () => {
    const { id } = await addItem("replace");
    await embed(id, 0, "old words");
    await embed(id, 1, "new words");

    const chunks = must(
      await user.db.from("chunks").select("text, user_id").eq("item_id", id),
    );
    expect(chunks).toEqual([{ text: "new words", user_id: user.id }]);

    const { embedding } = await getItem(id);
    expect(JSON.parse(embedding ?? "[]")[1]).toBe(1);
  });

  it("marks a claimed item ready", async () => {
    const { id } = await addItem("claimed");
    await embed(id, 0);
    expect(await getItem(id)).toMatchObject({
      status: "ready",
      claim_id: null,
      locked_until: null,
    });
  });

  it("leaves an item queued if it was saved again meanwhile", async () => {
    const { id } = await addItem("saved-again");
    const claimId = await claimItem(id);
    await admin.from("items").update({ status: "queued" }).eq("id", id);
    expect(await finish(id, claimId, 0)).toBe(true);
    expect((await getItem(id)).status).toBe("queued");
  });

  it("ignores a worker whose item was claimed again", async () => {
    const { id } = await addItem("late-worker");
    const late = await claimItem(id);
    const current = await claimItem(id);

    // Too late while the new worker is busy, and after it has finished.
    expect(await finish(id, late, 0, "old text")).toBe(false);
    expect((await getItem(id)).status).toBe("processing");
    expect(await finish(id, current, 1, "new text")).toBe(true);
    expect(await finish(id, late, 0, "old text")).toBe(false);

    expect(await chunkTexts(id)).toEqual(["new text"]);
  });

  it("never writes to a new item that reuses a deleted item's id", async () => {
    const { id } = await addItem("deleted");
    const claimId = await claimItem(id);
    must(await user.db.from("items").delete().eq("id", id).select("id"));
    must(
      await user.db
        .from("items")
        .insert({ id, source: "note", note: "new" })
        .select("id"),
    );

    expect(await finish(id, claimId, 0)).toBe(false);
    expect(await chunkTexts(id)).toEqual([]);
  });
});

describe("api_tokens", () => {
  it("can be renamed after they are revoked, but not brought back", async () => {
    const { id } = must(
      await admin
        .from("api_tokens")
        .insert({
          user_id: user.id,
          name: "Chrome",
          token_hash: `test-${crypto.randomUUID()}`,
        })
        .select("id")
        .single(),
    );
    const update = async (values: {
      name?: string;
      revoked_at?: string | null;
    }) =>
      must(
        await user.db
          .from("api_tokens")
          .update(values)
          .eq("id", id)
          .select("name, revoked_at")
          .single(),
      );

    const { revoked_at } = await update({
      revoked_at: new Date().toISOString(),
    });
    expect(revoked_at).not.toBeNull();
    expect(await update({ name: "Old laptop", revoked_at: null })).toEqual({
      name: "Old laptop",
      revoked_at,
    });
  });
});

describe("related_items", () => {
  it("puts the closest item first and leaves out the item itself", async () => {
    const [first, twin, other] = await Promise.all([
      addItem("first"),
      addItem("twin"),
      addItem("other"),
    ]);
    await embed(first.id, 7);
    await embed(twin.id, 7);
    await embed(other.id, 8);

    const rows = must(
      await user.db.rpc("related_items", { p_item_id: first.id }),
    );
    expect(rows[0]).toMatchObject({ item_id: twin.id, similarity: 1 });
    expect(rows.map((row) => row.item_id)).not.toContain(first.id);
  });

  it("returns nothing for an item that isn't embedded yet", async () => {
    await embed((await addItem("embedded")).id, 9);
    const { id } = await addItem("not-embedded");
    const { data } = await user.db.rpc("related_items", { p_item_id: id });
    expect(data).toEqual([]);
  });
});

describe("hybrid_search", () => {
  it("applies filters to both lists", async () => {
    const { id } = await addItem("filtered");
    await embed(id, 20, "zebra crossing");
    await user.db
      .from("items")
      .update({ tags: ["animals"] })
      .eq("id", id);

    const search = async (tags: string[]) =>
      must(
        await user.db.rpc("hybrid_search", {
          p_user_id: user.id,
          p_query: "zebra",
          p_query_embedding: axisVector(20),
          p_tags: tags,
        }),
      ).map((row) => row.item_id);

    expect(await search(["animals"])).toEqual([id]);
    expect(await search(["cooking"])).toEqual([]);
  });

  it("can use one list only", async () => {
    const { id } = await addItem("one-list");
    await embed(id, 30, "giraffe");

    const [keyword] = must(
      await user.db.rpc("hybrid_search", {
        p_user_id: user.id,
        p_query: "giraffe",
        p_query_embedding: axisVector(30),
        p_use_vector: false,
      }),
    );
    expect(keyword).toMatchObject({ item_id: id, kw_rank: 1, vec_rank: null });

    const byVector = must(
      await user.db.rpc("hybrid_search", {
        p_user_id: user.id,
        p_query: "giraffe",
        p_query_embedding: axisVector(30),
        p_use_keyword: false,
      }),
    );
    // Rows come back in no particular order; the ranks carry it.
    const closest = byVector.find((row) => row.vec_rank === 1);
    expect(closest).toMatchObject({ item_id: id, kw_rank: null });
  });
});

// Claiming takes whatever is due, which on a shared database could be real saves.
describe.runIf(isLocalDatabase)("claim_items", () => {
  const claim = async (limit = 1000) =>
    must(await admin.rpc("claim_items", { p_limit: limit })).map(
      (row) => row.id,
    );

  it("leases a due item once, and again when the lease has expired", async () => {
    const { id } = await addItem("lease");

    expect(await claim()).toContain(id);
    expect(await getItem(id)).toMatchObject({
      status: "processing",
      attempts: 1,
    });
    expect(await claim()).not.toContain(id);

    await admin
      .from("items")
      .update({ locked_until: new Date(Date.now() - 1000).toISOString() })
      .eq("id", id);
    const { claim_id: firstClaim } = await getItem(id);
    expect(await claim()).toContain(id);
    const again = await getItem(id);
    expect(again.attempts).toBe(2);
    expect(again.claim_id).not.toBe(firstClaim);
  });

  it("waits for next_attempt_at", async () => {
    const { id } = await addItem("later");
    await admin
      .from("items")
      .update({ next_attempt_at: new Date(Date.now() + 60_000).toISOString() })
      .eq("id", id);
    expect(await claim()).not.toContain(id);
  });

  it("never gives one item to two workers", async () => {
    await Promise.all(
      Array.from({ length: 10 }, (_, index) => addItem(`race-${index}`)),
    );
    const claimed = (await Promise.all([claim(5), claim(5), claim(5)])).flat();
    expect(new Set(claimed).size).toBe(claimed.length);
  });
});
