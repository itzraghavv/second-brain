import { type Embedder, EmbeddingError } from "@sb/core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  admin,
  anonymous,
  axisVector,
  claimItem,
  createTestUser,
  deleteTestUser,
  must,
  type TestUser,
} from "../../../../supabase/tests/helpers";
import type { Auth } from "./auth";
import { listTags, openItem } from "./items";
import { searchSaves } from "./search";

let user: TestUser;
let other: TestUser;
let video: string;
let note: string;
let secret: string;

// Searching by words is enough here.
const embedder: Embedder = {
  model: "none",
  dims: 0,
  async embed() {
    throw new EmbeddingError("setup", "Not in this test.");
  },
};

const auth = (as = user): Auth => ({
  userId: as.id,
  db: as.db,
  via: "session",
});

async function add(owner: TestUser, values: Record<string, unknown>) {
  const { id } = must(
    await admin
      .from("items")
      .insert({ user_id: owner.id, ...values })
      .select("id")
      .single(),
  );
  const { error } = await admin.rpc("replace_chunks", {
    p_item_id: id,
    p_claim_id: await claimItem(id),
    p_model: "test",
    p_chunks: [
      {
        position: 0,
        text: "How pgbouncer works",
        token_count: 1,
        embedding: axisVector(0),
      },
    ],
  });
  if (error) throw error;
  return id;
}

async function search(as = user) {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const response = await searchSaves(
    auth(as),
    { q: "pgbouncer" },
    { embedder },
  );
  log.mockRestore();
  return { ...response, searchId: response.searchId ?? "" };
}

async function click(searchId: string) {
  return must(
    await admin
      .from("search_log")
      .select("clicked_item_id, clicked_rank")
      .eq("id", searchId)
      .single(),
  );
}

const NO_CLICK = { clicked_item_id: null, clicked_rank: null };

beforeAll(async () => {
  user = await createTestUser();
  other = await createTestUser();
  video = await add(user, {
    url: "https://youtu.be/dQw4w9WgXcQ",
    canonical_url: "https://youtube.com/watch?v=dQw4w9WgXcQ",
    source: "youtube",
    tags: ["databases", "talks"],
  });
  note = await add(user, {
    note: "pgbouncer",
    source: "note",
    tags: ["databases"],
  });
  secret = await add(other, {
    url: "https://example.com/secret",
    canonical_url: "https://example.com/secret",
    tags: ["private"],
  });
});

afterAll(async () => {
  await deleteTestUser(user);
  await deleteTestUser(other);
});

describe("opening a save", () => {
  it("counts it and says where to go", async () => {
    expect(await openItem(auth(), video)).toBe("https://youtu.be/dQw4w9WgXcQ");
    expect(await openItem(auth(), video, { moment: 754 })).toBe(
      "https://youtube.com/watch?v=dQw4w9WgXcQ&t=754s",
    );
    const row = must(
      await user.db
        .from("items")
        .select("open_count, last_opened_at")
        .eq("id", video)
        .single(),
    );
    expect(row).toEqual({
      open_count: 2,
      last_opened_at: expect.any(String),
    });
  });

  it("has no address for a note", async () => {
    expect(await openItem(auth(), note)).toBeNull();
  });

  it("notes the click and its rank on the search", async () => {
    const { searchId, results } = await search();
    expect(await click(searchId)).toEqual(NO_CLICK);
    for (const [index, { itemId }] of results.entries()) {
      await openItem(auth(), itemId, { searchId });
      expect(await click(searchId)).toEqual({
        clicked_item_id: itemId,
        clicked_rank: index + 1,
      });
    }
    expect(results).toHaveLength(2);
  });

  it("doesn't note a save that the search didn't find", async () => {
    const { searchId } = await search();
    const elsewhere = must(
      await user.db
        .from("items")
        .insert({ note: "Unrelated", source: "note" })
        .select("id")
        .single(),
    ).id;
    expect(await openItem(auth(), elsewhere, { searchId })).toBeNull();
    expect(await click(searchId)).toEqual(NO_CLICK);
  });
});

describe("another user's data", () => {
  // With an extension token the client skips row-level security, so try both.
  const ways = [
    ["signed in", () => auth()],
    ["with the secret key", (): Auth => ({ ...auth(), db: admin })],
  ] as const;

  it.each(ways)("can't be opened %s", async (_name, who) => {
    expect(await openItem(who(), secret)).toBeUndefined();
    const row = must(
      await admin
        .from("items")
        .select("open_count, last_opened_at")
        .eq("id", secret)
        .single(),
    );
    expect(row).toEqual({ open_count: 0, last_opened_at: null });
  });

  it.each(ways)("doesn't get a click %s", async (_name, who) => {
    const { searchId } = await search(other);
    // Even if that search had somehow listed this user's save.
    await admin
      .from("search_log")
      .update({ result_item_ids: [video] })
      .eq("id", searchId);
    await openItem(who(), video, { searchId });
    expect(await click(searchId)).toEqual(NO_CLICK);
  });

  it.each(ways)("isn't in the tags %s", async (_name, who) => {
    expect(await listTags(who())).toEqual(["databases", "talks"]);
  });

  it("is out of reach without signing in", async () => {
    const { error } = await anonymous.rpc("open_item", {
      p_user_id: other.id,
      p_item_id: secret,
    });
    expect(error?.code).toBe("42501");
  });
});
