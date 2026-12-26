import { describe, expect, it, vi } from "vitest";
import {
  bookmarkDate,
  describeImport,
  importBookmarks,
  importBookmarksSchema,
  type Bookmark,
  type ImportBookmarksInput,
} from "./index";

function page(index: number): Bookmark {
  return { url: `https://example.com/${index}` };
}

/** Stands in for the server, and adds everything it is sent. */
function fakeClient() {
  return {
    importBatch: vi.fn(async ({ bookmarks }: ImportBookmarksInput) => ({
      added: bookmarks.length,
      alreadySaved: 0,
      skipped: 0,
    })),
  };
}

describe("importBookmarks", () => {
  it("sends batches of 500 and adds up the results", async () => {
    const client = fakeClient();
    const onProgress = vi.fn();
    const bookmarks = Array.from({ length: 1201 }, (_, index) => page(index));

    expect(await importBookmarks(client, bookmarks, onProgress)).toEqual({
      added: 1201,
      alreadySaved: 0,
      skipped: 0,
    });
    expect(
      client.importBatch.mock.calls.map(([input]) => input.bookmarks.length),
    ).toEqual([500, 500, 201]);
    expect(onProgress.mock.calls.map(([progress]) => progress.done)).toEqual([
      0, 500, 1000, 1201,
    ]);
  });

  it("counts bookmarks that aren't web pages without sending them", async () => {
    const client = fakeClient();
    const result = await importBookmarks(client, [
      { url: "javascript:void(0)" },
      { url: "HTTPS://example.com" },
      { url: "chrome://settings" },
    ]);
    expect(result).toEqual({ added: 1, alreadySaved: 0, skipped: 2 });
    expect(client.importBatch).toHaveBeenCalledExactlyOnceWith({
      bookmarks: [{ url: "HTTPS://example.com" }],
    });
  });

  it("stops at the first failure", async () => {
    const client = fakeClient();
    client.importBatch.mockRejectedValueOnce(new Error("offline"));
    const bookmarks = Array.from({ length: 600 }, (_, index) => page(index));
    await expect(importBookmarks(client, bookmarks)).rejects.toThrow("offline");
    expect(client.importBatch).toHaveBeenCalledOnce();
  });
});

describe("importBookmarksSchema", () => {
  it("shortens what is too long instead of refusing the batch", () => {
    const { bookmarks } = importBookmarksSchema.parse({
      bookmarks: [
        {
          url: "https://example.com",
          title: "t".repeat(600),
          tags: ["Dev", "dev", " ", "x".repeat(60)],
        },
        { url: "not an address", title: " " },
      ],
    });
    expect(bookmarks).toEqual([
      {
        url: "https://example.com",
        title: "t".repeat(500),
        tags: ["dev", "x".repeat(50)],
      },
      { url: "not an address", title: undefined, tags: [] },
    ]);
  });
});

describe("bookmarkDate", () => {
  it("keeps real dates and drops impossible ones", () => {
    expect(bookmarkDate(1_600_000_000_000)).toBe("2020-09-13T12:26:40.000Z");
    for (const bad of [0, -1, NaN, Infinity, Date.now() + 60_000]) {
      expect(bookmarkDate(bad)).toBeUndefined();
    }
  });
});

describe("describeImport", () => {
  it("mentions only what happened", () => {
    expect(describeImport({ added: 1, alreadySaved: 0, skipped: 0 })).toBe(
      "Added 1 bookmark.",
    );
    expect(describeImport({ added: 1200, alreadySaved: 3, skipped: 2 })).toBe(
      "Added 1,200 bookmarks. 3 already saved. 2 skipped: not a web page, or the address is too long.",
    );
  });
});
