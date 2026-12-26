// pnpm eval: scores every preset on the committed queries and writes results.md.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PRESETS } from "@sb/core";
import { cacheOnDisk } from "./embeddings";
import { connect, openAI } from "./env";
import { evaluate, type NamedConfig } from "./evaluate";
import { evalFiles, replaceFile } from "./files";
import { isUpToDate } from "./publishing";
import { insertRun, report } from "./report";
import { main, Stop } from "./stop";

/** Keyword search comes first, because the others are compared with it. */
const CONFIGS: NamedConfig[] = [
  { name: "keyword", config: PRESETS.keyword },
  { name: "vector", config: PRESETS.vector },
  {
    name: `hybrid (RRF k=${PRESETS.hybrid.fusion.k})`,
    config: PRESETS.hybrid,
  },
];

const TIMED_PASSES = 3;

await main(async () => {
  const files = evalFiles();
  if (!isUpToDate(files)) {
    throw new Stop(
      "Queries or labels changed since they were published. Run pnpm eval:publish.",
    );
  }
  const queries = files.published.queries.read();
  if (queries.length === 0) {
    throw new Stop("There are no published queries. eval/README.md says how.");
  }

  const embedder = openAI();
  const evaluation = await evaluate({
    ...(await connect()),
    embedder,
    cachedEmbedder: cacheOnDisk(embedder, files.embeddings),
    queries,
    labels: files.published.labels.read(),
    configs: CONFIGS,
    passes: TIMED_PASSES,
    onProgress: console.log,
  });

  const now = new Date();
  const run = report(evaluation, now.toLocaleDateString("sv"));
  const before = existsSync(files.results)
    ? readFileSync(files.results, "utf8")
    : "# Results\n";
  replaceFile(files.results, insertRun(before, run));
  const details = join(
    files.runs,
    `${now.toISOString().replace(/:/g, "-")}.json`,
  );
  replaceFile(details, JSON.stringify(evaluation, null, 2));
  console.log(
    `\n${run}\n\nWritten to ${files.results}. Every ranking: ${details}`,
  );
});
