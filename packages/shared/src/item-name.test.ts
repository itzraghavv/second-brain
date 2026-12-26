import { describe, expect, it } from "vitest";
import { itemName } from "./item-name";

describe("itemName", () => {
  it("prefers the title, then the address, then the note", () => {
    const url = "https://www.example.com/pooling/";
    expect(itemName({ title: "Pooling", url, note: "Read" })).toBe("Pooling");
    expect(itemName({ title: null, url, note: "Read" })).toBe(
      "example.com/pooling",
    );
    expect(itemName({ title: null, url: null, note: "\nBuy milk\nEggs" })).toBe(
      "Buy milk",
    );
    expect(itemName({ title: null, url: null })).toBe("Note");
  });

  it("shortens a long note", () => {
    const name = itemName({ title: null, url: null, note: "a".repeat(500) });
    expect(name).toBe(`${"a".repeat(120)}…`);
  });
});
