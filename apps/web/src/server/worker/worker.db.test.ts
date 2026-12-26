import { type Embedder, EmbeddingError } from "@sb/core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  admin,
  createTestUser,
  deleteTestUser,
  isLocalDatabase,
  must,
  type TestUser,
} from "../../../../../supabase/tests/helpers";
import { drainQueue } from ".";
import { PermanentError, TemporaryError } from "./errors";
import type { FetchPage } from "./fetch-page";
import { processItem, retryDelayMs, type WorkerDeps } from "./process";

let user: TestUser;

beforeAll(async () => {
  user = await createTestUser();
});

afterAll(() => deleteTestUser(user));

const PAGE_TEXT = "A page about connection pooling. ".repeat(10).trim();

// Random, because hundreds of equal vectors would break the search index for other tests.
const embed = vi.fn<Embedder["embed"]>(async (texts) =>
  texts.map(() => Array.from({ length: 1536 }, () => Math.random() - 0.5)),
);
const fetchPage = vi.fn<FetchPage>(async (url) => ({
  url,
  kind: "html",
  body: `<html><head><title>Fetched</title></head><body><p>${PAGE_TEXT}</p></body></html>`,
}));
const deps: WorkerDeps = {
  db: admin,
  embedder: { model: "test", dims: 1536, embed },
  fetchPage,
};

let counter = 0;
async function add(values: Record<string, unknown> = {}) {
  const url = `https://site-${++counter}.example/page`;
  return must(
    await admin
      .from("items")
      .insert({ user_id: user.id, url, canonical_url: url, ...values })
      .select("*")
      .single(),
  );
}

async function claim(id: string) {
  const [item] = must(await admin.rpc("claim_items", { p_item_id: id }));
  if (!item) throw new Error("The item wasn't due.");
  return item;
}

const run = async (id: string, using = deps) =>
  processItem(await claim(id), using);

const get = async (id: string) =>
  must(await admin.from("items").select("*").eq("id", id).single());

const chunksOf = async (id: string) =>
  must(
    await admin.from("chunks").select("*").eq("item_id", id).order("position"),
  );

describe("a save that works", () => {
  it("is fetched, chunked, embedded and marked ready", async () => {
    const { id } = await add();
    expect(await run(id)).toEqual({ outcome: "ready" });
    expect(await get(id)).toMatchObject({
      status: "ready",
      title: "Fetched",
      content_text: PAGE_TEXT,
      claim_id: null,
      error: null,
    });
    expect(await chunksOf(id)).toMatchObject([
      { text: PAGE_TEXT, embedding_model: "test" },
    ]);
  });

  it("uses the text from the browser, and keeps the user's title", async () => {
    fetchPage.mockClear();
    const { id } = await add({ captured_text: PAGE_TEXT, title: "Mine" });
    await run(id);
    expect(fetchPage).not.toHaveBeenCalled();
    expect(await get(id)).toMatchObject({ status: "ready", title: "Mine" });
  });

  it("can be a note", async () => {
    const { id } = await add({
      url: null,
      canonical_url: null,
      source: "note",
      note: "Buy milk",
    });
    expect(await run(id)).toEqual({ outcome: "ready" });
    expect(await chunksOf(id)).toMatchObject([{ text: "Buy milk" }]);
  });

  it("can have as many chunks as we allow", async () => {
    const words = "Every sentence here is a little different, number ";
    const text = Array.from({ length: 12_000 }, (_, i) => `${words}${i}.`);
    const { id } = await add({ captured_text: text.join(" ") });
    expect(await run(id)).toEqual({ outcome: "ready" });
    expect(await chunksOf(id)).toHaveLength(300);
    expect((await get(id)).metadata).toMatchObject({ truncated: true });
  });

  it("is only embedded and fetched again if its text changed", async () => {
    const { id } = await add();
    await run(id);
    embed.mockClear();
    fetchPage.mockClear();

    const requeue = { status: "queued" as const };
    await admin.from("items").update(requeue).eq("id", id);
    expect(await run(id)).toEqual({ outcome: "ready" });
    expect(embed).not.toHaveBeenCalled();
    expect(await chunksOf(id)).toHaveLength(1);

    await admin
      .from("items")
      .update({ ...requeue, note: "New" })
      .eq("id", id);
    await run(id);
    expect(embed).toHaveBeenCalledOnce();
    expect(fetchPage).not.toHaveBeenCalled();
    expect((await chunksOf(id))[0]?.text).toBe("New");
  });
});

describe("an X post", () => {
  const post = (id: number) => ({
    source: "x" as const,
    url: `https://x.com/ada/status/${id}`,
    canonical_url: `https://x.com/i/status/${id}`,
  });

  it("uses the text from the browser, however short", async () => {
    fetchPage.mockClear();
    const { id } = await add({ ...post(1), captured_text: "Use a pool" });
    expect(await run(id)).toEqual({ outcome: "ready" });
    expect(fetchPage).not.toHaveBeenCalled();
    expect(await chunksOf(id)).toMatchObject([{ text: "Use a pool" }]);
  });

  it("falls back to the public embed, and says so", async () => {
    const { id, canonical_url } = await add(post(2));
    const result = await run(id, {
      ...deps,
      fetchPage: async (url) => ({
        url,
        kind: "json",
        body: JSON.stringify({
          author_name: "Ada",
          author_url: "https://x.com/ada",
          html: "<blockquote><p>Use a pool</p></blockquote>",
        }),
      }),
    });
    expect(result).toEqual({ outcome: "ready" });
    expect(await get(id)).toMatchObject({
      canonical_url,
      title: "Ada (@ada): Use a pool",
      author: "Ada (@ada)",
      content_text: "Use a pool",
      metadata: { capture: "degraded" },
    });
  });
});

describe("a save that fails", () => {
  const failing = (error: Error): WorkerDeps => ({
    ...deps,
    fetchPage: async () => {
      throw error;
    },
  });
  const embedFailing = (error: EmbeddingError): WorkerDeps => ({
    ...deps,
    embedder: {
      ...deps.embedder,
      embed: async () => {
        throw error;
      },
    },
  });

  it("fails at once if trying again can't help", async () => {
    const { id } = await add();
    const result = await run(id, failing(new PermanentError("Gone.")));
    expect(result).toEqual({ outcome: "failed" });
    expect(await get(id)).toMatchObject({
      status: "failed",
      attempts: 1,
      error: "Gone.",
    });
  });

  it("stays findable by the user's own words", async () => {
    const { id } = await add({ note: "pgbouncer!" });
    const result = await run(id, failing(new PermanentError("Gone.")));
    expect(result).toEqual({ outcome: "ready" });
    expect(await get(id)).toMatchObject({
      status: "ready",
      error: expect.stringContaining("Gone."),
    });
    expect(await chunksOf(id)).toMatchObject([{ text: "pgbouncer!" }]);
  });

  it("waits longer after each temporary error, and gives up after 5", async () => {
    const { id } = await add();
    const using = failing(new TemporaryError("Busy."));
    for (let attempt = 1; attempt <= 4; attempt++) {
      expect(await run(id, using)).toEqual({ outcome: "retry" });
      const item = await get(id);
      expect(item).toMatchObject({ status: "queued", attempts: attempt });
      const wait = Date.parse(item.next_attempt_at) - Date.now();
      expect(wait / retryDelayMs(attempt)).toBeCloseTo(1, 0);
      await admin
        .from("items")
        .update({ next_attempt_at: new Date(0).toISOString() })
        .eq("id", id);
    }
    expect(await run(id, using)).toEqual({ outcome: "failed" });
  });

  it("waits as long as the site asks, up to a day", () => {
    expect(retryDelayMs(1)).toBe(60_000);
    expect(retryDelayMs(1, 90_000)).toBe(90_000);
    expect(retryDelayMs(1, 1e12)).toBe(24 * 60 * 60_000);
    expect(retryDelayMs(20)).toBe(30 * 60_000);
  });

  it("isn't blamed for a bad key or an empty budget", async () => {
    const { id } = await add();
    const error = new EmbeddingError("setup", "Wrong key");
    const result = await run(id, embedFailing(error));
    expect(result).toEqual({ outcome: "retry", stop: "Wrong key" });
    // The page was stored, so the next attempt doesn't fetch it again.
    expect(await get(id)).toMatchObject({
      status: "queued",
      attempts: 0,
      content_text: PAGE_TEXT,
    });
  });

  it("stops the worker when OpenAI is down, but not for one bad text", async () => {
    const { id } = await add();
    const down = new EmbeddingError("temporary", "Down");
    expect(await run(id, embedFailing(down))).toEqual({
      outcome: "retry",
      stop: "Down",
    });
    const other = await add();
    const refused = new EmbeddingError("input", "Refused");
    expect(await run(other.id, embedFailing(refused))).toEqual({
      outcome: "failed",
    });
  });
});

describe("a save that changes while it is processed", () => {
  it("stays queued if it was saved again, also after a failure", async () => {
    const saveAgain = async (id: string) =>
      must(
        await admin.rpc("save_item", {
          p_user_id: user.id,
          p_source: "web",
          p_url: (await get(id)).url ?? "",
          p_canonical_url: (await get(id)).canonical_url ?? "",
          p_note: "Added meanwhile",
        }),
      );
    for (const error of [undefined, new PermanentError("Gone.")]) {
      const { id } = await add();
      await run(id, {
        ...deps,
        fetchPage: async (url) => {
          await saveAgain(id);
          if (error) throw error;
          return fetchPage(url);
        },
      });
      expect(await get(id)).toMatchObject({
        status: "queued",
        error: null,
        note: "Added meanwhile",
      });
    }
  });

  it("is left alone if another worker has it now", async () => {
    const { id } = await add();
    const late = await claim(id);
    await admin
      .from("items")
      .update({ locked_until: new Date(0).toISOString() })
      .eq("id", id);
    const current = await claim(id);

    expect(await processItem(late, deps)).toEqual({ outcome: "stale" });
    const failing = {
      ...deps,
      fetchPage: async () => {
        throw new PermanentError("Gone.");
      },
    };
    expect(await processItem(late, failing)).toEqual({ outcome: "stale" });
    expect(await get(id)).toMatchObject({
      status: "processing",
      claim_id: current.claim_id,
    });
  });
});

describe("two saves of the same page", () => {
  const redirectTo = (target: string): WorkerDeps => ({
    ...deps,
    fetchPage: async () => fetchPage(target),
  });

  it("become one, with the notes and tags of both", async () => {
    const kept = await add({ note: "First", tags: ["a"] });
    await run(kept.id);
    const short = await add({ note: "Second", tags: ["b"] });
    expect(await run(short.id, redirectTo(kept.url ?? ""))).toEqual({
      outcome: "merged",
    });

    const gone = await admin.from("items").select("id").eq("id", short.id);
    expect(gone.data).toEqual([]);
    expect(await get(kept.id)).toMatchObject({
      note: "First\n\nSecond",
      tags: ["a", "b"],
      status: "queued",
      metadata: { merged_urls: [short.url] },
    });
  });

  it("stay apart if they belong to different users", async () => {
    const other = await createTestUser();
    try {
      const theirs = await add({ user_id: other.id });
      const mine = await add();
      expect(await run(mine.id, redirectTo(theirs.url ?? ""))).toEqual({
        outcome: "ready",
      });
      expect((await get(theirs.id)).status).toBe("queued");
    } finally {
      await deleteTestUser(other);
    }
  });
});

describe("a save whose worker dies every time", () => {
  it("fails after 5 attempts instead of being claimed again", async () => {
    const { id } = await add();
    const crashed = (attempts: number) =>
      admin
        .from("items")
        .update({
          status: "processing",
          attempts,
          locked_until: new Date(0).toISOString(),
        })
        .eq("id", id);

    await crashed(4);
    expect((await claim(id)).attempts).toBe(5);
    await crashed(5);
    const claimed = await admin.rpc("claim_items", { p_item_id: id });
    expect(claimed.data).toEqual([]);
    expect(await get(id)).toMatchObject({
      status: "failed",
      error: expect.stringContaining("stopped unexpectedly"),
    });
  });
});

// Draining takes whatever is due, which on a shared database could be real saves.
describe.runIf(isLocalDatabase)("draining the queue", () => {
  it("processes everything that is due and counts the outcomes", async () => {
    await admin.from("items").delete().eq("user_id", user.id);
    const good = await Promise.all([add(), add(), add(), add(), add()]);
    const bad = await add({ url: "https://bad.example/" });
    const result = await drainQueue({
      ...deps,
      fetchPage: async (url) => {
        if (url === bad.url) throw new PermanentError("Gone.");
        return fetchPage(url);
      },
    });
    expect(result.stopped).toBeUndefined();
    expect(result.ready).toBeGreaterThanOrEqual(good.length);
    expect(result.failed).toBeGreaterThanOrEqual(1);
    for (const { id } of good) expect((await get(id)).status).toBe("ready");
  });

  it("stops early when every save would fail, and leaves the rest queued", async () => {
    await admin.from("items").delete().eq("user_id", user.id);
    const items = await Promise.all(Array.from({ length: 12 }, () => add()));
    const result = await drainQueue({
      ...deps,
      embedder: {
        ...deps.embedder,
        embed: async () => {
          throw new EmbeddingError("setup", "Wrong key");
        },
      },
    });
    expect(result.stopped).toBe("Wrong key");
    expect(result.failed).toBe(0);
    const untouched = await Promise.all(items.map(({ id }) => get(id)));
    expect(untouched.every(({ status }) => status === "queued")).toBe(true);
    expect(untouched.some(({ error }) => error === null)).toBe(true);
  });
});
