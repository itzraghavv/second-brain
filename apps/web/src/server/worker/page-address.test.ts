import { describe, expect, it } from "vitest";
import { pageAddress } from "./page-address";

const SAVED = "https://example.com/post?from=feed";

it.each([
  [
    "the address the page declares",
    "https://example.com/post?from=feed",
    "https://www.example.com/post",
    "https://example.com/post",
  ],
  [
    "where a redirect ended",
    "https://other.org/2020/article",
    null,
    "https://other.org/2020/article",
  ],
  [
    "the redirect, if the page points to another site",
    "https://other.org/2020/article",
    "https://spam.net/x",
    "https://other.org/2020/article",
  ],
  [
    "the saved address after a redirect home",
    "https://example.com/",
    null,
    null,
  ],
  [
    "the saved address after a redirect to a login",
    "https://example.com/login?next=/post",
    null,
    null,
  ],
  [
    "the saved address after a redirect to a login host",
    "https://accounts.example.com/v3",
    null,
    null,
  ],
  [
    "the fetched address if every page declares the home page",
    "https://example.com/post?from=feed",
    "https://example.com/",
    null,
  ],
])("uses %s", (_, final, declared, expected) => {
  expect(pageAddress(SAVED, final, declared)).toBe(expected ?? SAVED);
});

describe("after a redirect", () => {
  it.each([
    ["a section", "/blog/2020/old-post", "/blog"],
    ["a section of the same depth", "/old-post", "/blog"],
    ["a section with a query", "/old-post", "/blog?missing=1"],
    ["a section in a language", "/en/old-post", "/en/news/"],
    ["the home page in a language", "/old-post", "/en"],
    ["a home page file", "/old-post", "/index.html"],
    ["a sibling section", "/blog/old-post", "/blog/archive"],
    ["a list of posts", "/old-story", "/all-posts"],
    ["a shallower list", "/blog/2020/old-post", "/blog/best-of-2024"],
    ["a script without its id", "/article?id=5", "/article"],
  ])("keeps the saved address if it led to %s", (_, from, to) => {
    const saved = `https://example.com${from}`;
    const final = `https://example.com${to}`;
    // A section usually declares itself as its address.
    for (const declared of [null, final]) {
      expect(pageAddress(saved, final, declared)).toBe(saved);
    }
  });

  it.each([
    ["a page in a language", "/about", "/en/about"],
    ["a page that moved up", "/2020/05/my-post", "/my-post"],
    ["a page that moved down", "/my-post", "/2020/05/my-post"],
    ["a page with a new name", "/pooling-guide", "/guide-to-pooling"],
    ["a numbered page", "/node/123", "/blog/connection-pooling"],
  ])("uses the address of %s", (_, from, to) => {
    const final = `https://example.com${to}`;
    expect(pageAddress(`https://example.com${from}`, final, null)).toBe(final);
  });

  it.each([
    "https://example.com/my-post",
    "https://example.com/wiki/Dog",
    "https://news.example.com/item?id=42",
  ])("follows a short link to %s", (final) => {
    expect(pageAddress("https://t.co/abc", final, null)).toBe(final);
  });
});

it("trusts a page that declares its address without a redirect", () => {
  const saved = "https://example.com/wiki/Postgres";
  const declared = "https://example.com/wiki/PostgreSQL";
  expect(pageAddress(saved, saved, declared)).toBe(declared);
});
