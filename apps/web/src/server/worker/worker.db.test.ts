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

const failing = (error: Error): WorkerDeps => ({
  ...deps,
  fetchPage: async () => {
    throw error;
  },
});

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

describe("a saved video", () => {
  const ID = "dQw4w9WgXcQ";
  const url = `https://youtube.com/watch?v=${ID}`;
  const lines = Array.from({ length: 200 }, (_, i) => ({
    tStartMs: i * 5000,
    segs: [{ utf8: `line ${i} is about connection pooling` }],
  }));

  /** `captions` is the body of the answer, or an error. */
  const youTube = (captions: string | Error): WorkerDeps => ({
    ...deps,
    fetchPage: async (address) => {
      const isPlayer = address.includes("/player");
      if (!isPlayer && captions instanceof Error) throw captions;
      const player = {
        playabilityStatus: { status: "OK" },
        videoDetails: {
          videoId: ID,
          title: "Pooling",
          author: "Ada",
          shortDescription: "About pools.",
        },
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              { baseUrl: "/api/timedtext?v=1", languageCode: "en" },
            ],
          },
        },
      };
      return {
        url: address,
        kind: "json",
        body: isPlayer ? JSON.stringify(player) : String(captions),
      };
    },
  });
  const addVideo = async () => {
    await admin.from("items").delete().eq("user_id", user.id);
    // What the browser finds on a video's page isn't used.
    return add({
      url,
      canonical_url: url,
      source: "youtube",
      captured_text: "Comments. ".repeat(50),
    });
  };
  const requeue = (id: string, changes = {}) =>
    admin
      .from("items")
      .update({
        status: "queued",
        next_attempt_at: new Date(0).toISOString(),
        ...changes,
      })
      .eq("id", id);

  it("is searchable by its transcript, with the time of each chunk", async () => {
    const { id } = await addVideo();
    const using = youTube(JSON.stringify({ events: lines }));
    expect(await run(id, using)).toEqual({ outcome: "ready" });
    expect(await get(id)).toMatchObject({
      title: "Pooling",
      author: "Ada",
      site: "YouTube",
      error: null,
    });

    const [about, ...spoken] = await chunksOf(id);
    expect(about).toMatchObject({ text: "About pools.", metadata: {} });
    expect(spoken.length).toBeGreaterThan(2);
    for (const { text, metadata } of spoken) {
      const first = Number(/^line (\d+) /.exec(text)?.[1]);
      expect(metadata).toEqual({ t_start: first * 5 });
    }

    const found = must(
      await admin.rpc("hybrid_search", {
        p_user_id: user.id,
        p_query: '"line 150"',
        p_query_embedding: JSON.stringify(Array(1536).fill(0.1)),
        p_use_vector: false,
      }),
    );
    expect(found[0]?.chunk_text).toContain("line 150 ");
    expect(found[0]?.chunk_metadata).toHaveProperty("t_start");

    // Without asking YouTube again, a new note changes nothing else.
    await requeue(id, { note: "Mine" });
    expect(await run(id, youTube(new Error("Not asked.")))).toEqual({
      outcome: "ready",
    });
    const again = await chunksOf(id);
    const essence = (rows: typeof again) =>
      rows.map(({ text, metadata }) => ({ text, metadata }));
    expect(again[0]?.text).toBe("Mine");
    expect(essence(again.slice(1))).toEqual(essence([about!, ...spoken]));
  });

  it("is searchable by its title and description without one", async () => {
    const { id } = await addVideo();
    expect(await run(id, youTube(""))).toEqual({ outcome: "ready" });
    expect(await get(id)).toMatchObject({
      status: "ready",
      error: expect.stringContaining("transcript"),
    });
    expect(await chunksOf(id)).toMatchObject([
      { text: "About pools.", context: "Pooling | YouTube" },
    ]);
  });

  it("asks for a missing transcript again each time it is processed", async () => {
    const { id } = await addVideo();
    await run(id, youTube(""));
    expect((await get(id)).metadata).toMatchObject({ transcript: "missing" });

    // Still refused, and even the title can't be read: nothing gets worse.
    for (const using of [youTube(""), failing(new TemporaryError("Busy."))]) {
      await requeue(id, { error: null });
      expect(await run(id, using)).toEqual({ outcome: "ready" });
      expect(await get(id)).toMatchObject({
        content_text: "About pools.",
        metadata: { transcript: "missing" },
        error: expect.stringContaining("transcript"),
      });
    }

    await requeue(id, { error: null });
    await run(id, youTube(JSON.stringify({ events: lines })));
    const item = await get(id);
    expect(item.error).toBeNull();
    expect(item.metadata).not.toHaveProperty("transcript");
    expect((await chunksOf(id)).length).toBeGreaterThan(2);
  });

  it("tries a busy YouTube 3 times before going without", async () => {
    const { id } = await addVideo();
    const busy = youTube(new TemporaryError("Busy."));
    expect(await run(id, busy)).toEqual({ outcome: "retry" });
    await requeue(id);
    expect(await run(id, busy)).toEqual({ outcome: "retry" });
    await requeue(id);
    expect(await run(id, busy)).toEqual({ outcome: "ready" });
    expect(await chunksOf(id)).toHaveLength(1);
  });
});

describe("a save that fails", () => {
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

  it("stays findable by them if the site never answers", async () => {
    const { id } = await add({ note: "pgbouncer!" });
    const using = failing(new TemporaryError("Busy."));
    expect(await run(id, using)).toEqual({ outcome: "retry" });
    await admin
      .from("items")
      .update({ attempts: 4, next_attempt_at: new Date(0).toISOString() })
      .eq("id", id);
    expect(await run(id, using)).toEqual({ outcome: "ready" });
    expect((await get(id)).error).toContain("Busy.");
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
    // However long that lasts, the save doesn't run out of attempts.
    const item = await get(id);
    expect(item).toMatchObject({ status: "queued", attempts: 0 });
    expect(Date.parse(item.next_attempt_at)).toBeGreaterThan(Date.now());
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

  const saveUrl = async (url: string) =>
    must(
      await admin
        .rpc("save_item", {
          p_user_id: user.id,
          p_source: "web",
          p_url: url,
          p_canonical_url: url,
          p_note: "Again",
        })
        .single(),
    );

  it("are found by every address that led to the page", async () => {
    const moved = await add();
    const target = `${moved.url}/2024/new-place`;
    await run(moved.id, redirectTo(target));
    expect(await get(moved.id)).toMatchObject({
      canonical_url: target,
      metadata: { aliases: [moved.url] },
    });

    const short = await add();
    expect(await run(short.id, redirectTo(target))).toEqual({
      outcome: "merged",
    });
    for (const url of [target, moved.url!, short.url!]) {
      expect(await saveUrl(url)).toEqual({
        item_id: moved.id,
        duplicate: true,
      });
    }

    // A page that redirects to an address the first save had before.
    const late = await add();
    expect(await run(late.id, redirectTo(moved.url!))).toEqual({
      outcome: "merged",
    });
    expect((await get(moved.id)).metadata).toMatchObject({
      aliases: [moved.url, short.url, late.url].sort(),
    });
  });

  it("stay apart if a redirect only led to the site's blog", async () => {
    const outcomes = [];
    for (const name of ["one", "two"]) {
      const url = `https://dead.example/2020/post-${name}`;
      const { id } = await add({ url, canonical_url: url });
      outcomes.push(await run(id, redirectTo("https://dead.example/blog")));
      expect((await get(id)).canonical_url).toBe(url);
    }
    expect(outcomes).toEqual([{ outcome: "ready" }, { outcome: "ready" }]);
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
