import { describe, expect, it } from "vitest";
import { changesOf } from "./item-changes";
import { completeTags } from "./typed-tags";

const item = { title: "Old", note: "One\nTwo", tags: ["a", "b"] };
const same = { title: "Old", note: "One\r\nTwo", tags: ["a", "b"] };

describe("changesOf", () => {
  it("is empty if nothing changed", () => {
    expect(changesOf(item, same)).toEqual({});
    expect(changesOf(item, { ...same, tags: ["A", "b", "a"] })).toEqual({});
  });

  it("has only what changed", () => {
    expect(changesOf(item, { ...same, title: " New " })).toEqual({
      title: "New",
    });
    expect(changesOf(item, { ...same, tags: ["b"] })).toEqual({ tags: ["b"] });
  });

  it("clears what was emptied", () => {
    expect(changesOf(item, { title: " ", note: "", tags: [] })).toEqual({
      title: null,
      note: null,
      tags: [],
    });
  });
});

it("reads tags with or without a #", () => {
  expect(completeTags("#design, to read,, # ,")).toEqual(["design", "to read"]);
});
