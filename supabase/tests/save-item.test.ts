import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  anonymous,
  createTestUser,
  deleteTestUser,
  must,
  type TestUser,
} from "./helpers";

const PERMISSION_DENIED = "42501";

let a: TestUser;
let b: TestUser;

beforeAll(async () => {
  a = await createTestUser();
  b = await createTestUser();
});

afterAll(async () => {
  await Promise.all([deleteTestUser(a), deleteTestUser(b)]);
});

interface Extra {
  p_title?: string;
  p_note?: string;
  p_selection?: string;
  p_captured_text?: string;
  p_author?: string;
  p_tags?: string[];
}

function save(user: TestUser, path: string, extra: Extra = {}) {
  const url = `https://example.com/${path}`;
  return user.db
    .rpc("save_item", {
      p_user_id: user.id,
      p_source: "web",
      p_url: url,
      p_canonical_url: url,
      ...extra,
    })
    .single();
}

async function getItem(id: string) {
  return must(await admin.from("items").select("*").eq("id", id).single());
}

/** Marks an item as processed, so a test can see whether saving again requeues it. */
async function finish(id: string, status: "ready" | "failed" = "ready") {
  const { error } = await admin
    .from("items")
    .update({ status, attempts: 3, error: status === "failed" ? "404" : null })
    .eq("id", id);
  if (error) throw error;
}

describe("save_item", () => {
  it("returns the first save when the page is saved again", async () => {
    const first = must(await save(a, "again"));
    const second = must(await save(a, "again"));
    expect(first.duplicate).toBe(false);
    expect(second).toEqual({ item_id: first.item_id, duplicate: true });
  });

  it("adds a new note, selection and tags, and processes the item again", async () => {
    const { item_id } = must(
      await save(a, "append", {
        p_note: "one",
        p_selection: "first quote",
        p_tags: ["x", "y"],
      }),
    );
    await finish(item_id);
    await save(a, "append", {
      p_note: "two",
      p_selection: "second quote",
      p_tags: ["z", "y", "w"],
    });

    expect(await getItem(item_id)).toMatchObject({
      note: "one\n\ntwo",
      selection_text: "first quote\n\nsecond quote",
      tags: ["x", "y", "z", "w"],
      status: "queued",
      attempts: 0,
    });
  });

  it("doesn't repeat a note, or process again without new text", async () => {
    const { item_id } = must(await save(a, "same", { p_note: "one\n\ntwo" }));
    await finish(item_id);
    await save(a, "same", { p_note: "two", p_tags: ["new"] });
    expect(await getItem(item_id)).toMatchObject({
      note: "one\n\ntwo",
      tags: ["new"],
      status: "ready",
    });
  });

  it("adds a note that is only part of an older one", async () => {
    const { item_id } = must(await save(a, "part", { p_note: "read later" }));
    await save(a, "part", { p_note: "read" });
    expect((await getItem(item_id)).note).toBe("read later\n\nread");
  });

  it("replaces a capture that is too short to use by a longer one", async () => {
    const { item_id } = must(
      await save(a, "short", { p_captured_text: "Accept cookies?" }),
    );
    await finish(item_id);
    await save(a, "short", { p_captured_text: "Accept?" });
    expect((await getItem(item_id)).status).toBe("ready");
    const article = "The article. ".repeat(30);
    await save(a, "short", { p_captured_text: article });
    expect(await getItem(item_id)).toMatchObject({
      captured_text: article,
      status: "queued",
    });
  });

  it("keeps the first capture, unless processing it failed", async () => {
    const old = "old ".repeat(60);
    const { item_id } = must(
      await save(a, "capture", { p_captured_text: old, p_title: "Old" }),
    );
    await finish(item_id);
    await save(a, "capture", {
      p_captured_text: "new ".repeat(90),
      p_title: "New",
    });
    expect(await getItem(item_id)).toMatchObject({
      captured_text: old,
      title: "Old",
      status: "ready",
    });

    await finish(item_id, "failed");
    await save(a, "capture", { p_captured_text: "new" });
    expect(await getItem(item_id)).toMatchObject({
      captured_text: "new",
      status: "queued",
      error: null,
    });
  });

  it("keeps every note when the same page is saved at the same moment", async () => {
    const notes = Array.from({ length: 8 }, (_, index) => `note ${index}`);
    const saves = (
      await Promise.all(notes.map((p_note) => save(a, "race", { p_note })))
    ).map(must);

    expect(saves.filter((result) => !result.duplicate)).toHaveLength(1);
    const { note } = await getItem(saves[0]?.item_id ?? "");
    expect(note?.split("\n\n").sort()).toEqual(notes);
  });

  it("treats every note without a link as a new save", async () => {
    const note = { p_user_id: a.id, p_source: "note" as const, p_note: "hi" };
    const first = must(await a.db.rpc("save_item", note).single());
    const second = must(await a.db.rpc("save_item", note).single());
    expect(second.duplicate).toBe(false);
    expect(second.item_id).not.toBe(first.item_id);
  });

  it("lets two users save the same page separately", async () => {
    const mine = must(await save(a, "shared"));
    const theirs = must(await save(b, "shared"));
    expect(theirs.duplicate).toBe(false);
    expect(theirs.item_id).not.toBe(mine.item_id);
  });

  it("can't save for someone else, or without signing in", async () => {
    await save(a, "private", { p_note: "mine" });
    const url = "https://example.com/private";
    const forged = {
      p_user_id: a.id,
      p_source: "web" as const,
      p_url: url,
      p_canonical_url: url,
      p_note: "planted",
    };
    for (const db of [b.db, anonymous]) {
      const { error } = await db.rpc("save_item", forged);
      expect(error?.code).toBe(PERMISSION_DENIED);
    }
  });
});

describe("X posts", () => {
  const url = "https://x.com/ada/status/123";
  const savePost = async (extra: Extra = {}) => {
    const { item_id } = must(
      await a.db
        .rpc("save_item", {
          p_user_id: a.id,
          p_source: "x",
          p_url: url,
          p_canonical_url: "https://x.com/i/status/123",
          ...extra,
        })
        .single(),
    );
    return getItem(item_id);
  };

  it("are degraded until their text comes from the browser", async () => {
    const link = await savePost();
    expect(link.metadata).toEqual({ capture: "degraded" });
    await finish(link.id);

    const captured = await savePost({
      p_captured_text: "Use a po…",
      p_author: "Ada (@ada)",
    });
    expect(captured).toMatchObject({
      id: link.id,
      author: "Ada (@ada)",
      metadata: {},
      status: "queued",
    });
  });

  it("take a longer capture, but never a shorter one", async () => {
    const long = "Use a pool, for the whole of it";
    expect(await savePost({ p_captured_text: long })).toMatchObject({
      captured_text: long,
    });
    expect(await savePost({ p_captured_text: "Use" })).toMatchObject({
      captured_text: long,
      author: "Ada (@ada)",
    });
  });
});

describe("notes", () => {
  it("can't be empty", async () => {
    const { error } = await a.db
      .from("items")
      .insert({ source: "note", title: "no text" });
    expect(error?.code).toBe("23514");
  });
});
