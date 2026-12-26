import { describe, expect, it } from "vitest";
import { applyRerank, bestPerItem, type Candidate, rrfFuse } from "./rank";

const fusion = { k: 60, keywordWeight: 1, vectorWeight: 1 };

function candidate(
  chunkId: string,
  keywordRank: number | null,
  vectorRank: number | null,
  itemId = `item-${chunkId}`,
): Candidate {
  return {
    chunkId,
    itemId,
    context: null,
    text: "",
    metadata: {},
    keywordRank,
    vectorRank,
  };
}
const ids = (list: Candidate[]) => list.map(({ chunkId }) => chunkId);

describe("rrfFuse", () => {
  it("adds up 1 / (k + rank) over the lists", () => {
    const [first] = rrfFuse([candidate("a", 1, 3)], fusion);
    expect(first?.score).toBeCloseTo(1 / 61 + 1 / 63);
  });

  it("puts a chunk that both lists have above the first of either", () => {
    const fused = rrfFuse(
      [
        candidate("keyword", 1, null),
        candidate("vector", null, 1),
        candidate("both", 10, 10),
      ],
      fusion,
    );
    expect(fused[0]?.chunkId).toBe("both");
  });

  it("can trust one list more", () => {
    const candidates = [candidate("k", 1, null), candidate("v", null, 1)];
    const order = (keywordWeight: number, vectorWeight: number) =>
      ids(rrfFuse(candidates, { k: 60, keywordWeight, vectorWeight }));
    expect(order(2, 1)).toEqual(["k", "v"]);
    expect(order(1, 2)).toEqual(["v", "k"]);
  });

  it("orders ties the same way whatever order they come in", () => {
    const tied = [
      candidate("c", null, 1),
      candidate("b", 1, null),
      candidate("a", 1, null),
    ];
    expect(ids(rrfFuse(tied, fusion))).toEqual(["c", "a", "b"]);
    expect(ids(rrfFuse(tied.reverse(), fusion))).toEqual(["c", "a", "b"]);
  });
});

describe("bestPerItem", () => {
  it("keeps the first chunk of each save", () => {
    const ranked = [
      candidate("a1", 1, 1, "a"),
      candidate("b1", 2, 2, "b"),
      candidate("a2", 3, 3, "a"),
    ];
    expect(ids(bestPerItem(ranked))).toEqual(["a1", "b1"]);
  });
});

describe("applyRerank", () => {
  const ranked = ["a", "b", "c", "d"].map((id) => ({
    ...candidate(id, 1, 1),
    score: 0,
    rerankScore: null,
  }));

  it("reorders the chunks that were read, and keeps the others behind them", () => {
    const result = applyRerank(ranked, [0.1, 0.9]);
    expect(ids(result)).toEqual(["b", "a", "c", "d"]);
    expect(result.map(({ rerankScore }) => rerankScore)).toEqual([
      0.9,
      0.1,
      null,
      null,
    ]);
  });

  it("keeps the earlier order for equal scores", () => {
    expect(ids(applyRerank(ranked, [0.5, 0.5, 0.9]))).toEqual([
      "c",
      "a",
      "b",
      "d",
    ]);
  });
});
