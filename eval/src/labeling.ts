import type { EvalFiles } from "./files";
import { setLabel } from "./queries";
import { Stop } from "./stop";
import { plain, type ReadKey } from "./terminal";

const HELP =
  "0 irrelevant · 1 related · 2 relevant · 3 exactly it · s skip · b back · o open · q quit";

const GRADE_NAMES = ["irrelevant", "related", "relevant", "exactly it"];

/** Goes through the pooled results that have no label, and saves each answer at once. */
export async function labelPool(
  files: EvalFiles,
  {
    readKey,
    print,
    open,
  }: {
    readKey: ReadKey;
    print: (text: string) => void;
    open: (url: string) => void;
  },
) {
  const queries = new Map(
    files.working.queries.read().map((query) => [query.id, query]),
  );
  const labeled = new Set(
    files.working.labels
      .read()
      .map((label) => `${label.query_id} ${label.canonical_url}`),
  );
  const pool = files.pool.read().filter((c) => queries.has(c.query_id));
  if (pool.length === 0) throw new Stop("Run pnpm eval:pool first.");
  const todo = pool.filter(
    (c) => !labeled.has(`${c.query_id} ${c.canonical_url}`),
  );

  let index = 0;
  while (index < todo.length) {
    const candidate = todo[index]!;
    const { query, kind } = queries.get(candidate.query_id)!;
    print(`\n[${index + 1}/${todo.length}] ${kind}: ${plain(query)}`);
    print(`  ${plain(candidate.name)}`);
    print(`  ${plain(candidate.site ?? candidate.url ?? "note")}`);
    if (candidate.passage) print(`  ${plain(candidate.passage)}`);
    print(HELP);

    for (;;) {
      const key = await readKey();
      if (key === null || key === "q") {
        print("Stopped. Run pnpm eval:label to go on.");
        return;
      }
      if (/^[0-3]$/.test(key)) {
        const grade = Number(key);
        setLabel(files, candidate.query_id, candidate.canonical_url, grade);
        print(`→ ${key} ${GRADE_NAMES[grade]}`);
        index++;
        break;
      }
      if (key === "s") {
        index++;
        break;
      }
      if (key === "b" && index > 0) {
        index--;
        break;
      }
      if (key === "o") {
        if (candidate.url) open(candidate.url);
        else print("A note has no address.");
      }
    }
  }
  print("Nothing left to label. Next: pnpm eval:publish");
}
