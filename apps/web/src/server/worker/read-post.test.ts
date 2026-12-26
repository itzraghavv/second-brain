import { describe, expect, it, vi } from "vitest";
import { TemporaryError } from "./errors";
import type { FetchPage } from "./fetch-page";
import { readPost } from "./read-post";

const answer = (body: string) =>
  vi.fn<FetchPage>(async (url) => ({ url, kind: "json", body }));

const embed = (paragraph: string) =>
  answer(
    JSON.stringify({
      url: "https://x.com/ada/status/123",
      author_name: "Ada Lovelace",
      author_url: "https://x.com/ada",
      html: `<blockquote class="twitter-tweet"><p lang="en" dir="ltr">${paragraph}</p>&mdash; Ada Lovelace (@ada) <a href="https://x.com/ada/status/123">December 26, 2026</a></blockquote>\n`,
      type: "rich",
    }),
  );

describe("readPost", () => {
  it("gets the text and author from the public embed", async () => {
    const fetchPage = embed(
      'Use a pool &amp; relax<br><br>Try <a href="https://x.com/pgbouncer">@pgbouncer</a> <a href="https://t.co/abc">https://t.co/abc</a> <a href="https://t.co/d">pic.twitter.com/d</a>',
    );
    const post = await readPost("https://x.com/ada/status/123", fetchPage);
    expect(post).toMatchObject({
      title: "Ada Lovelace (@ada): Use a pool & relax Try @pgbouncer",
      author: "Ada Lovelace (@ada)",
      text: "Use a pool & relax\n\nTry @pgbouncer",
    });
    const [address, wanted] = fetchPage.mock.calls[0] ?? [];
    expect(wanted).toBe("json");
    expect(new URL(address ?? "").searchParams.get("url")).toBe(
      "https://x.com/ada/status/123",
    );
  });

  it("falls back to the author for a post that is only a picture", async () => {
    const fetchPage = embed('<a href="https://t.co/d">pic.twitter.com/d</a>');
    const post = await readPost("https://x.com/ada/status/123", fetchPage);
    expect(post.text).toBe("Post by Ada Lovelace (@ada) on X");
  });

  it("tries again later if the answer makes no sense", async () => {
    for (const body of ["<html>", "{}"]) {
      await expect(
        readPost("https://x.com/ada/status/123", answer(body)),
      ).rejects.toThrow(TemporaryError);
    }
  });
});
