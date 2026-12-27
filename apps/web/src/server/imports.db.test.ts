import { importBookmarksSchema, type Bookmark } from "@sb/shared";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  admin,
  createTestUser,
  deleteTestUser,
  must,
  type TestUser,
} from "../../../../supabase/tests/helpers";
import { importBookmarks } from "./imports";

let user: TestUser;

beforeAll(async () => {
  user = await createTestUser();
});

afterAll(() => deleteTestUser(user));

function run(bookmarks: Bookmark[]) {
  return importBookmarks(
    { userId: user.id, db: user.db, via: "session" },
    importBookmarksSchema.parse({ bookmarks }),
  );
}

async function find(canonicalUrl: string) {
  return must(
    await admin
      .from("items")
      .select("*")
      .eq("user_id", user.id)
      .eq("canonical_url", canonicalUrl)
      .single(),
  );
}

it("queues bookmarks with their title, tags, kind and date", async () => {
  const savedAt = "2020-09-13T12:26:40.000Z";
  const result = await run([
    {
      url: "https://www.example.com/a/?utm_source=x",
      title: "A",
      tags: ["Dev"],
      savedAt,
    },
    { url: "https://youtu.be/dQw4w9WgXcQ" },
  ]);
  expect(result).toEqual({ added: 2, alreadySaved: 0, skipped: 0 });

  const page = await find("https://example.com/a");
  expect(page).toMatchObject({
    url: "https://www.example.com/a/?utm_source=x",
    title: "A",
    tags: ["dev"],
    source: "web",
    status: "queued",
  });
  expect(new Date(page.saved_at).toISOString()).toBe(savedAt);

  const video = await find("https://youtube.com/watch?v=dQw4w9WgXcQ");
  expect(video).toMatchObject({ source: "youtube", title: null, tags: [] });
});

it("leaves earlier saves alone, and saves a repeated page once", async () => {
  await run([{ url: "https://example.com/kept", title: "First" }]);
  const result = await run([
    { url: "http://example.com/kept#top", title: "Second", tags: ["new"] },
    { url: "https://example.com/twice" },
    { url: "https://example.com/twice/" },
  ]);
  expect(result).toEqual({ added: 1, alreadySaved: 2, skipped: 0 });
  expect(await find("https://example.com/kept")).toMatchObject({
    title: "First",
    tags: [],
  });
});

it("skips what it can't save, without losing the rest", async () => {
  const result = await run([
    { url: "javascript:alert(1)" },
    { url: "nonsense" },
    { url: `https://example.com/${"a".repeat(2048)}` },
    // Short as typed, but too long once it is encoded.
    { url: `https://example.com/${"é".repeat(500)}` },
    { url: "https://example.com/fine\0" },
  ]);
  expect(result).toEqual({ added: 1, alreadySaved: 0, skipped: 4 });
  expect(await run([{ url: "nonsense" }])).toMatchObject({ skipped: 1 });
});

it("doesn't let a wrong clock date a save in the future", async () => {
  await run([
    { url: "https://example.com/future", savedAt: "2999-01-01T00:00:00Z" },
  ]);
  const { saved_at } = await find("https://example.com/future");
  expect(new Date(saved_at).getFullYear()).toBeLessThan(2999);
});
