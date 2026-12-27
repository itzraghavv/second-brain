import { EmbeddingError } from "@sb/core";
import { describe, expect, it, vi } from "vitest";
import type { ConfigResult, Evaluation } from "./evaluate";
import type { Query } from "./files";
import { insertRun, report } from "./report";
import { resolveLabels } from "./saves";
import { patiently } from "./services";

const queries: Query[] = [
  { id: "q001", query: "pooling", kind: "lookup" },
  { id: "q002", query: "rag | eval", kind: "topic" },
  { id: "q003", query: "bread", kind: "topic" },
];

function result(name: string, ndcg: number[], total: number): ConfigResult {
  return {
    name,
    scores: ndcg.map((value, index) => ({
      query: queries[index]!,
      found: value === 0 ? [] : ["a"],
      recall: value,
      reciprocalRank: value,
      ndcg: value,
      similarity: value === 0 ? null : 0.5,
    })),
    timings: [{ embed: 1, retrieve: 2, rerank: 4, mmr: 5, load: 3, total }],
  };
}

const evaluation: Evaluation = {
  embeddingModel: "test-model",
  rerankModel: "test-reranker",
  items: 7,
  chunks: 9,
  configs: [
    result("keyword", [1, 0, 0.5], 10),
    result("hybrid", [0.5, 1, 0.5], 20),
  ],
  sweeps: [result("k=20", [1, 1, 0.5], 0)],
  missing: [],
  skipped: [],
};

describe("report", () => {
  const text = report(evaluation, "2026-01-02", "keyword");

  it("has a row per config, compared with the first", () => {
    expect(text).toContain(
      "## Eval run 2026-01-02 (3 queries · 7 items · 9 chunks · test-model · test-reranker)",
    );
    expect(text).toContain(
      "| keyword | 0.500 | 0.500 | 0.500 | 0.500 | 10 | 10 | - |",
    );
    expect(text).toContain(
      "| hybrid | 0.667 | 0.667 | 0.667 | 0.500 | 20 | 20 | 1/1/1 |",
    );
  });

  it("says which config scored best, and which one the app uses", () => {
    expect(text).toContain("Highest nDCG@10: hybrid. The app uses: keyword.");
  });

  it("has the time of each stage, and the sweeps", () => {
    expect(text).toContain("| hybrid | 1 | 2 | 4 | 5 | 3 |");
    expect(text).toContain("| k=20 | 0.833 | 0.833 | 0.833 | 0.500 |");
  });

  it("splits nDCG by kind, without kinds that have no query", () => {
    expect(text).toContain("| Config | lookup (1) | topic (2) |");
    expect(text).toContain("| hybrid | 0.500 | 0.750 |");
  });

  it("lists gains and losses, and searches that found nothing", () => {
    expect(text).toContain(
      "- +1.000 topic: rag \\| eval\n- −0.500 lookup: pooling",
    );
    expect(text).toContain("Queries without any result: keyword 1, hybrid 0.");
  });
});

it("replaces the last run and keeps the notes around it", () => {
  const first = insertRun("# Results\n\nIntro\n", "run 1") + "\nMy notes\n";
  const second = insertRun(first, "run 2");
  expect(second).toBe(first.replace("run 1", "run 2"));
  expect(second).toMatch(/Intro[^]*run 2[^]*My notes/);
});

it("finds the save of a label, also after it was merged into another", () => {
  const save = { url: null, title: null, site: null, note: null };
  const { grades, missing } = resolveLabels(
    [
      { query_id: "q001", canonical_url: "https://example.com/new", grade: 1 },
      { query_id: "q001", canonical_url: "https://example.com/old", grade: 3 },
      { query_id: "q001", canonical_url: "https://example.com/was", grade: 1 },
      { query_id: "q001", canonical_url: "note:n", grade: 2 },
      { query_id: "q001", canonical_url: "https://example.com/gone", grade: 3 },
    ],
    [
      {
        ...save,
        id: "page",
        canonical_url: "https://example.com/new",
        metadata: {
          merged_urls: ["https://www.example.com/old/?utm_source=x"],
          aliases: ["https://example.com/was"],
        },
      },
      { ...save, id: "n", canonical_url: null, metadata: {} },
    ],
  );
  expect(Object.fromEntries(grades.get("q001")!)).toEqual({ page: 3, n: 2 });
  expect(missing.map((l) => l.canonical_url)).toEqual([
    "https://example.com/gone",
  ]);
});

describe("patiently", () => {
  it("tries again when OpenAI is busy", async () => {
    const work = vi
      .fn()
      .mockRejectedValueOnce(
        new EmbeddingError("temporary", "Busy", { retryAfterMs: 5 }),
      )
      .mockResolvedValue("done");
    const wait = vi.fn(async () => {});
    expect(await patiently(work, wait)).toBe("done");
    expect(wait).toHaveBeenCalledExactlyOnceWith(5);
  });

  it("gives up at once on a wrong key", async () => {
    const work = vi.fn().mockRejectedValue(new EmbeddingError("setup", "Key"));
    await expect(patiently(work)).rejects.toThrow("Key");
    expect(work).toHaveBeenCalledOnce();
  });
});
