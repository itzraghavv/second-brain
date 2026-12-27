import { describe, expect, it } from "vitest";
import { listItemsSchema, saveItemSchema, updateItemSchema } from "./index";

describe("saveItemSchema", () => {
  it("cleans up what was typed", () => {
    const saved = saveItemSchema.parse({
      url: "https://example.com",
      title: "  Title  ",
      note: "   ",
      tags: [" Postgres ", "postgres", "Search"],
    });
    expect(saved).toEqual({
      url: "https://example.com",
      title: "Title",
      note: undefined,
      tags: ["postgres", "search"],
    });
  });

  it("needs a link or a note", () => {
    expect(saveItemSchema.safeParse({ note: "remember" }).success).toBe(true);
    expect(saveItemSchema.safeParse({ note: " " }).success).toBe(false);
    expect(saveItemSchema.safeParse({ title: "alone" }).success).toBe(false);
  });

  it("removes characters the database can't store", () => {
    expect(saveItemSchema.parse({ note: "a\0b \ud83d" }).note).toBe(
      "ab \ufffd",
    );
  });

  it.each([
    "javascript:alert(1)",
    "file:///etc/passwd",
    "example.com",
    `https://example.com/${"a".repeat(2048)}`,
  ])("refuses the link %.40s", (url) => {
    expect(saveItemSchema.safeParse({ url }).success).toBe(false);
  });
});

describe("updateItemSchema", () => {
  it("keeps apart a field that is cleared and one that is left alone", () => {
    expect(updateItemSchema.parse({ title: null })).toEqual({ title: null });
    expect(updateItemSchema.safeParse({}).success).toBe(false);
  });
});

describe("listItemsSchema", () => {
  it("reads a query string", () => {
    const query = { source: "x", opened: "false", limit: "10" };
    expect(listItemsSchema.parse(query)).toEqual({
      source: "x",
      opened: false,
      limit: 10,
    });
    expect(listItemsSchema.parse({}).limit).toBe(50);
    expect(listItemsSchema.safeParse({ limit: "1000" }).success).toBe(false);
  });
});
