import { describe, expect, it } from "vitest";
import { canonicalizeUrl, detectSource } from "./canonical";

const PAGE = "https://example.com/post";
const VIDEO = "https://youtube.com/watch?v=dQw4w9WgXcQ";
const POST = "https://x.com/i/status/1234567890";

describe("canonicalizeUrl", () => {
  it.each([
    // The page itself
    [PAGE, PAGE],
    ["http://example.com/post", PAGE],
    ["https://www.example.com/post", PAGE],
    ["https://EXAMPLE.com/post", PAGE],
    ["https://example.com:443/post", PAGE],
    ["https://example.com/post/", PAGE],
    ["https://example.com/post//", PAGE],
    ["https://example.com/post#comments", PAGE],
    ["https://example.com/post?", PAGE],
    ["https://user:secret@example.com/post", PAGE],
    ["  https://example.com/post  ", PAGE],
    // Tracking
    ["https://example.com/post?utm_source=x&utm_medium=social", PAGE],
    ["https://example.com/post?UTM_Source=x", PAGE],
    ["https://example.com/post?fbclid=1&gclid=2&ref=hn&si=3", PAGE],
    ["https://example.com/post?utm_source=x&id=7", `${PAGE}?id=7`],
    // Parameters that matter
    ["https://example.com/post?b=2&a=1", `${PAGE}?a=1&b=2`],
    ["https://example.com/post?tag=b&tag=a", `${PAGE}?tag=b&tag=a`],
    ["https://example.com/post?reference=1", `${PAGE}?reference=1`],
    // Things that make a different page
    ["https://example.com/Post", "https://example.com/Post"],
    ["https://example.com:8443/post", "https://example.com:8443/post"],
    ["https://blog.example.com/post", "https://blog.example.com/post"],
    ["https://example.com/#/inbox", "https://example.com/#/inbox"],
    ["https://example.com/#!/inbox", "https://example.com/#!/inbox"],
    // The front page
    ["https://example.com", "https://example.com/"],
    ["https://www.example.com/?utm_source=x", "https://example.com/"],
    // YouTube
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", VIDEO],
    ["https://youtube.com/watch?list=PL1&v=dQw4w9WgXcQ&t=42s", VIDEO],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ", VIDEO],
    ["https://youtu.be/dQw4w9WgXcQ?si=abc", VIDEO],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", VIDEO],
    ["https://www.youtube.com/live/dQw4w9WgXcQ?feature=share", VIDEO],
    ["https://www.youtube.com/@channel", "https://youtube.com/@channel"],
    // X
    ["https://x.com/someone/status/1234567890", POST],
    ["https://twitter.com/someone/status/1234567890?s=20", POST],
    ["https://mobile.twitter.com/someone/status/1234567890/photo/1", POST],
    ["https://x.com/i/web/status/1234567890", POST],
    ["https://x.com/someone", "https://x.com/someone"],
  ])("%s becomes %s", (input, expected) => {
    expect(canonicalizeUrl(input)).toBe(expected);
  });

  it("gives the same answer when run on its own output", () => {
    const messy = "http://www.example.com/a%20b/?z=1 2&a=%2F&utm_id=1#top";
    const once = canonicalizeUrl(messy);
    expect(once).not.toBeNull();
    expect(canonicalizeUrl(once ?? "")).toBe(once);
  });

  it.each(["", "example.com", "javascript:alert(1)", "file:///etc/passwd"])(
    "refuses %j",
    (input) => {
      expect(canonicalizeUrl(input)).toBeNull();
    },
  );
});

describe("detectSource", () => {
  it.each([
    ["https://youtu.be/dQw4w9WgXcQ", "youtube"],
    ["https://twitter.com/someone/status/1", "x"],
    ["https://example.com/watch?v=dQw4w9WgXcQ", "web"],
    // There is no video or post to read on these, so they are ordinary pages.
    ["https://www.youtube.com/@channel", "web"],
    ["https://x.com/someone", "web"],
    // Lookalike hosts
    ["https://notx.com/someone/status/1", "web"],
    ["https://x.com.example.com/a/status/1", "web"],
  ])("%s is %s", (input, expected) => {
    expect(detectSource(input)).toBe(expected);
  });
});
