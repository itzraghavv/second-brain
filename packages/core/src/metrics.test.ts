import { describe, expect, it } from "vitest";
import {
  intraListSimilarity,
  mean,
  ndcgAt,
  percentile,
  recallAt,
  reciprocalRankAt,
} from "./metrics";

// Relevant: a, b and c. d is only related.
const grades = new Map([
  ["a", 3],
  ["b", 2],
  ["c", 2],
  ["d", 1],
  ["e", 0],
]);

describe("recallAt", () => {
  it("is the share of the relevant saves that were found", () => {
    expect(recallAt(10, ["x", "b", "d", "a"], grades)).toBeCloseTo(2 / 3);
  });

  it("ignores what comes after the top k", () => {
    expect(recallAt(2, ["x", "b", "a", "c"], grades)).toBeCloseTo(1 / 3);
  });

  it("is 0 without results, and refuses a query without a relevant save", () => {
    expect(recallAt(10, [], grades)).toBe(0);
    expect(() => recallAt(10, ["d"], new Map([["d", 1]]))).toThrow(RangeError);
  });
});

describe("reciprocalRankAt", () => {
  it("goes by the first relevant save, not a related one", () => {
    expect(reciprocalRankAt(10, ["d", "x", "b", "a"], grades)).toBeCloseTo(
      1 / 3,
    );
  });

  it("is 0 if the first one comes after the top k", () => {
    expect(reciprocalRankAt(2, ["d", "x", "b"], grades)).toBe(0);
  });
});

describe("ndcgAt", () => {
  it("matches a case worked out by hand", () => {
    // Gains: d = 1, a = 7, b = 3, and nothing for the unlabeled x.
    const dcg = 1 / 1 + 7 / 1.584963 + 0 / 2 + 3 / 2.321928;
    // Best order: a, b, c, d.
    const ideal = 7 / 1 + 3 / 1.584963 + 3 / 2 + 1 / 2.321928;
    expect(dcg / ideal).toBeCloseTo(0.6198, 4);
    expect(ndcgAt(10, ["d", "a", "x", "b"], grades)).toBeCloseTo(
      dcg / ideal,
      5,
    );
  });

  it("is 1 for the best order, also if there are more good saves than k", () => {
    expect(ndcgAt(10, ["a", "c", "b", "d"], grades)).toBeCloseTo(1);
    expect(ndcgAt(2, ["a", "c"], grades)).toBeCloseTo(1);
  });

  it("is 0 without results, and refuses a query without labels", () => {
    expect(ndcgAt(10, [], grades)).toBe(0);
    expect(() => ndcgAt(10, ["e"], new Map([["e", 0]]))).toThrow(RangeError);
  });
});

describe("intraListSimilarity", () => {
  it("averages the cosine over all pairs, whatever the vectors' length", () => {
    // Pairs: 1, 0 and 0.
    const vectors = [
      [1, 0],
      [5, 0],
      [0, 2],
    ];
    expect(intraListSimilarity(vectors)).toBeCloseTo(1 / 3);
  });

  it("is null for fewer than two results", () => {
    expect(intraListSimilarity([[1, 0]])).toBeNull();
  });
});

it("takes percentiles by nearest rank", () => {
  const values = [50, 10, 40, 20, 30];
  expect(percentile(50, values)).toBe(30);
  expect(percentile(95, values)).toBe(50);
  expect(percentile(50, [1, 2, 3, 4])).toBe(2);
  expect(percentile(50, [])).toBeNull();
});

it("has no mean of nothing", () => {
  expect(mean([1, 2, 6])).toBe(3);
  expect(mean([])).toBeNull();
});
