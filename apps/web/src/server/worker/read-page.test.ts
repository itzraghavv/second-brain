import { expect, it } from "vitest";
import { PermanentError } from "./errors";
import { readPage } from "./read-page";

const paragraph =
  "PgBouncer keeps a small number of connections open, and hands them to clients as they need one. ".repeat(
    4,
  );

function read(body: string, kind: "html" | "text" = "html") {
  return readPage({ url: "https://example.com/post?id=1", kind, body });
}

it("finds the article and what the page says about itself", () => {
  const page = read(`<!doctype html><html><head>
    <title>Pooling | Example</title>
    <meta property="og:title" content="Pooling  explained">
    <meta property="og:site_name" content="Example Blog">
    <meta name="author" content="Ada">
    <link rel="canonical" href="/post">
    </head><body><nav><a href="/">Home</a><a href="/about">About us</a></nav>
    <article><h1>Pooling explained</h1><p>${paragraph}</p>
    <h2>Transaction mode</h2><p>${paragraph}</p><p>${paragraph}</p></article>
    <script>track()</script><footer>Imprint</footer></body></html>`);
  expect(page).toMatchObject({
    title: "Pooling explained",
    site: "Example Blog",
    author: "Ada",
    declaredUrl: "https://example.com/post",
  });
  expect(page.text).toContain("## Transaction mode\n\nPgBouncer");
  expect(page.text).not.toMatch(/track|About us|Imprint/);
});

it("falls back to the description when the page needs JavaScript", () => {
  const page = read(
    `<html><head><title>App</title><meta name="description" content="A drawing tool."></head>
     <body><div id="root"></div><script>start()</script></body></html>`,
  );
  expect(page).toMatchObject({ title: "App", text: "A drawing tool." });
});

it("reads pages without an html tag, and plain text", () => {
  expect(read("<title>T</title><p>Just this.")).toMatchObject({
    title: "T",
    text: expect.stringContaining("Just this."),
  });
  expect(read("Plain\0 text", "text").text).toBe("Plain text");
});

it("gives up on a page without any text", () => {
  expect(() => read("<html><body><img src=a></body></html>")).toThrow(
    PermanentError,
  );
});
