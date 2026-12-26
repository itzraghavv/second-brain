import type { SearchResponse, SearchResult } from "@sb/shared";

// Shown with `?debug=1`.

/** Which preset ran, and how long each stage took. */
export function DebugSummary({ response }: { response: SearchResponse }) {
  const { preset, timings } = response;
  const ms = (value: number) => `${Math.round(value)} ms`;
  return (
    <p className="bg-surface text-muted rounded-lg px-3 py-2 font-mono text-xs">
      {[
        `preset ${preset}`,
        `embed ${ms(timings.embed)}`,
        `retrieve ${ms(timings.retrieve)}`,
        `rerank ${ms(timings.rerank)}`,
        `vary ${ms(timings.mmr)}`,
        `load ${ms(timings.load)}`,
        `total ${ms(timings.total)}`,
      ].join(" · ")}
    </p>
  );
}

/** The passage's place in the keyword and the vector list, its merged score, and the re-ranker's. */
export function DebugRanks({
  debug,
}: {
  debug: NonNullable<SearchResult["debug"]>;
}) {
  const place = (rank: number | null) => (rank === null ? "–" : `#${rank}`);
  return (
    <p className="text-muted font-mono text-xs">
      {[
        `kw ${place(debug.keywordRank)}`,
        `vec ${place(debug.vectorRank)}`,
        `fused ${debug.score.toFixed(4)}`,
        ...(debug.rerankScore === null
          ? []
          : [`rerank ${debug.rerankScore.toFixed(3)}`]),
      ].join(" · ")}
    </p>
  );
}
