import { describe, expect, it } from "vitest";
import { pickVaried } from "./mmr";

const items = [
  { id: "story", relevance: 10, vector: [1, 0] },
  { id: "same story", relevance: 9, vector: [1, 0] },
  { id: "other", relevance: 5, vector: [0, 1] },
  { id: "bad", relevance: 0, vector: [0.6, 0.8] },
];
const ids = (picked: { id: string }[]) => picked.map(({ id }) => id);

describe("pickVaried", () => {
  it("weighs the match against the likeness to earlier picks", () => {
    // With lambda 0.5, after "story":
    //   same story 0.5 * 0.9 - 0.5 * 1   = -0.05
    //   other      0.5 * 0.5 - 0.5 * 0   =  0.25
    //   bad        0.5 * 0   - 0.5 * 0.6 = -0.3
    expect(ids(pickVaried(items, 0.5, 4))).toEqual([
      "story",
      "other",
      "same story",
      "bad",
    ]);
  });

  it("goes by the match alone if lambda is 1", () => {
    expect(ids(pickVaried(items, 1, 3))).toEqual([
      "story",
      "same story",
      "other",
    ]);
  });

  it("starts with the best match, whatever lambda is", () => {
    expect(ids(pickVaried(items.toReversed(), 0, 1))).toEqual(["story"]);
  });

  it("doesn't depend on the scale of the scores", () => {
    const scaled = items.map((item) => ({
      ...item,
      relevance: item.relevance / 1000 - 3,
    }));
    expect(ids(pickVaried(scaled, 0.5, 4))).toEqual(
      ids(pickVaried(items, 0.5, 4)),
    );
  });

  it("copes with equal scores, missing vectors and nothing at all", () => {
    const equal = [
      { id: "a", relevance: 1, vector: null },
      { id: "b", relevance: 1, vector: [1, 0] },
      { id: "c", relevance: 1, vector: [1, 0] },
    ];
    expect(ids(pickVaried(equal, 0.7, 10))).toEqual(["a", "b", "c"]);
    expect(pickVaried([], 0.7, 10)).toEqual([]);
  });
});
