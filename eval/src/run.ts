// pnpm eval: scores every preset, and the sweeps, on the committed queries and writes results.md.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { IN_APP, MAIN, SWEEPS } from "./configs";
import { connect } from "./env";
import { evaluate } from "./evaluate";
import { evalFiles, replaceFile } from "./files";
import { isUpToDate } from "./publishing";
import { insertRun, report } from "./report";
import { connectServices } from "./services";
import { main, Stop } from "./stop";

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

  const evaluation = await evaluate({
    ...(await connect()),
    ...connectServices(files),
    queries,
    labels: files.published.labels.read(),
    configs: MAIN,
    sweeps: SWEEPS,
    passes: TIMED_PASSES,
    onProgress: console.log,
  });

  const now = new Date();
  const run = report(evaluation, now.toLocaleDateString("sv"), IN_APP);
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
