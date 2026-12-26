import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it.each(["/", "/items/1", "/search?q=postgres&source=web"])(
    "keeps %s",
    (path) => {
      expect(safeNext(path)).toBe(path);
    },
  );

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "/x/..//evil.example",
    "javascript:alert(1)",
    "items",
    "",
    null,
    undefined,
    ["/a", "/b"],
  ])("sends %j to the home page", (path) => {
    expect(safeNext(path)).toBe("/");
  });
});
