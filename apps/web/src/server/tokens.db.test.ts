import {
  createdTokenSchema,
  itemPageSchema,
  searchResponseSchema,
} from "@sb/shared";
import { NextRequest } from "next/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  admin,
  axisVector,
  claimItem,
  createTestUser,
  deleteTestUser,
  must,
  type TestUser,
} from "../../../../supabase/tests/helpers";
import * as importRoute from "@/app/api/imports/bookmarks/route";
import * as relatedRoute from "@/app/api/items/[id]/related/route";
import * as retryRoute from "@/app/api/items/[id]/retry/route";
import * as itemRoute from "@/app/api/items/[id]/route";
import * as itemsRoute from "@/app/api/items/route";
import * as drainRoute from "@/app/api/jobs/drain/route";
import * as searchRoute from "@/app/api/search/route";
import * as meRoute from "@/app/api/me/route";
import * as tokenRoute from "@/app/api/tokens/[id]/route";
import * as tokensRoute from "@/app/api/tokens/route";

// Runs the real API routes against the real database. Only the browser session is faked,
// because reading its cookie needs a running Next.js server.

let session: TestUser | undefined;
vi.mock("@/server/supabase", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/supabase")>()),
  createSessionClient: async () => {
    if (session) return session.db;
    const { anonymous } = await import("../../../../supabase/tests/helpers");
    return anonymous;
  },
}));

// Work after the response needs a running server too, and would start the worker.
const after = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after,
}));

let a: TestUser;
let b: TestUser;
let tokenA: string;
let itemA: string;
let itemB: string;

beforeAll(async () => {
  a = await createTestUser();
  b = await createTestUser();
  tokenA = (await createToken(a)).token;
  [itemA, itemB] = await Promise.all([saveAs(a), saveAs(b)]);
});

afterAll(async () => {
  await Promise.all([deleteTestUser(a), deleteTestUser(b)]);
});

/** Runs a request as someone signed in to the web app. */
async function as<T>(user: TestUser, run: () => Promise<T>): Promise<T> {
  session = user;
  try {
    return await run();
  } finally {
    session = undefined;
  }
}

function request(method: string, path: string, token?: string, body?: unknown) {
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function createToken(user: TestUser, name = "Test") {
  const response = await as(user, () =>
    tokensRoute.POST(request("POST", "/api/tokens", undefined, { name })),
  );
  expect(response.status).toBe(201);
  return createdTokenSchema.parse(await response.json());
}

async function saveAs(user: TestUser): Promise<string> {
  return must(
    await user.db
      .from("items")
      .insert({
        url: "https://example.com/shared",
        canonical_url: "https://example.com/shared",
        title: "Private",
        tags: ["mine"],
      })
      .select("id")
      .single(),
  ).id;
}

function list(token?: string, query = "") {
  return itemsRoute.GET(request("GET", `/api/items${query}`, token));
}

describe("a token", () => {
  it("is stored only as a hash", async () => {
    const row = must(
      await admin.from("api_tokens").select("*").eq("user_id", a.id).single(),
    );
    expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(tokenA);
  });

  it("is listed without the token itself", async () => {
    const response = await as(a, () =>
      tokensRoute.GET(request("GET", "/api/tokens")),
    );
    const text = await response.text();
    expect(JSON.parse(text).tokens).toHaveLength(1);
    expect(text).not.toContain("sb_pat_");
  });

  it("saves to its owner's account, and records that it was used", async () => {
    const { token, id } = await createToken(a);
    const response = await itemsRoute.POST(
      request("POST", "/api/items", token, { note: "From the extension" }),
    );
    expect(response.status).toBe(201);
    const { item } = await response.json();

    const saved = must(
      await admin.from("items").select("user_id").eq("id", item.id).single(),
    );
    expect(saved.user_id).toBe(a.id);

    const used = must(
      await admin.from("api_tokens").select("last_used_at").eq("id", id),
    );
    expect(used[0]?.last_used_at).not.toBeNull();
  });

  it("stops working once it is revoked", async () => {
    const { token, id } = await createToken(a);
    expect((await list(token)).status).toBe(200);

    const revoked = await as(a, () =>
      tokenRoute.DELETE(request("DELETE", `/api/tokens/${id}`), context(id)),
    );
    expect(revoked.status).toBe(204);
    expect((await list(token)).status).toBe(401);
  });

  it("can't be revoked by someone else", async () => {
    const { token, id } = await createToken(a);
    const response = await as(b, () =>
      tokenRoute.DELETE(request("DELETE", `/api/tokens/${id}`), context(id)),
    );
    expect(response.status).toBe(404);
    expect((await list(token)).status).toBe(200);
  });
});

// The client behind a token skips row-level security, so nothing but the routes' own
// filters stands between A's token and B's data.
describe("A's token and B's data", () => {
  it("says that the account is A's", async () => {
    const response = await meRoute.GET(request("GET", "/api/me", tokenA));
    expect(await response.json()).toEqual({ id: a.id });
  });

  // No status filter here: another test file claims items while this one runs.
  it.each(["", "?source=web", "?tag=mine", "?opened=false"])(
    "lists only A's saves for /api/items%s",
    async (query) => {
      const { items } = itemPageSchema.parse(
        await (await list(tokenA, query)).json(),
      );
      const ids = items.map((item) => item.id);
      expect(ids).toContain(itemA);
      expect(ids).not.toContain(itemB);
    },
  );

  it("can't open B's save", async () => {
    const own = await itemRoute.GET(
      request("GET", `/api/items/${itemA}`, tokenA),
      context(itemA),
    );
    expect(own.status).toBe(200);

    const other = await itemRoute.GET(
      request("GET", `/api/items/${itemB}`, tokenA),
      context(itemB),
    );
    expect(other.status).toBe(404);
  });

  it("can't see what is related to B's save", async () => {
    const related = (id: string) =>
      relatedRoute.GET(
        request("GET", `/api/items/${id}/related`, tokenA),
        context(id),
      );
    expect((await related(itemA)).status).toBe(200);
    expect((await related(itemB)).status).toBe(404);
  });

  it("saving a page that B also saved leaves B's save alone", async () => {
    const response = await itemsRoute.POST(
      request("POST", "/api/items", tokenA, {
        url: "https://example.com/shared",
        note: "From A",
      }),
    );
    expect(await response.json()).toMatchObject({
      duplicate: true,
      item: { id: itemA },
    });

    const other = must(
      await admin.from("items").select("note").eq("id", itemB).single(),
    );
    expect(other.note).toBeNull();
  });

  it("imports bookmarks for A only", async () => {
    const imported = "https://example.com/imported-with-a-token";
    const response = await importRoute.POST(
      request("POST", "/api/imports/bookmarks", tokenA, {
        bookmarks: [
          { url: "https://example.com/shared", title: "From A" },
          { url: imported },
        ],
      }),
    );
    expect(await response.json()).toEqual({
      added: 1,
      alreadySaved: 1,
      skipped: 0,
    });

    const other = must(
      await admin.from("items").select("title").eq("id", itemB).single(),
    );
    expect(other.title).toBe("Private");
    const owners = must(
      await admin
        .from("items")
        .select("user_id")
        .eq("url", imported)
        .in("user_id", [a.id, b.id]),
    );
    expect(owners).toEqual([{ user_id: a.id }]);
  });

  it("searches A's saves only, by words and by address", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    for (const id of [itemA, itemB]) {
      const { error } = await admin.rpc("replace_chunks", {
        p_item_id: id,
        p_claim_id: await claimItem(id),
        p_model: "test",
        p_chunks: [
          {
            position: 0,
            text: "Shared words",
            token_count: 2,
            embedding: axisVector(0),
          },
        ],
      });
      if (error) throw error;
    }
    for (const q of ["shared words", "https://example.com/shared"]) {
      const response = await searchRoute.GET(
        request("GET", `/api/search?q=${encodeURIComponent(q)}`, tokenA),
      );
      const { searchId, results } = searchResponseSchema.parse(
        await response.json(),
      );
      expect(results.map(({ itemId }) => itemId)).toEqual([itemA]);

      const log = must(
        await admin
          .from("search_log")
          .select("user_id")
          .eq("id", searchId ?? "")
          .single(),
      );
      expect(log.user_id).toBe(a.id);
    }
    vi.unstubAllEnvs();
  });

  it("works for A even when the browser is signed in as B", async () => {
    const response = await as(b, () => list(tokenA));
    const { items } = itemPageSchema.parse(await response.json());
    expect(items.map((item) => item.id)).not.toContain(itemB);
  });
});

describe("routes that need a browser session", () => {
  it.each([
    ["list tokens", () => tokensRoute.GET(request("GET", "/t", tokenA))],
    [
      "create a token",
      () => tokensRoute.POST(request("POST", "/t", tokenA, { name: "More" })),
    ],
    [
      "revoke a token",
      () => tokenRoute.DELETE(request("DELETE", "/t", tokenA), context(itemA)),
    ],
    [
      "change a save",
      () =>
        itemRoute.PATCH(
          request("PATCH", "/i", tokenA, { title: "Changed" }),
          context(itemA),
        ),
    ],
    [
      "retry a save",
      () => retryRoute.POST(request("POST", "/r", tokenA), context(itemA)),
    ],
    [
      "delete a save",
      () => itemRoute.DELETE(request("DELETE", "/i", tokenA), context(itemA)),
    ],
  ])("a token can't %s", async (_what, run) => {
    // Not a 401, which would make the extension throw its token away.
    expect((await run()).status).toBe(403);
  });
});

describe("a caller without a working token", () => {
  it.each([
    ["no token", undefined],
    ["something else", "secret"],
    ["a token that was never created", `sb_pat_${"a".repeat(43)}`],
  ])("gets a 401 with %s", async (_what, token) => {
    expect((await list(token)).status).toBe(401);
  });

  it("doesn't fall back to the browser's session", async () => {
    const response = await as(a, () => list(`sb_pat_${"a".repeat(43)}`));
    expect(response.status).toBe(401);
  });
});

describe("retrying a save", () => {
  const retry = (user: TestUser, id: string) =>
    as(user, () => retryRoute.POST(request("POST", "/r"), context(id)));
  const fail = () =>
    admin
      .from("items")
      .update({ status: "failed", attempts: 5, error: "Gone." })
      .eq("id", itemA);

  it("queues it and starts the worker", async () => {
    await fail();
    after.mockClear();
    const response = await retry(a, itemA);
    expect(await response.json()).toMatchObject({
      status: "queued",
      error: null,
    });
    expect(after).toHaveBeenCalledOnce();
  });

  it("queues a ready save only if a part of it is missing", async () => {
    const setReady = (error: string | null) =>
      admin.from("items").update({ status: "ready", error }).eq("id", itemA);
    await setReady(null);
    expect(await (await retry(a, itemA)).json()).toMatchObject({
      status: "ready",
    });
    await setReady("No transcript.");
    expect(await (await retry(a, itemA)).json()).toMatchObject({
      status: "queued",
    });
  });

  it("doesn't work for someone else", async () => {
    await fail();
    expect((await retry(b, itemA)).status).toBe(404);
    const item = must(
      await admin.from("items").select("status").eq("id", itemA).single(),
    );
    expect(item.status).toBe("failed");
  });
});

describe("the worker route", () => {
  const drain = (secret?: string) =>
    drainRoute.POST(
      new Request("http://localhost:3000/api/jobs/drain", {
        method: "POST",
        headers: secret === undefined ? {} : { "x-worker-secret": secret },
      }),
    );

  afterEach(() => vi.unstubAllEnvs());

  it("answers 401 without the right secret, or if none is set", async () => {
    vi.stubEnv("WORKER_SECRET", "right");
    expect((await drain()).status).toBe(401);
    expect((await drain("wrong")).status).toBe(401);
    vi.stubEnv("WORKER_SECRET", "");
    expect((await drain("")).status).toBe(401);
  });

  it("says so when there is no embedding key, and claims nothing", async () => {
    vi.stubEnv("WORKER_SECRET", "right");
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    const response = await drain("right");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ready: 0,
      stopped: expect.stringContaining("OPENAI_API_KEY"),
    });
  });
});
