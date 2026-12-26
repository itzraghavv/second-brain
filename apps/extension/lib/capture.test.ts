// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { capture } from "./capture";

const PARAGRAPH = `<p>${"Postgres gives each connection its own process, so a pool helps. ".repeat(8)}</p>`;

function page(title: string, body: string, head = "") {
  return new DOMParser().parseFromString(
    `<html><head><title>${title}</title>${head}</head><body>${body}</body></html>`,
    "text/html",
  );
}

describe("capture", () => {
  it("keeps the article and drops the navigation", () => {
    const { text } = capture(
      page(
        "Pooling",
        `<nav><a href="/">Home</a><a href="/jobs">Jobs</a></nav>
         <article><h2>Why pool</h2>${PARAGRAPH.repeat(3)}</article>`,
      ),
    );
    expect(text).toContain("## Why pool\n\nPostgres gives each");
    expect(text).not.toContain("Jobs");
  });

  it("doesn't change the page", () => {
    const original = page(
      "Pooling",
      `<article>${PARAGRAPH.repeat(3)}</article>`,
    );
    const before = original.documentElement.outerHTML;
    capture(original);
    expect(original.documentElement.outerHTML).toBe(before);
  });

  it("drops the site's name from the title", () => {
    const head = `<meta property="og:title" content="Pooling explained">`;
    expect(
      capture(page("Pooling explained | Blog", PARAGRAPH.repeat(3), head))
        .title,
    ).toBe("Pooling explained");
  });

  it("ignores a title left over from the previous page", () => {
    const head = `<meta property="og:title" content="First video">`;
    expect(
      capture(page("Second video - Site", PARAGRAPH.repeat(3), head)).title,
    ).toBe("Second video - Site");
  });

  it("copes with an empty page", () => {
    expect(capture(page("Empty", ""))).toEqual({
      title: "Empty",
      text: "",
      selection: "",
    });
  });
});
