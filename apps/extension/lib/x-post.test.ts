// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://x.com/ada/status/123" }
import { beforeEach, describe, expect, it } from "vitest";
import { mainPost, postAround, readPostElement } from "./x-post";

// Written by hand after X's markup, without its many nested divs and class names.

const author = (name: string, handle: string, time = "") =>
  `<div data-testid="User-Name">
    <div><a href="/${handle}"><span>${name}</span></a></div>
    <div><a href="/${handle}"><span>@${handle}</span></a><span>·</span>${time}</div>
  </div>`.replace(/>\s+</g, "><");

const permalink = (path: string) =>
  `<a href="${path}"><time datetime="2026-12-26T10:00:00.000Z">2h</time></a>`;

const text = (html: string) => `<div data-testid="tweetText">${html}</div>`;

const photo = (path: string, alt: string) =>
  `<a href="${path}/photo/1"><div data-testid="tweetPhoto"><img alt="${alt}" src="p.jpg"></div></a>`;

const post = (body: string) => `<article data-testid="tweet">${body}</article>`;

const OWN = "/ada/status/123";
const SIMPLE = post(
  author("Ada Lovelace", "ada", permalink(OWN)) +
    text("<span>Use a pool.</span>"),
);

function show(html: string) {
  document.body.innerHTML = html;
  const element = document.querySelector("article");
  if (!element) throw new Error("No post in the page.");
  return element;
}

beforeEach(() => document.getSelection()?.removeAllRanges());

describe("readPostElement", () => {
  it("reads the text, author and address", () => {
    expect(readPostElement(show(SIMPLE))).toEqual({
      url: "https://x.com/ada/status/123",
      title: "Ada Lovelace (@ada): Use a pool.",
      author: "Ada Lovelace (@ada)",
      text: "Use a pool.",
      selection: "",
    });
  });

  it("keeps emoji, line breaks and links in the text and names", () => {
    const element = show(
      post(
        author('Ada <img alt="🚀" src="e.svg">', "ada", permalink(OWN)) +
          text(
            '<span>Two things:\n\n1. </span><a href="/hashtag/sql">#sql</a><img alt="🔥" src="e.svg">',
          ),
      ),
    );
    expect(readPostElement(element)).toMatchObject({
      author: "Ada 🚀 (@ada)",
      text: "Two things:\n\n1. #sql🔥",
    });
  });

  it("adds descriptions of images, and the quoted post", () => {
    const quoted = `<div role="link">
      <div data-testid="User-Name"><span>Bob</span><span>@bob</span><span>·</span><time datetime="x">1d</time></div>
      ${text("Postgres is slow")}${photo("/bob/status/99", "Image")}
    </div>`;
    const element = show(
      post(
        author("Ada", "ada", permalink(OWN)) +
          text("Not with a pool") +
          photo(OWN, "Chart of latency") +
          quoted,
      ),
    );
    expect(readPostElement(element)).toMatchObject({
      url: "https://x.com/ada/status/123",
      title: "Ada (@ada): Not with a pool",
      text: "Not with a pool\n\nImage: Chart of latency\n\nQuoting Bob (@bob):\n\nPostgres is slow",
    });
  });

  it("doesn't take the quoted text for the title of a post without its own", () => {
    const element = show(
      post(
        author("Ada", "ada", permalink(OWN)) +
          `<div data-testid="User-Name">Bob@bob</div>${text("Quoted")}`,
      ),
    );
    expect(readPostElement(element)?.title).toBe("Post by Ada (@ada) on X");
  });

  it("takes the selection only if it is in the post", () => {
    const element = show(`${SIMPLE}<p>Elsewhere</p>`);
    const span = element.querySelector('[data-testid="tweetText"]');
    document.getSelection()?.selectAllChildren(span!);
    expect(readPostElement(element)?.selection).toBe("Use a pool.");
    document
      .getSelection()
      ?.selectAllChildren(document.querySelector("body > p")!);
    expect(readPostElement(element)?.selection).toBe("");
  });
});

describe("when X changes its page", () => {
  const renamed = (html: string) => html.replaceAll("data-testid", "data-x");

  it("still finds the address, and the handle in it", () => {
    expect(readPostElement(show(renamed(SIMPLE)))).toMatchObject({
      url: "https://x.com/ada/status/123",
      author: "@ada",
      text: "",
    });
  });

  it("uses another link to the post if the one around the time is gone", () => {
    expect(readPostElement(show(post(photo(OWN, "Image"))))?.url).toBe(
      "https://x.com/ada/status/123",
    );
  });

  it("gives up rather than saving the wrong post", () => {
    const links = photo(OWN, "Image") + photo("/bob/status/99", "Image");
    expect(readPostElement(show(post(links)))).toBeNull();
    expect(readPostElement(show(post(text("No links"))))).toBeNull();
  });
});

describe("finding the post", () => {
  it("is the one around an element, or none", () => {
    const element = show(`${SIMPLE}<nav>Home</nav>`);
    expect(postAround(element.querySelector("time"))).toBe(element);
    expect(postAround(document.querySelector("nav"))).toBeNull();
    expect(postAround(document)).toBeNull();
  });

  it("is the one in the page's address, not a reply", () => {
    const reply = SIMPLE.replaceAll("/ada/status/123", "/bob/status/99");
    document.body.innerHTML = reply + SIMPLE + reply;
    expect(mainPost(document)).toBe(document.querySelectorAll("article")[1]);
    document.body.innerHTML = reply;
    expect(mainPost(document)).toBeNull();
  });
});
