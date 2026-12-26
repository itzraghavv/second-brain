import { mean, percentile } from "@sb/core";
import type { SearchTimings } from "@sb/shared";
import type { ConfigResult, Evaluation } from "./evaluate";
import { QUERY_KINDS } from "./files";

/** Smaller differences than this are rounding, not a win. */
const TIE = 1e-9;

/** How many of the largest gains and losses to list. */
const EXAMPLES = 3;

const START = "<!-- run:start, written by pnpm eval -->";
const END = "<!-- run:end -->";

/** Replaces the last run in `results.md`, and keeps the notes around it. */
export function insertRun(file: string, run: string): string {
  const block = `${START}\n\n${run}\n\n${END}`;
  const start = file.indexOf(START);
  const end = file.indexOf(END);
  if (start === -1 || end < start) return `${file.trimEnd()}\n\n${block}\n`;
  return file.slice(0, start) + block + file.slice(end + END.length);
}

/**
 * The run as Markdown. The first config is the one that the others are compared with.
 * `inApp` is the name of the one the app uses.
 */
export function report(
  evaluation: Evaluation,
  date: string,
  inApp: string,
): string {
  const { configs, sweeps, items, chunks, missing, skipped } = evaluation;
  const { embeddingModel, rerankModel } = evaluation;
  const [baseline, ...others] = configs;
  if (!baseline) throw new RangeError("Nothing was compared.");
  const count = baseline.scores.length;

  const best = others.toSorted((a, b) => ndcg(b) - ndcg(a))[0];
  const top = configs.toSorted((a, b) => ndcg(b) - ndcg(a))[0]!;
  return [
    `## Eval run ${date} (${count} queries · ${items} items · ${chunks} chunks · ${embeddingModel} · ${rerankModel})`,
    table(
      [
        "Config",
        "Recall@10",
        "MRR@10",
        "nDCG@10",
        "ILS@10 (lower = more varied)",
        "p50 ms",
        "p95 ms",
        `W/T/L vs ${baseline.name}`,
      ],
      configs.map((config) => [
        config.name,
        average(config, "recall"),
        average(config, "reciprocalRank"),
        average(config, "ndcg"),
        average(config, "similarity"),
        ms(50, config, "total"),
        ms(95, config, "total"),
        config === baseline ? "-" : compare(config, baseline).join("/"),
      ]),
    ),
    `Highest nDCG@10: ${top.name}. The app uses: ${inApp}.`,
    "nDCG@10 by kind of query:",
    byKind(configs),
    "Time per stage, p50 in ms:",
    table(
      ["Config", "Embed", "Retrieve", "Rerank", "MMR", "Load"],
      configs.map((config) => [
        config.name,
        ms(50, config, "embed"),
        ms(50, config, "retrieve"),
        ms(50, config, "rerank"),
        ms(50, config, "mmr"),
        ms(50, config, "load"),
      ]),
    ),
    sweeps.length > 0 && "Sweeps, which change one setting at a time:",
    sweeps.length > 0 &&
      table(
        ["Setting", "Recall@10", "MRR@10", "nDCG@10", "ILS@10"],
        sweeps.map((config) => [
          config.name,
          average(config, "recall"),
          average(config, "reciprocalRank"),
          average(config, "ndcg"),
          average(config, "similarity"),
        ]),
      ),
    empty(configs),
    best && examples(best, baseline),
    missing.length > 0 &&
      `Labels whose save isn't in this database, and that don't count: ${missing.length}.`,
    skipped.length > 0 &&
      `Queries left out, because none of their relevant saves is in this database: ${skipped.length}.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function table(head: string[], rows: string[][]): string {
  return [head, head.map(() => "---"), ...rows]
    .map((cells) => `| ${cells.join(" | ")} |`)
    .join("\n");
}

function average(
  { scores }: ConfigResult,
  metric: "recall" | "reciprocalRank" | "ndcg" | "similarity",
): string {
  const values = scores.flatMap((score) => score[metric] ?? []);
  return mean(values)?.toFixed(3) ?? "-";
}

function ndcg({ scores }: ConfigResult): number {
  return mean(scores.map((score) => score.ndcg)) ?? 0;
}

function ms(
  p: number,
  { timings }: ConfigResult,
  stage: keyof SearchTimings,
): string {
  const values = timings.map((timing) => timing[stage]);
  return percentile(p, values)?.toFixed(0) ?? "-";
}

/** Wins, ties and losses on nDCG@10. */
function compare(config: ConfigResult, baseline: ConfigResult): number[] {
  const gains = gainsOver(config, baseline).map(({ gain }) => gain);
  return [
    gains.filter((gain) => gain > TIE).length,
    gains.filter((gain) => Math.abs(gain) <= TIE).length,
    gains.filter((gain) => gain < -TIE).length,
  ];
}

function gainsOver(config: ConfigResult, baseline: ConfigResult) {
  return config.scores.map((score, index) => ({
    query: score.query,
    gain: score.ndcg - baseline.scores[index]!.ndcg,
  }));
}

function byKind(configs: ConfigResult[]): string {
  const { scores } = configs[0]!;
  const kinds = QUERY_KINDS.map((kind) => ({
    kind,
    count: scores.filter(({ query }) => query.kind === kind).length,
  })).filter(({ count }) => count > 0);
  return table(
    ["Config", ...kinds.map(({ kind, count }) => `${kind} (${count})`)],
    configs.map((config) => [
      config.name,
      ...kinds.map(({ kind }) =>
        average(
          {
            ...config,
            scores: config.scores.filter(({ query }) => query.kind === kind),
          },
          "ndcg",
        ),
      ),
    ]),
  );
}

/** A config that often finds nothing also has fewer lists in its ILS. */
function empty(configs: ConfigResult[]): string {
  const counts = configs.map(
    ({ name, scores }) =>
      `${name} ${scores.filter(({ found }) => found.length === 0).length}`,
  );
  return `Queries without any result: ${counts.join(", ")}.`;
}

function examples(config: ConfigResult, baseline: ConfigResult): string {
  const sorted = gainsOver(config, baseline).sort((a, b) => b.gain - a.gain);
  const shown = [
    ...sorted.filter(({ gain }) => gain > TIE).slice(0, EXAMPLES),
    ...sorted.filter(({ gain }) => gain < -TIE).slice(-EXAMPLES),
  ];
  if (shown.length === 0) return "";
  const lines = shown.map(({ query, gain }) => {
    const sign = gain > 0 ? "+" : "−";
    return `- ${sign}${Math.abs(gain).toFixed(3)} ${query.kind}: ${escape(query.query)}`;
  });
  return `Largest differences in nDCG@10, ${config.name} against ${baseline.name}:\n\n${lines.join("\n")}`;
}

/** So that a query can't turn into Markdown. */
function escape(text: string): string {
  return text.replace(/[\\`*_[\]<>|#]/g, "\\$&");
}
