import { describe, expect, it } from "vitest";
import { isX, postAuthor, postTitle, xPostId } from "./x";

describe("xPostId", () => {
  it("finds the post on any of X's addresses", () => {
    for (const address of [
      "https://x.com/ada/status/123",
      "https://mobile.twitter.com/ada/status/123/photo/1?s=20",
      "http://www.x.com/i/web/status/123",
    ]) {
      expect(xPostId(address)).toBe("123");
    }
  });

  it("is null for everything else", () => {
    expect(xPostId("https://x.com/ada")).toBeNull();
    expect(xPostId("https://notx.com/ada/status/123")).toBeNull();
    expect(xPostId("not an address")).toBeNull();
    expect(isX(undefined)).toBe(false);
  });
});

describe("postAuthor", () => {
  it("uses what is known", () => {
    expect(postAuthor("Ada", "ada")).toBe("Ada (@ada)");
    expect(postAuthor("", "ada")).toBe("@ada");
    expect(postAuthor("Ada", null)).toBe("Ada");
    expect(postAuthor(null, null)).toBeNull();
  });
});

describe("postTitle", () => {
  it("is the author and the first words, cut between words", () => {
    expect(postTitle("Ada (@ada)", "Use a\n\npool")).toBe(
      "Ada (@ada): Use a pool",
    );
    expect(postTitle(null, "word ".repeat(40))).toBe(
      `${"word ".repeat(19)}word…`,
    );
    expect(postTitle(null, "字".repeat(150))).toBe(`${"字".repeat(100)}…`);
  });

  it("copes with a post without text", () => {
    expect(postTitle("@ada", " ")).toBe("Post by @ada on X");
  });
});
