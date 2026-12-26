// pnpm eval:pool: runs every preset on every query and collects the results to label.
import { PRESETS } from "@sb/core";
import { cacheOnDisk } from "./embeddings";
import { connect, openAI } from "./env";
import { evalFiles } from "./files";
import { collectPool } from "./pooling";
import { main, Stop } from "./stop";

await main(async () => {
  const files = evalFiles();
  const queries = files.working.queries.read();
  if (queries.length === 0) {
    throw new Stop("There are no queries. Run pnpm eval:sample or eval:add.");
  }
  const { db, userId } = await connect();
  const embedder = cacheOnDisk(openAI(), files.embeddings);

  const pool = await collectPool({ db, embedder }, userId, queries, PRESETS);
  files.pool.write(pool);

  const labeled = new Set(
    files.working.labels
      .read()
      .map((label) => `${label.query_id} ${label.canonical_url}`),
  );
  const open = pool.filter(
    (c) => !labeled.has(`${c.query_id} ${c.canonical_url}`),
  );
  console.log(
    `${pool.length} results for ${queries.length} queries, ${open.length} without a label. ` +
      "Next: pnpm eval:label",
  );
});
