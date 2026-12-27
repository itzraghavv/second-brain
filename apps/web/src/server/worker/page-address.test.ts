import { expect, it } from "vitest";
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
    "https://other.org/article",
    null,
    "https://other.org/article",
  ],
  [
    "the redirect, if the page points to another site",
    "https://other.org/article",
    "https://spam.net/x",
    "https://other.org/article",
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
