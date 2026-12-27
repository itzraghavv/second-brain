import { describe, expect, it } from "vitest";
import { completeUrl } from "./typed-url";

describe("completeUrl", () => {
  it.each([
    ["example.com/post", "https://example.com/post"],
    [" https://example.com ", "https://example.com"],
    ["http://example.com", "http://example.com"],
    ["example.com:8080/a", "https://example.com:8080/a"],
    // Left alone, so the server can refuse it.
    ["javascript:alert(1)", "javascript:alert(1)"],
    ["", ""],
  ])("%j becomes %j", (typed, expected) => {
    expect(completeUrl(typed)).toBe(expected);
  });
});
